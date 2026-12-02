import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Copy, Pencil, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { useAdminMutation, useAdminQuery } from "@/lib/store-api";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
    Badge,
    CodeInput,
    DeleteButton,
    ErrorBanner,
    Field,
    IconAction,
    Table,
    Toggle,
    inputClass,
    optionalNumber,
    toLocalInput,
} from "@/components/store/shared";
import { EmptyList, FormDialog, ListSkeleton, SearchBox, Toolbar, formatDate } from "@/components/store/kit";
import { useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RewardFields, describeReward, newReward } from "@/components/events/DailyRewards";
import { describeGranted } from "@/components/events/ClaimsSheet";
import { scheduledAt } from "@/components/events/EventDialog";
import type { Granted, Reward } from "@/components/events/types";

/* Shapes mirroring the backend's `v1::events::gift_codes`. */

interface GiftCode {
    id: number;
    code: string;
    name: string;
    rewards: Reward[];
    max_redemptions: number | null;
    starts_at: string | null;
    ends_at: string | null;
    enabled: boolean;
    redemptions: number;
    created_at: string;
}

interface Redemption {
    player: string;
    username: string | null;
    granted: Granted[];
    redeemed_at: string;
}

export const Route = createFileRoute("/gift-codes")({
    component: GiftCodes,
    validateSearch: (search: Record<string, unknown>): { q?: string } => ({
        q: typeof search.q === "string" && search.q ? search.q : undefined,
    }),
});

function status(code: GiftCode, now: number) {
    if (!code.enabled) return <Badge>Disabled</Badge>;
    if (code.ends_at && new Date(code.ends_at).getTime() <= now) return <Badge>Ended</Badge>;
    if (code.max_redemptions != null && code.redemptions >= code.max_redemptions) return <Badge tone="amber">Used up</Badge>;
    if (code.starts_at && new Date(code.starts_at).getTime() > now) return <Badge tone="blue">Upcoming</Badge>;
    return <Badge tone="green">Active</Badge>;
}

