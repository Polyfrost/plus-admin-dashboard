import { useState } from "react";
import { ChartColumn, Copy, Download, Pencil, Plus, Sparkles, Undo2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { useAdminQuery } from "@/lib/store-api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge, DeleteButton, ErrorBanner, IconAction, Pager, Table } from "@/components/store/shared";
import { EmptyList, FilterSelect, ListSkeleton, SearchBox, Toolbar, errorMessage, formatDate } from "@/components/store/kit";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CountFailed, plural, useImpact } from "@/components/impact";
import {
    CODE_SORTS,
    NO_GROUP,
    STATUSES,
    codeParams,
    codesLabel,
    prefixLabel,
    showRevokeSummary,
    useCsvExport,
    useDebounced,
    useGiftSearch,
    useRefetchWhile,
    useUrlPaged,
    withQuery,
    type GiftCode,
    type GiftCodeGroup,
    type RevokeSummary,
    useGiftMutation,
} from "./api";
import { GenerationProgress, GroupPicker, RecipientLabel, RedeemedBar, RevokeCodeDialog, StatusBadge, useRewardText } from "./parts";
import { RedemptionsSheet } from "./RedemptionsSheet";

type BulkAction = "enable" | "disable" | "delete" | "revoke";

const BULK_DONE: Record<Exclude<BulkAction, "revoke">, string> = { enable: "Enabled", disable: "Disabled", delete: "Deleted" };

