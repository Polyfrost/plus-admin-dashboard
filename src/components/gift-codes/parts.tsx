import { useId, useState } from "react";
import { ChevronsUpDown, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Field, IconAction, OptionSelect, Toggle, inputClass } from "@/components/store/shared";
import { useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { RewardFields, describeReward, newReward } from "@/components/events/DailyRewards";
import type { Reward } from "@/components/events/types";
import { useInfiniteQuery } from "@tanstack/react-query";
import { adminRequest, useAdminQuery, type Paged } from "@/lib/store-api";
import { useSession } from "@/lib/session";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CountFailed, plural, useImpact } from "@/components/impact";
import { cn } from "@/lib/utils";
import {
    BACKGROUND_AMOUNT,
    MAX_AMOUNT,
    NO_GROUP,
    RECIPIENT_KINDS,
    kindLabel,
    prefixLabel,
    useDebounced,
    withQuery,
    type CodeStatusValue,
    type GiftCode,
    type GiftCodeGroup,
    type Recipient,
    type RecipientKind,
    useRevokeCode,
} from "./api";

export function useRewardText() {
    const cosmetics = useCosmeticItems("first");
    const name = (id: number) => cosmetics.items.find((item) => item.id === id)?.name ?? `#${id}`;
    return { name, describe: (rewards: Reward[]) => rewards.map((reward) => describeReward(reward, name)).join(", ") };
}

export function rewardsProblem(rewards: Reward[]): string | null {
    if (!rewards.length) return "Add at least one reward.";
    if (rewards.some((r) => r.type === "cosmetic" && !r.cosmetic_id)) return "Every cosmetic reward needs a cosmetic.";
    return null;
}

export function RewardsEditor({ rewards, onChange }: { rewards: Reward[]; onChange: (next: Reward[]) => void }) {
    return (
        <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">
                Rewards <span className="text-muted-foreground">({rewards.length})</span>
            </h3>
            {rewards.map((reward, index) => (
                <div key={index} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
                    <div className="flex items-start gap-2">
                        <div className="flex min-w-0 flex-1 flex-col gap-3">
                            <RewardFields reward={reward} onChange={(next) => onChange(rewards.map((r, i) => (i === index ? next : r)))} />
                        </div>
                        {rewards.length > 1 && (
                            <IconAction label="Remove reward" onClick={() => onChange(rewards.filter((_, i) => i !== index))}>
                                <Trash2 />
                            </IconAction>
                        )}
                    </div>
                </div>
            ))}
            {rewards.length < 20 && (
                <Button variant="outline" className="w-fit" onClick={() => onChange([...rewards, newReward("cosmetic")])}>
                    <Plus />
                    Add reward
                </Button>
            )}
        </div>
    );
}

export function StatusBadge({ status }: { status: CodeStatusValue }) {
    switch (status) {
        case "disabled":
            return <Badge>Disabled</Badge>;
        case "ended":
            return <Badge>Ended</Badge>;
        case "used_up":
            return <Badge tone="amber">Used up</Badge>;
        case "upcoming":
            return <Badge tone="blue">Upcoming</Badge>;
        default:
            return <Badge tone="green">Active</Badge>;
    }
}