function GiftCodes() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const codes = useAdminQuery<GiftCode[]>("/v1/admin/gift-codes");
    const cosmetics = useCosmeticItems("first");
    const name = (id: number) => cosmetics.items.find((item) => item.id === id)?.name ?? `#${id}`;
    const [editing, setEditing] = useState<GiftCode | "new" | null>(null);
    const [redemptionsOf, setRedemptionsOf] = useState<GiftCode | null>(null);
    const [deleting, setDeleting] = useState<GiftCode | null>(null);
    const remove = useAdminMutation<number>((id) => ({ method: "DELETE", path: `/v1/admin/gift-codes/${id}` }));

    const now = Date.now();
    const all = codes.data ?? [];
    const needle = search.q?.trim().toLowerCase() ?? "";
    const shown = all.filter((c) => !needle || `${c.name} ${c.code}`.toLowerCase().includes(needle));

    return (
        <Page>
            <PageHeader
                title="Gift codes"
                description="Codes players redeem for rewards. Each player can redeem a code once."
                actions={
                    <Button onClick={() => setEditing("new")}>
                        <Plus />
                        New gift code
                    </Button>
                }
            />

            <Toolbar>
                <SearchBox
                    value={search.q ?? ""}
                    onChange={(q) => navigate({ search: { q: q || undefined }, replace: true, resetScroll: false })}
                    placeholder="Search name or code"
                />
            </Toolbar>

            <ErrorBanner error={codes.error ?? remove.error} />

            {codes.isPending ? (
                <ListSkeleton rows={4} />
            ) : !all.length && !codes.error ? (
                <EmptyList
                    filtered={false}
                    noun="gift codes"
                    action={
                        <Button onClick={() => setEditing("new")}>
                            <Plus />
                            New gift code
                        </Button>
                    }
                />
            ) : (
                <Table headers={["Gift code", "Rewards", "Redeemed", "Status", ""]} empty={!shown.length} emptyText="No gift codes match.">
                    {shown.map((code) => {
                        const rewards = code.rewards.map((reward) => describeReward(reward, name)).join(", ");
                        return (
                            <tr key={code.id}>
                                <td>
                                    <button
                                        type="button"
                                        onClick={() => setEditing(code)}
                                        className="rounded text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                    >
                                        {code.name}
                                    </button>
                                    <div className="font-mono text-xs text-muted-foreground">{code.code}</div>
                                </td>
                                <td className="max-w-sm truncate text-muted-foreground" title={rewards}>
                                    {rewards}
                                </td>
                                <td className="tabular-nums">
                                    {code.redemptions}
                                    {code.max_redemptions != null && <span className="text-muted-foreground"> / {code.max_redemptions}</span>}
                                </td>
                                <td>{status(code, now)}</td>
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
                                        <IconAction label="Edit" onClick={() => setEditing(code)}>
                                            <Pencil />
                                        </IconAction>
                                        <DeleteButton pending={remove.isPending} onDelete={() => setDeleting(code)} />
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </Table>
            )}

            {editing && <GiftCodeDialog initial={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
            {redemptionsOf && <RedemptionsSheet code={redemptionsOf} name={name} onClose={() => setRedemptionsOf(null)} />}
            <ConfirmDialog
                open={deleting !== null}
                onCancel={() => setDeleting(null)}
                title={`Delete ${deleting?.name ?? "gift code"}?`}
                description="The code stops working and its redemption history goes with it. What players already received is kept."
                action="Delete gift code"
                onConfirm={() => {
                    const target = deleting!;
                    setDeleting(null);
                    remove.mutate(target.id, { onSuccess: () => toast.success(`Deleted ${target.name}`) });
                }}
            />
        </Page>
    );
}

function GiftCodeDialog({ initial, onClose }: { initial?: GiftCode; onClose: () => void }) {
    const [name, setName] = useState(initial?.name ?? "");
    const [code, setCode] = useState(initial?.code ?? "");
    const [rewards, setRewards] = useState<Reward[]>(initial?.rewards ?? [newReward("cosmetic")]);
    const [max, setMax] = useState(initial?.max_redemptions?.toString() ?? "");
    const [startsAt, setStartsAt] = useState(toLocalInput(initial?.starts_at));
    const [endsAt, setEndsAt] = useState(toLocalInput(initial?.ends_at));
    const [enabled, setEnabled] = useState(initial?.enabled ?? true);

    const save = useAdminMutation<void>(() => ({
        method: "POST",
        path: initial ? `/v1/admin/gift-codes/${initial.id}` : "/v1/admin/gift-codes",
        body: {
            name,
            code: code.trim() || null,
            rewards,
            max_redemptions: optionalNumber(max),
            starts_at: scheduledAt(startsAt, initial?.starts_at),
            ends_at: scheduledAt(endsAt, initial?.ends_at),
            enabled,
        },
    }));
    const problem = !name.trim()
        ? "Give it a name."
        : !rewards.length
          ? "Add at least one reward."
          : rewards.some((r) => r.type === "cosmetic" && !r.cosmetic_id)
            ? "Every cosmetic reward needs a cosmetic."
            : null;

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={initial ? `Edit ${initial.name}` : "New gift code"}
            description={initial ? "Players who already redeemed it keep what they got." : "Players redeem the code once each for every reward below."}
            onSubmit={() =>
                save.mutate(undefined, {
                    onSuccess: () => {
                        toast.success(initial ? `Saved ${name}` : `Created ${name}`);
                        onClose();
                    },
                })
            }
            submitLabel={initial ? "Save" : "Create"}
            pending={save.isPending}
            disabled={problem !== null}
            error={save.error}
            wide
        >
            <div className="flex flex-wrap gap-3 pt-4">
                <Field label="Name" help="Only staff see it.">
                    <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Winter giveaway" className={inputClass} />
                </Field>
                <Field label="Code" help={initial ? "4 to 32 letters, digits or hyphens." : "Leave blank to generate one."}>
                    <CodeInput
                        value={code}
                        onChange={setCode}
                        required={!!initial}
                        minLength={4}
                        maxLength={32}
                        pattern="[A-Za-z0-9\-]+"
                        placeholder={initial ? undefined : "WINTER-2026"}
                    />
                </Field>
            </div>
            <div className="flex flex-wrap gap-3">
                <Field label="Max redemptions" help="Across all players. Blank for unlimited.">
                    <input type="number" min={1} value={max} onChange={(e) => setMax(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Starts" help="Blank to work right away.">
                    <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Ends" help="Blank to never end.">
                    <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inputClass} />
                </Field>
            </div>
            <Toggle label="Enabled" description="A disabled code can't be redeemed." checked={enabled} onChange={setEnabled} />

            <div className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">
                    Rewards <span className="text-muted-foreground">({rewards.length})</span>
                </h3>
                {rewards.map((reward, index) => (
                    <div key={index} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
                        <div className="flex items-start gap-2">
                            <div className="flex min-w-0 flex-1 flex-col gap-3">
                                <RewardFields reward={reward} onChange={(next) => setRewards(rewards.map((r, i) => (i === index ? next : r)))} />
                            </div>
                            {rewards.length > 1 && (
                                <IconAction label="Remove reward" onClick={() => setRewards(rewards.filter((_, i) => i !== index))}>
                                    <Trash2 />
                                </IconAction>
                            )}
                        </div>
                    </div>
                ))}
                {rewards.length < 20 && (
                    <Button variant="outline" className="w-fit" onClick={() => setRewards([...rewards, newReward("cosmetic")])}>
                        <Plus />
                        Add reward
                    </Button>
                )}
            </div>
            {problem && <p className="text-sm text-muted-foreground">{problem}</p>}
        </FormDialog>
    );
}

function RedemptionsSheet({ code, name, onClose }: { code: GiftCode; name: (id: number) => string; onClose: () => void }) {
    const redemptions = useAdminQuery<Redemption[]>(`/v1/admin/gift-codes/${code.id}/redemptions`);

    return (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="w-full gap-0 sm:max-w-3xl">
                <SheetHeader className="border-b">
                    <SheetTitle>Redemptions of {code.name}</SheetTitle>
                    <SheetDescription>{redemptions.data ? `${redemptions.data.length} redemptions` : "Loading redemptions…"}</SheetDescription>
                </SheetHeader>
                <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                    <ErrorBanner error={redemptions.error} />
                    {redemptions.isPending ? (
                        <ListSkeleton rows={6} />
                    ) : (
                        <Table headers={["Player", "Granted", "Redeemed"]} empty={!redemptions.data?.length} emptyText="Nobody has redeemed it yet.">
                            {redemptions.data?.map((redemption) => (
                                <tr key={redemption.player}>
                                    <td>
                                        {redemption.username ?? redemption.player}
                                        <div className="font-mono text-xs text-muted-foreground">{redemption.player}</div>
                                    </td>
                                    <td className="max-w-sm">
                                        {redemption.granted.map((granted, index) => (
                                            <div key={index} className="flex items-center gap-2">
                                                <Badge>{granted.type}</Badge>
                                                <span className="truncate">{describeGranted(granted, name)}</span>
                                            </div>
                                        ))}
                                    </td>
                                    <td className="text-xs text-muted-foreground">{formatDate(redemption.redeemed_at)}</td>
                                </tr>
                            ))}
                        </Table>
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
