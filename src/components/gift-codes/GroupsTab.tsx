import { useState } from "react";
import { ChartColumn, Download, List, Pencil, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DeleteButton, ErrorBanner, IconAction, Pager, Table } from "@/components/store/shared";
import { EmptyList, FilterSelect, ListSkeleton, SearchBox, Toolbar } from "@/components/store/kit";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CountFailed, plural, useImpact } from "@/components/impact";
import {
    GROUP_SORTS,
    RECIPIENT_KINDS,
    STATUSES,
    codesLabel,
    groupParams,
    prefixLabel,
    useCsvExport,
    useDebounced,
    useGiftSearch,
    useRefetchWhile,
    useUrlPaged,
    withQuery,
    type GiftCodeGroup,
    useGiftMutation,
} from "./api";
import { GenerationProgress, RecipientLabel, RedeemedBar, StatusBadge, useRecipients, useRewardText } from "./parts";

export function GroupsTab({
    onGenerate,
    onEditGroup,
    onAddCodes,
    onAnalytics,
}: {
    onGenerate: () => void;
    onEditGroup: (group: GiftCodeGroup) => void;
    onAddCodes: (group: GiftCodeGroup) => void;
    onAnalytics?: (group: GiftCodeGroup) => void;
}) {
    const { search, set, show } = useGiftSearch();
    const q = useDebounced(search.q ?? "", 300);
    const status = STATUSES.find((s) => s.value === search.status)?.value;
    const sort = GROUP_SORTS.find((s) => s.value === search.sort)?.value ?? "newest";
    const kind = RECIPIENT_KINDS.find((k) => k.value === search.kind)?.value;
    const recipient = search.recipient || undefined;
    const list = useUrlPaged<GiftCodeGroup>(withQuery("/v1/admin/gift-code-groups", groupParams({ q, status, sort, kind, recipient })), 50, q === (search.q ?? ""));
    const stale = list.isPlaceholderData;
    const recipients = useRecipients();
    const recipientOptions = [
        ...new Map(
            (recipients.data ?? [])
                .filter((r) => r.recipient && (!kind || r.recipient_kind === kind))
                .map((r) => [r.recipient!.toLowerCase(), { value: r.recipient!, label: r.recipient! }]),
        ).values(),
    ];
    if (recipient && !recipientOptions.some((option) => option.value.toLowerCase() === recipient.toLowerCase())) {
        recipientOptions.unshift({ value: recipient, label: recipient });
    }
    const rewardText = useRewardText();
    const csv = useCsvExport();
    const [deleting, setDeleting] = useState<GiftCodeGroup | null>(null);
    const remove = useGiftMutation<number>((id) => ({ method: "DELETE", path: `/v1/admin/gift-code-groups/${id}` }));
    const impact = useImpact("deleteGiftCodeGroup", deleting?.id ?? null, () => ({ id: deleting?.id }), deleting !== null);
    const groupCodes = impact.number("codes");
    const redeemers = impact.number("players");

    const shown = list.data?.items ?? [];
    useRefetchWhile(
        shown.some((group) => group.pending_codes > 0),
        list.refetch,
    );
    const filtered = !!(search.q || status || kind || recipient);
    const viewCodes = (group: GiftCodeGroup) => show({ tab: "codes", group: String(group.id) });

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <SearchBox value={search.q ?? ""} onChange={(next) => set({ q: next || undefined })} placeholder="Search name or prefix" />
                <FilterSelect label="Status" value={status} onChange={(next) => set({ status: next })} options={STATUSES} all="Any status" />
                <FilterSelect label="Kind" value={kind} onChange={(next) => set({ kind: next })} options={RECIPIENT_KINDS} all="Any kind" />
                <FilterSelect
                    label="Who it's for"
                    value={recipient}
                    onChange={(next) => set({ recipient: next })}
                    options={recipientOptions}
                    all="Anyone"
                />
                <FilterSelect
                    label="Sort"
                    value={sort}
                    onChange={(next) => set({ sort: next === "newest" ? undefined : next })}
                    options={GROUP_SORTS}
                />
            </Toolbar>
            <p className="text-sm text-muted-foreground">
                A group is a batch of codes that share a prefix, rewards and schedule. Editing or disabling a group changes all of its codes.
            </p>

            <ErrorBanner error={list.error ?? remove.error} />

            {list.isPending ? (
                <ListSkeleton />
            ) : !shown.length ? (
                <EmptyList
                    filtered={filtered}
                    noun="groups"
                    onReset={() => set({ q: undefined, status: undefined, kind: undefined, recipient: undefined })}
                    action={
                        <Button variant="outline" size="sm" onClick={onGenerate}>
                            <Sparkles />
                            Generate codes
                        </Button>
                    }
                />
            ) : (
                <div inert={stale} className={stale ? "opacity-60 transition-opacity" : "transition-opacity"}>
                    <Table headers={["Group", "Who it's for", "Codes", "Redeemed", "Rewards", "Status", ""]} empty={false}>
                        {shown.map((group) => {
                            const rewards = rewardText.describe(group.rewards);
                            const generating = group.pending_codes > 0;
                            return (
                                <tr key={group.id}>
                                    <td title={group.notes ?? undefined}>
                                        <button
                                            type="button"
                                            onClick={() => viewCodes(group)}
                                            className="rounded text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                        >
                                            {group.name}
                                        </button>
                                        <div className="font-mono text-xs text-muted-foreground">{prefixLabel(group.prefix) ?? "No prefix"}</div>
                                    </td>
                                    <td className="max-w-48">
                                        <RecipientLabel group={group} />
                                    </td>
                                    <td className="tabular-nums">
                                        {generating ? <GenerationProgress group={group} /> : group.codes.toLocaleString()}
                                    </td>
                                    <td>
                                        <RedeemedBar redeemed={group.redeemed_codes} exported={group.exported_codes} total={group.codes} />
                                    </td>
                                    <td className="max-w-xs truncate text-muted-foreground" title={rewards}>
                                        {rewards}
                                    </td>
                                    <td>
                                        <StatusBadge status={group.status} />
                                    </td>
                                    <td>
                                        <div className="flex items-center justify-end gap-1">
                                            <IconAction label="View codes" onClick={() => viewCodes(group)}>
                                                <List />
                                            </IconAction>
                                            {onAnalytics && (
                                                <IconAction label="Analytics" onClick={() => onAnalytics(group)}>
                                                    <ChartColumn />
                                                </IconAction>
                                            )}
                                            <IconAction label="Add codes" onClick={() => onAddCodes(group)}>
                                                <Plus />
                                            </IconAction>
                                            <IconAction
                                                label={generating ? "Export CSV once every code is made" : "Export CSV"}
                                                disabled={csv.pending || generating}
                                                onClick={() => void csv.run(new URLSearchParams({ group_id: String(group.id) }))}
                                            >
                                                <Download />
                                            </IconAction>
                                            <IconAction label="Edit" onClick={() => onEditGroup(group)}>
                                                <Pencil />
                                            </IconAction>
                                            <DeleteButton pending={remove.isPending} onDelete={() => setDeleting(group)} />
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </Table>
                </div>
            )}

            <Pager page={list.page} totalPages={list.data?.total_pages ?? 1} totalItems={list.data?.total_items} onChange={list.setPage} />

            <ConfirmDialog
                open={deleting !== null}
                onCancel={() => setDeleting(null)}
                title={`Delete ${deleting?.name ?? "group"}?`}
                description={
                    !deleting
                        ? undefined
                        : impact.counting
                          ? "Counting its codes and who redeemed them."
                          : `This deletes every code in the group (${codesLabel(groupCodes ?? deleting.codes)}). They stop working and their redemption history goes with them. ${
                                redeemers ? `${plural(redeemers, "player", "players")} redeemed one and keep what they got.` : "What players already received is kept."
                            }`
                }
                action="Delete group"
                pending={impact.counting || impact.failed}
                onConfirm={() => {
                    const target = deleting!;
                    setDeleting(null);
                    remove.mutate(target.id, { onSuccess: () => toast.success(`Deleted ${target.name}`) });
                }}
            >
                {impact.failed && <CountFailed label="Couldn't count who redeemed its codes." onRetry={impact.retry} />}
            </ConfirmDialog>
        </div>
    );
}