export function GroupPicker({
    value,
    current,
    onChange,
}: {
    value: string | undefined;
    current: GiftCodeGroup | undefined;
    onChange: (next: string | undefined) => void;
}) {
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const q = useDebounced(typed, 300).trim();
    const session = useSession();
    const found = useInfiniteQuery({
        queryKey: ["store", session.env, "gift-code-group-picker", q],
        queryFn: ({ pageParam }) =>
            adminRequest(
                session,
                "GET",
                withQuery(
                    "/v1/admin/gift-code-groups",
                    new URLSearchParams({ sort: "name", page: String(pageParam), nb: "20", ...(q ? { search: q } : {}) }),
                ),
            ) as Promise<Paged<GiftCodeGroup>>,
        initialPageParam: 1,
        getNextPageParam: (last, pages) => (pages.length < last.total_pages ? pages.length + 1 : undefined),
        enabled: open,
    });
    const groups = found.data?.pages.flatMap((page) => page.items) ?? [];
    const label = value === undefined ? "All codes" : value === NO_GROUP ? "No group" : (current?.name ?? "Group");
    const pick = (next: string | undefined) => {
        onChange(next);
        setOpen(false);
        setTyped("");
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button variant="outline" role="combobox" aria-expanded={open} aria-label="Group" className="min-w-32 justify-between font-normal">
                    <span className="max-w-48 truncate">{label}</span>
                    <ChevronsUpDown className="opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-0">
                <Command shouldFilter={false}>
                    <CommandInput value={typed} onValueChange={setTyped} placeholder="Search groups" />
                    <CommandList>
                        {!q && (
                            <CommandGroup>
                                <CommandItem value="all" data-checked={value === undefined} onSelect={() => pick(undefined)}>
                                    All codes
                                </CommandItem>
                                <CommandItem value={NO_GROUP} data-checked={value === NO_GROUP} onSelect={() => pick(NO_GROUP)}>
                                    No group
                                </CommandItem>
                            </CommandGroup>
                        )}
                        <CommandGroup heading={q ? undefined : "Groups"}>
                            {groups.map((group) => (
                                <CommandItem
                                    key={group.id}
                                    value={String(group.id)}
                                    data-checked={value === String(group.id)}
                                    onSelect={() => pick(String(group.id))}
                                >
                                    <span className="truncate">{group.name}</span>
                                    <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                                        {group.prefix ? `${prefixLabel(group.prefix)} ` : ""}#{group.id}
                                    </span>
                                </CommandItem>
                            ))}
                            {found.hasNextPage && (
                                <CommandItem
                                    value="more"
                                    disabled={found.isFetchingNextPage}
                                    onSelect={() => void found.fetchNextPage()}
                                    className="justify-center text-muted-foreground"
                                >
                                    {found.isFetchingNextPage ? "Loading more…" : "Show more groups"}
                                </CommandItem>
                            )}
                        </CommandGroup>
                        {found.isPending ? (
                            <div className="py-6 text-center text-sm text-muted-foreground">Loading groups…</div>
                        ) : (
                            !groups.length && <CommandEmpty>No groups match.</CommandEmpty>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}

export function RedeemedBar({ redeemed, exported, total }: { redeemed: number; exported?: number; total: number }) {
    const share = (part: number) => (total ? Math.min(100, (part / total) * 100) : 0);
    return (
        <div className="flex flex-col gap-1">
            <span className="tabular-nums">
                {redeemed.toLocaleString()}
                {exported === undefined ? (
                    <span className="text-muted-foreground"> / {total.toLocaleString()}</span>
                ) : (
                    <span className="text-muted-foreground">
                        {" "}
                        redeemed · {exported.toLocaleString()} exported of {total.toLocaleString()}
                    </span>
                )}
            </span>
            <div className="relative h-1 w-32 overflow-hidden rounded-full bg-muted" aria-hidden>
                {exported !== undefined && (
                    <div className="absolute inset-y-0 left-0 rounded-full bg-primary/30" style={{ width: `${share(exported)}%` }} />
                )}
                <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${share(redeemed)}%` }} />
            </div>
        </div>
    );
}

export function GenerationProgress({ group }: { group: GiftCodeGroup }) {
    const total = group.codes + group.pending_codes;
    const share = total ? Math.min(100, (group.codes / total) * 100) : 0;
    return (
        <div className="flex flex-col gap-1 text-xs">
            <span className="tabular-nums text-muted-foreground" aria-live="polite">
                Generating… {group.codes.toLocaleString()} of {total.toLocaleString()}
            </span>
            <div
                role="progressbar"
                aria-label={`Generating codes for ${group.name}`}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={group.codes}
                className="h-1 w-32 overflow-hidden rounded-full bg-muted"
            >
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${share}%` }} />
            </div>
        </div>
    );
}

export function RecipientLabel({ group }: { group: Pick<GiftCodeGroup, "recipient_kind" | "recipient"> }) {
    return (
        <span className="flex flex-wrap items-center gap-1.5">
            <Badge tone={group.recipient_kind === "other" ? "gray" : "blue"}>{kindLabel(group.recipient_kind)}</Badge>
            {group.recipient && <span className="truncate">{group.recipient}</span>}
        </span>
    );
}

export function useRecipients() {
    return useAdminQuery<Recipient[]>("/v1/admin/gift-code-groups/recipients");
}

export interface RecipientValues {
    kind: RecipientKind;
    recipient: string;
    notes: string;
    onePerPlayer: boolean;
}

export const recipientBody = (values: RecipientValues) => ({
    recipient_kind: values.kind,
    recipient: values.recipient.trim() || null,
    notes: values.notes.trim() || null,
    one_per_player: values.onePerPlayer,
});

export function RecipientFields({ values, onChange }: { values: RecipientValues; onChange: (next: RecipientValues) => void }) {
    const listId = useId();
    const recipients = useRecipients();
    const names = [
        ...new Set(
            (recipients.data ?? [])
                .filter((r) => r.recipient && r.recipient_kind === values.kind)
                .map((r) => r.recipient as string),
        ),
    ];
    const set = (patch: Partial<RecipientValues>) => onChange({ ...values, ...patch });

    return (
        <div className="flex flex-col gap-3">
            <h3 className="text-sm font-medium">Who it's for</h3>
            <div className="flex flex-wrap gap-3">
                <Field label="Kind">
                    <OptionSelect
                        aria-label="Kind"
                        value={values.kind}
                        onChange={(kind) => set({ kind })}
                        options={RECIPIENT_KINDS}
                        className="min-w-36"
                    />
                </Field>
                <Field label="Name" help="Optional. Who gets the codes, like a creator or a server.">
                    <input
                        value={values.recipient}
                        onChange={(e) => set({ recipient: e.target.value })}
                        list={listId}
                        maxLength={64}
                        placeholder="Hone"
                        className={inputClass}
                    />
                    <datalist id={listId}>
                        {names.map((name) => (
                            <option key={name} value={name} />
                        ))}
                    </datalist>
                </Field>
            </div>
            <Field label="Notes" help="Optional. Only staff see them.">
                <textarea
                    value={values.notes}
                    onChange={(e) => set({ notes: e.target.value })}
                    rows={2}
                    maxLength={1000}
                    placeholder="For the December video"
                    className={inputClass}
                />
            </Field>
            <Toggle
                label="One code per player"
                description="A player can only redeem one code from this group."
                checked={values.onePerPlayer}
                onChange={(onePerPlayer) => set({ onePerPlayer })}
            />
        </div>
    );
}

const AMOUNTS = [10, 100, 1000, 10000, 100000, 1000000];

export function AmountField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
    const labelId = useId();
    return (
        <div role="group" aria-labelledby={labelId} className="flex flex-col gap-1.5 text-sm">
            <span id={labelId} className="font-medium">
                How many codes
            </span>
            <div className="flex flex-wrap gap-2">
                {AMOUNTS.map((amount) => (
                    <Button
                        key={amount}
                        type="button"
                        size="sm"
                        variant={value === String(amount) ? "default" : "outline"}
                        onClick={() => onChange(String(amount))}
                    >
                        {amount.toLocaleString()}
                    </Button>
                ))}
                <input
                    type="number"
                    min={1}
                    max={MAX_AMOUNT}
                    required
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    aria-label="How many codes"
                    className={cn(inputClass, "w-32")}
                />
            </div>
            <span className="text-xs text-muted-foreground">
                1 to {MAX_AMOUNT.toLocaleString()}. Over {BACKGROUND_AMOUNT.toLocaleString()}, the codes are made in the background.
            </span>
        </div>
    );
}