export function CodesTab({
    onNewCode,
    onGenerate,
    onEditCode,
    onEditGroup,
    onAddCodes,
    onAnalytics,
}: {
    onNewCode: () => void;
    onGenerate: () => void;
    onEditCode: (code: GiftCode) => void;
    onEditGroup: (group: GiftCodeGroup) => void;
    onAddCodes: (group: GiftCodeGroup) => void;
    onAnalytics?: (group: GiftCodeGroup) => void;
}) {
    const { search, set } = useGiftSearch();
    const q = useDebounced(search.q ?? "", 300);
    const status = STATUSES.find((s) => s.value === search.status)?.value;
    const sort = CODE_SORTS.find((s) => s.value === search.sort)?.value ?? "newest";
    const group = search.group === NO_GROUP || /^\d+$/.test(search.group ?? "") ? search.group : undefined;
    const groupId = group && group !== NO_GROUP ? Number(group) : undefined;
    const filters = { q, status, group, sort };

    const path = withQuery("/v1/admin/gift-codes", codeParams(filters));
    const list = useUrlPaged<GiftCode>(path, 50, q === (search.q ?? ""));
    const stale = list.isPlaceholderData;
    const activeGroup = useAdminQuery<GiftCodeGroup>(`/v1/admin/gift-code-groups/${groupId}`, groupId !== undefined);
    const generating = groupId !== undefined && (activeGroup.data?.pending_codes ?? 0) > 0;
    useRefetchWhile(generating, activeGroup.refetch);
    const rewardText = useRewardText();
    const csv = useCsvExport();

    const [redemptionsOf, setRedemptionsOf] = useState<GiftCode | null>(null);
    const [deleting, setDeleting] = useState<GiftCode | null>(null);
    const [bulkDeleting, setBulkDeleting] = useState<number[] | null>(null);
    const [revoking, setRevoking] = useState<GiftCode | null>(null);
    const [bulkRevoking, setBulkRevoking] = useState<number[] | null>(null);
    const remove = useGiftMutation<number>((id) => ({ method: "DELETE", path: `/v1/admin/gift-codes/${id}` }));
    const deleteImpact = useImpact("deleteGiftCode", deleting?.id ?? null, () => ({ id: deleting?.id }), deleting !== null);
    const revokeImpact = useImpact("bulkGiftCodes", ["revoke", bulkRevoking], () => ({ body: { action: "revoke", ids: bulkRevoking ?? [] } }), bulkRevoking !== null);
    const bulkDeleteImpact = useImpact("bulkGiftCodes", ["delete", bulkDeleting], () => ({ body: { action: "delete", ids: bulkDeleting ?? [] } }), bulkDeleting !== null);
    const deleteRedeemers = deleteImpact.number("players");
    const revokeRedeemers = revokeImpact.number("players");
    const bulkDeleteRedeemers = bulkDeleteImpact.number("players");
    const bulk = useGiftMutation<{ ids: number[]; action: BulkAction }>((body) => ({
        method: "POST",
        path: "/v1/admin/gift-codes/bulk",
        body,
    }));

    const shown = list.data?.items ?? [];
    const selectionKey = `${path}#${list.page}`;
    const [picked, setPicked] = useState<{ key: string; ids: number[] }>({ key: "", ids: [] });
    const selected = picked.key === selectionKey ? picked.ids.filter((id) => shown.some((code) => code.id === id)) : [];
    const setSelected = (ids: number[]) => setPicked({ key: selectionKey, ids });
    const allSelected = shown.length > 0 && selected.length === shown.length;

    const filtered = !!(search.q || status || group);

    const runBulk = (action: BulkAction, ids: number[]) =>
        bulk.mutate(
            { ids, action },
            {
                onSuccess: (data) => {
                    const result = data as { affected: number; revoked?: RevokeSummary | null };
                    if (action !== "revoke") toast.success(`${BULK_DONE[action]} ${codesLabel(result.affected)}`);
                    else if (result.revoked) showRevokeSummary(result.revoked, "redemption", result.affected);
                    else toast.success(`Disabled ${codesLabel(result.affected)}`);
                    setSelected([]);
                },
                onError: (error) => toast.error(errorMessage(error)),
            },
        );

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <SearchBox value={search.q ?? ""} onChange={(next) => set({ q: next || undefined })} placeholder="Search name or code" />
                <FilterSelect label="Status" value={status} onChange={(next) => set({ status: next })} options={STATUSES} all="Any status" />
                <GroupPicker value={group} current={activeGroup.data} onChange={(next) => set({ group: next })} />
                <FilterSelect
                    label="Sort"
                    value={sort}
                    onChange={(next) => set({ sort: next === "newest" ? undefined : next })}
                    options={CODE_SORTS}
                />
                <Button
                    variant="outline"
                    className="ml-auto"
                    disabled={csv.pending || generating}
                    title={generating ? "You can export once every code is made." : undefined}
                    onClick={() => void csv.run(codeParams({ ...filters, q: search.q }))}
                >
                    <Download />
                    {csv.pending ? "Exporting…" : "Export CSV"}
                </Button>
            </Toolbar>

            {groupId !== undefined && activeGroup.data && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-muted/30 px-4 py-3 text-sm">
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2 font-medium">
                            {activeGroup.data.name}
                            {activeGroup.data.prefix && (
                                <span className="font-mono text-xs text-muted-foreground">{prefixLabel(activeGroup.data.prefix)}</span>
                            )}
                            <StatusBadge status={activeGroup.data.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <RecipientLabel group={activeGroup.data} />
                            {activeGroup.data.one_per_player && <span>One code per player</span>}
                        </div>
                        {activeGroup.data.notes && <p className="max-w-prose text-xs whitespace-pre-line">{activeGroup.data.notes}</p>}
                        {generating ? (
                            <GenerationProgress group={activeGroup.data} />
                        ) : (
                            <div className="flex flex-col gap-1 text-xs">
                                <RedeemedBar
                                    redeemed={activeGroup.data.redeemed_codes}
                                    exported={activeGroup.data.exported_codes}
                                    total={activeGroup.data.codes}
                                />
                                <span className="text-muted-foreground">
                                    {activeGroup.data.redemptions.toLocaleString()}{" "}
                                    {activeGroup.data.redemptions === 1 ? "redemption" : "redemptions"} in total
                                </span>
                            </div>
                        )}
                    </div>
                    <div className="ml-auto flex flex-wrap items-center gap-2">
                        {onAnalytics && (
                            <Button size="sm" variant="outline" onClick={() => onAnalytics(activeGroup.data!)}>
                                <ChartColumn />
                                Analytics
                            </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => onEditGroup(activeGroup.data!)}>
                            <Pencil />
                            Edit group
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => onAddCodes(activeGroup.data!)}>
                            <Plus />
                            Add codes
                        </Button>
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={csv.pending || generating}
                            title={generating ? "You can export once every code is made." : undefined}
                            onClick={() => void csv.run(new URLSearchParams({ group_id: String(groupId) }))}
                        >
                            <Download />
                            Export CSV
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => set({ group: undefined })}>
                            <X />
                            Clear filter
                        </Button>
                    </div>
                </div>
            )}

            {selected.length > 0 && !stale && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                    <span className="font-medium" aria-live="polite">
                        {selected.length} selected
                    </span>
                    <Button size="sm" variant="outline" disabled={bulk.isPending} onClick={() => runBulk("enable", selected)}>
                        Enable
                    </Button>
                    <Button size="sm" variant="outline" disabled={bulk.isPending} onClick={() => runBulk("disable", selected)}>
                        Disable
                    </Button>
                    <Button size="sm" variant="outline" disabled={bulk.isPending} onClick={() => setBulkRevoking(selected)}>
                        <Undo2 />
                        Take back rewards
                    </Button>
                    <Button size="sm" variant="destructive" disabled={bulk.isPending} onClick={() => setBulkDeleting(selected)}>
                        Delete
                    </Button>
                    <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected([])}>
                        Clear selection
                    </Button>
                </div>
            )}

            <ErrorBanner error={list.error ?? remove.error} />

            {list.isPending ? (
                <ListSkeleton />
            ) : !shown.length ? (
                <EmptyList
                    filtered={filtered}
                    noun="gift codes"
                    onReset={() => set({ q: undefined, status: undefined, group: undefined })}
                    action={
                        <div className="flex flex-wrap justify-center gap-2">
                            <Button variant="outline" size="sm" onClick={onNewCode}>
                                <Plus />
                                New gift code
                            </Button>
                            <Button variant="outline" size="sm" onClick={onGenerate}>
                                <Sparkles />
                                Generate codes
                            </Button>
                        </div>
                    }
                />
            ) : (
                <div inert={stale} className={stale ? "opacity-60 transition-opacity" : "transition-opacity"}>
                    <Table
                        headers={[
                            <Checkbox
                                aria-label="Select every code on this page"
                                checked={allSelected ? true : selected.length ? "indeterminate" : false}
                                onCheckedChange={() => setSelected(allSelected ? [] : shown.map((code) => code.id))}
                            />,
                            "Gift code",
                            "Group",
                            "Rewards",
                            "Redeemed",
                            "Status",
                            "",
                        ]}
                        empty={false}
                    >
                        {shown.map((code) => {
                            const rewards = rewardText.describe(code.rewards);
                            const checked = selected.includes(code.id);
                            return (
                                <tr key={code.id} className={checked ? "bg-muted/40" : undefined}>
                                    <td className="w-10">
                                        <Checkbox
                                            aria-label={`Select ${code.code}`}
                                            checked={checked}
                                            onCheckedChange={() =>
                                                setSelected(checked ? selected.filter((id) => id !== code.id) : [...selected, code.id])
                                            }
                                        />
                                    </td>
                                    <td>
                                        <div className="flex flex-wrap items-center gap-2">
                                            {code.group ? (
                                                <span className="font-mono font-medium">{code.code}</span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => onEditCode(code)}
                                                    className="rounded text-left font-mono font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                                >
                                                    {code.code}
                                                </button>
                                            )}
                                            {code.first_exported_at && (
                                                <span title={`First exported ${formatDate(code.first_exported_at)}`}>
                                                    <Badge>Exported</Badge>
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-muted-foreground">{code.name}</div>
                                    </td>
                                    <td>
                                        {code.group ? (
                                            <button
                                                type="button"
                                                onClick={() => set({ group: String(code.group!.id) })}
                                                title={`Show only codes in ${code.group.name}`}
                                                className="rounded text-left hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                            >
                                                {code.group.name}
                                            </button>
                                        ) : (
                                            <span className="text-muted-foreground">None</span>
                                        )}
                                    </td>
                                    <td className="max-w-xs truncate text-muted-foreground" title={rewards}>
                                        {rewards}
                                    </td>
                                    <td className="tabular-nums">
                                        {code.redemptions}
                                        {code.max_redemptions != null && <span className="text-muted-foreground"> / {code.max_redemptions}</span>}
                                    </td>
                                    <td>
                                        <StatusBadge status={code.status} />
                                    </td>
                                    <td>
                                        <div className="flex items-center justify-end gap-1">
                                            <IconAction
                                                label="Copy code"
                                                onClick={() =>
                                                    void navigator.clipboard.writeText(code.code).then(() => toast.success(`Copied ${code.code}`))
                                                }
                                            >
                                                <Copy />
                                            </IconAction>
                                            <IconAction label="Redemptions" onClick={() => setRedemptionsOf(code)}>
                                                <Users />
                                            </IconAction>
                                            {code.redemptions > 0 && (
                                                <IconAction label="Take back rewards" onClick={() => setRevoking(code)}>
                                                    <Undo2 />
                                                </IconAction>
                                            )}
                                            {!code.group && (
                                                <IconAction label="Edit" onClick={() => onEditCode(code)}>
                                                    <Pencil />
                                                </IconAction>
                                            )}
                                            <DeleteButton pending={remove.isPending} onDelete={() => setDeleting(code)} />
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </Table>
                </div>
            )}

            <Pager page={list.page} totalPages={list.data?.total_pages ?? 1} totalItems={list.data?.total_items} onChange={list.setPage} />

            {redemptionsOf && <RedemptionsSheet code={redemptionsOf} name={rewardText.name} onClose={() => setRedemptionsOf(null)} />}
            <ConfirmDialog
                open={deleting !== null}
                onCancel={() => setDeleting(null)}
                title={`Delete ${deleting?.code ?? "gift code"}?`}
                description={
                    deleteImpact.counting
                        ? "Counting who redeemed it."
                        : deleteRedeemers === undefined || deleteRedeemers === 0
                          ? "The code stops working and its redemption history goes with it. What players already received is kept."
                          : `The code stops working and its redemption history goes with it. ${plural(deleteRedeemers, "player", "players")} redeemed it and keep what they got.`
                }
                action="Delete gift code"
                pending={deleteImpact.counting || deleteImpact.failed}
                onConfirm={() => {
                    const target = deleting!;
                    setDeleting(null);
                    remove.mutate(target.id, { onSuccess: () => toast.success(`Deleted ${target.code}`) });
                }}
            >
                {deleteImpact.failed && <CountFailed label="Couldn't count who redeemed it." onRetry={deleteImpact.retry} />}
            </ConfirmDialog>
            <RevokeCodeDialog code={revoking} onClose={() => setRevoking(null)} />
            <ConfirmDialog
                open={bulkRevoking !== null}
                onCancel={() => setBulkRevoking(null)}
                title={`Take back rewards from ${codesLabel(bulkRevoking?.length ?? 0)}?`}
                description={
                    revokeImpact.counting
                        ? "Counting who redeemed them."
                        : revokeRedeemers === 0
                          ? "Nobody redeemed them, so nobody loses anything. The codes are disabled."
                          : `${revokeRedeemers === undefined ? "Everyone who redeemed them loses" : plural(revokeRedeemers, "player loses", "players lose")} what these codes gave them. Cosmetics they bought themselves are kept. Coupons from these codes are switched off. External rewards can't be taken back here, so handle those by hand. The codes are disabled too.`
                }
                action="Take back rewards"
                pending={revokeImpact.counting || revokeImpact.failed}
                onConfirm={() => {
                    if (bulkRevoking) runBulk("revoke", bulkRevoking);
                    setBulkRevoking(null);
                }}
            >
                {revokeImpact.failed && <CountFailed label="Couldn't count who redeemed them." onRetry={revokeImpact.retry} />}
            </ConfirmDialog>
            <ConfirmDialog
                open={bulkDeleting !== null}
                onCancel={() => setBulkDeleting(null)}
                title={`Delete ${codesLabel(bulkDeleting?.length ?? 0)}?`}
                description={
                    bulkDeleteImpact.counting
                        ? "Counting who redeemed them."
                        : bulkDeleteRedeemers === undefined || bulkDeleteRedeemers === 0
                          ? "They stop working and their redemption history goes with them. What players already received is kept."
                          : `They stop working and their redemption history goes with them. ${plural(bulkDeleteRedeemers, "player", "players")} redeemed them and keep what they got.`
                }
                action={`Delete ${codesLabel(bulkDeleting?.length ?? 0)}`}
                pending={bulkDeleteImpact.counting || bulkDeleteImpact.failed}
                onConfirm={() => {
                    if (bulkDeleting) runBulk("delete", bulkDeleting);
                    setBulkDeleting(null);
                }}
            >
                {bulkDeleteImpact.failed && <CountFailed label="Couldn't count who redeemed them." onRetry={bulkDeleteImpact.retry} />}
            </ConfirmDialog>
        </div>
    );
}