export function amountProblem(value: string): string | null {
    const amount = Number(value);
    return Number.isInteger(amount) && amount >= 1 && amount <= MAX_AMOUNT
        ? null
        : `Pick how many codes to make, from 1 to ${MAX_AMOUNT.toLocaleString()}.`;
}

export function RevokeCodeDialog({ code, onClose }: { code: GiftCode | null; onClose: () => void }) {
    const [keepEnabled, setKeepEnabled] = useState(false);
    const revoke = useRevokeCode();
    const impact = useImpact("revokeGiftCode", code?.id ?? null, () => ({ id: code?.id, body: {} }), code !== null);
    const redeemers = impact.number("players");
    const close = () => {
        setKeepEnabled(false);
        onClose();
    };
    const disabledNote = keepEnabled ? "" : " The code is disabled too.";

    return (
        <ConfirmDialog
            open={code !== null}
            onCancel={close}
            title={`Take back rewards from ${code?.code ?? "this code"}?`}
            description={
                impact.counting
                    ? "Counting who redeemed it."
                    : redeemers === 0
                      ? `Nobody redeemed it, so nobody loses anything.${disabledNote}`
                      : `${redeemers === undefined ? "Everyone who redeemed it loses" : plural(redeemers, "player loses", "players lose")} what this code gave them. Cosmetics they bought themselves are kept. Coupons from this code are switched off. External rewards can't be taken back here, so handle those by hand.${disabledNote}`
            }
            action="Take back rewards"
            pending={impact.counting || impact.failed}
            onConfirm={() => {
                revoke.run({ id: code!.id, disable: !keepEnabled });
                close();
            }}
        >
            {impact.failed && <CountFailed label="Couldn't count who redeemed it." onRetry={impact.retry} />}
            <Toggle
                label="Keep the code enabled"
                description="Players who haven't redeemed it can still use it."
                checked={keepEnabled}
                onChange={setKeepEnabled}
            />
        </ConfirmDialog>
    );
}
