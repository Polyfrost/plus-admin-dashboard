import { useState } from "react";
import { ArrowDownUp, ChevronDown, Copy, Plus, Trash2, X } from "lucide-react";
import { Collapsible } from "radix-ui";
import { formatMinor } from "@/lib/store-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CheckList, Field, Toggle, inputClass } from "@/components/store/shared";
import { CosmeticPicker, useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { useTargetItems, type Targets } from "@/components/store/DiscountsPanel";
import { NO_TARGETS, type CouponReward, type Reward } from "./types";
import type { KindDef } from "./kinds";

/* ---------- Shapes ---------- */

const MEASURES = {
    playtime: { label: "Play time", unit: "minutes", scale: 60 },
    chat_messages: { label: "Chat messages", unit: "messages", scale: 1 },
    friends: { label: "Friends", unit: "friends", scale: 1 },
    referrals: { label: "Referrals since opening", unit: "referrals", scale: 1 },
    total_referrals: { label: "Referrals, all time", unit: "referrals", scale: 1 },
    host_world: { label: "Host a world", unit: "minutes", scale: 60 },
    linked_account: { label: "Linked account", unit: "", scale: 1 },
} as const;
type Measure = keyof typeof MEASURES;

interface Requirement {
    type: Measure;
    target: number;
    provider?: "discord";
}

interface DayReward {
    day: string;
    reward: Reward;
    requirements: Requirement[];
}

export interface DailyRewardsConfig {
    claim_window_hours: number;
    rewards: DayReward[];
}

const REWARD_TYPES: Record<Reward["type"], string> = {
    cosmetic: "Cosmetic",
    coupon: "Coupon (one code per player)",
    external: "External (fulfilled by staff)",
};

const today = () => new Date().toISOString().slice(0, 10);
const nextDay = (day: string) => {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
};

export function newReward(type: Reward["type"]): Reward {
    if (type === "cosmetic") return { type, cosmetic_id: 0 };
    if (type === "external") return { type, name: "", message: "", preview_url: null };
    return {
        type,
        name: "",
        prefix: "",
        percent_off: 10,
        amount_off_minor: null,
        currency: null,
        applies_to_all: true,
        apply_individually: true,
        targets: NO_TARGETS,
        min_subtotal_minor: null,
        valid_days: null,
    };
}

export function describeReward(reward: Reward, name: (id: number) => string): string {
    switch (reward.type) {
        case "cosmetic":
            return reward.cosmetic_id ? name(reward.cosmetic_id) : "No cosmetic chosen";
        case "coupon":
            return `${reward.name || "Coupon"}: ${
                reward.percent_off != null
                    ? `${reward.percent_off}% off`
                    : `${formatMinor(reward.amount_off_minor, reward.currency)} off`
            }`;
        case "external":
            return `${reward.name || "External"} (external)`;
    }
}

/* ---------- Kind ---------- */

export const dailyRewards: KindDef<DailyRewardsConfig> = {
    label: "Daily rewards",
    description:
        "One reward per UTC day, claimable in game for a window from the start of its day. Rewards stay hidden until they open and can ask for activity first.",
    defaults: () => ({
        claim_window_hours: 24,
        rewards: [{ day: today(), reward: newReward("cosmetic"), requirements: [] }],
    }),
    Editor: DailyRewardsEditor,
    summary: (config, name) =>
        `${config.rewards.length} day${config.rewards.length === 1 ? "" : "s"} · ${config.claim_window_hours}h window · ${config.rewards
            .map((day) => describeReward(day.reward, name))
            .join(", ")}`,
    slots: (config) => config.rewards.map((day) => day.day),
    problem: (config) => {
        if (!config.rewards.length) return "Add at least one day.";
        if (new Set(config.rewards.map((day) => day.day)).size !== config.rewards.length) return "Two days share a date.";
        if (config.rewards.some((day) => day.reward.type === "cosmetic" && !day.reward.cosmetic_id))
            return "Every cosmetic reward needs a cosmetic.";
        return null;
    },
};

/* ---------- Editor ---------- */

/** Matches `inputClass` height next to native inputs. */
const selectClass = "w-full data-[size=default]:h-9";

type DayOrder = "asc" | "desc";
const DAY_ORDER_KEY = "events.dayOrder";

function readDayOrder(): DayOrder {
    try {
        return localStorage.getItem(DAY_ORDER_KEY) === "desc" ? "desc" : "asc";
    } catch {
        return "asc";
    }
}

function DailyRewardsEditor({
    config,
    onChange,
}: {
    config: DailyRewardsConfig;
    onChange: (next: DailyRewardsConfig) => void;
}) {
    const days = config.rewards;
    const setDays = (rewards: DayReward[]) => onChange({ ...config, rewards });
    const cosmetics = useCosmeticItems("first");
    const name = (id: number) => cosmetics.items.find((item) => item.id === id)?.name ?? `#${id}`;
    // Only the display is sorted; the saved order stays as entered.
    const [order, setOrder] = useState(readDayOrder);
    const sorted = days
        .map((day, index) => ({ day, index }))
        .sort((a, b) => (order === "asc" ? 1 : -1) * a.day.day.localeCompare(b.day.day) || a.index - b.index);
    const flipOrder = () => {
        const next = order === "asc" ? "desc" : "asc";
        setOrder(next);
        try {
            localStorage.setItem(DAY_ORDER_KEY, next);
        } catch {
            // Private mode: the choice just isn't remembered.
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <Field
                label="Claim window (hours)"
                help="From the start of each UTC day; 24 means that day only."
                className="max-w-60"
            >
                <input
                    type="number"
                    min={1}
                    max={65535}
                    value={config.claim_window_hours}
                    onChange={(e) => onChange({ ...config, claim_window_hours: Number(e.target.value) })}
                    required
                    className={inputClass}
                />
            </Field>

            <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium">
                        Days <span className="text-muted-foreground">({days.length})</span>
                    </h3>
                    {days.length > 1 && (
                        <Button type="button" variant="ghost" size="sm" onClick={flipOrder} aria-label="Sort days" className="text-muted-foreground">
                            <ArrowDownUp />
                            {order === "asc" ? "Earliest first" : "Latest first"}
                        </Button>
                    )}
                </div>
                {sorted.map(({ day, index }) => (
                    <DayEditor
                        key={index}
                        day={day}
                        summary={describeReward(day.reward, name)}
                        defaultOpen={days.length === 1}
                        onChange={(next) => setDays(days.map((d, i) => (i === index ? { ...d, ...next } : d)))}
                        onDuplicate={() =>
                            setDays([...days.slice(0, index + 1), { ...structuredClone(day), day: nextDay(day.day) }, ...days.slice(index + 1)])
                        }
                        onRemove={days.length > 1 ? () => setDays(days.filter((_, i) => i !== index)) : undefined}
                    />
                ))}
                <Button
                    type="button"
                    variant="outline"
                    className="w-fit"
                    onClick={() => {
                        const last = days.at(-1);
                        setDays([
                            ...days,
                            last
                                ? { ...structuredClone(last), day: nextDay(last.day) }
                                : { day: today(), reward: newReward("cosmetic"), requirements: [] },
                        ]);
                    }}
                >
                    <Plus />
                    Add the next day
                </Button>
            </div>
        </div>
    );
}

function IconButton({ label, onClick, children, className }: { label: string; onClick: () => void; children: React.ReactNode; className?: string }) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} className={cn("text-muted-foreground", className)}>
                    {children}
                </Button>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
        </Tooltip>
    );
}

function DayEditor({
    day,
    summary,
    defaultOpen,
    onChange,
    onDuplicate,
    onRemove,
}: {
    day: DayReward;
    summary: string;
    defaultOpen: boolean;
    onChange: (next: Partial<DayReward>) => void;
    onDuplicate: () => void;
    onRemove?: () => void;
}) {
    const reward = day.reward;
    const missing = reward.type === "cosmetic" && !reward.cosmetic_id;

    return (
        <Collapsible.Root defaultOpen={defaultOpen} className="group/day rounded-lg border bg-card">
            <div className="flex items-center gap-2 p-2 pl-3">
                <Collapsible.Trigger className="flex min-w-0 flex-1 items-center gap-3 rounded text-left text-sm focus-visible:outline-2 focus-visible:outline-ring">
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=closed]/day:-rotate-90" />
                    <span className="shrink-0 font-mono tabular-nums">{day.day || "No date"}</span>
                    <span className={cn("truncate", missing ? "text-destructive" : "text-muted-foreground")}>{summary}</span>
                    {day.requirements.length > 0 && (
                        <span className="shrink-0 text-xs text-muted-foreground">
                            · {day.requirements.length} requirement{day.requirements.length === 1 ? "" : "s"}
                        </span>
                    )}
                </Collapsible.Trigger>
                <IconButton label="Duplicate as the next day" onClick={onDuplicate}>
                    <Copy />
                </IconButton>
                {onRemove && (
                    <IconButton label="Remove day" onClick={onRemove} className="hover:text-destructive">
                        <Trash2 />
                    </IconButton>
                )}
            </div>
            <Collapsible.Content className="flex flex-col gap-4 border-t p-3">
                <Field label="Day (UTC)" className="max-w-48">
                    <input type="date" value={day.day} onChange={(e) => onChange({ day: e.target.value })} required className={inputClass} />
                </Field>
                <RewardFields reward={reward} onChange={(next) => onChange({ reward: next })} />
                <RequirementsEditor requirements={day.requirements} onChange={(requirements) => onChange({ requirements })} />
            </Collapsible.Content>
        </Collapsible.Root>
    );
}

/** The type and settings of one reward, shared by events and gift codes. */
export function RewardFields({ reward, onChange }: { reward: Reward; onChange: (next: Reward) => void }) {
    const cosmetics = useCosmeticItems("first");
    const setReward = (next: Partial<Reward>) => onChange({ ...reward, ...next } as Reward);
    const missing = reward.type === "cosmetic" && !reward.cosmetic_id;

    return (
        <>
            <Field label="Reward" className="max-w-72">
                <Select value={reward.type} onValueChange={(next) => onChange(newReward(next as Reward["type"]))}>
                    <SelectTrigger className={selectClass}>
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {Object.entries(REWARD_TYPES).map(([type, label]) => (
                            <SelectItem key={type} value={type}>
                                {label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            {reward.type === "cosmetic" && (
                <div className="flex flex-col gap-1.5 text-sm">
                    <span className="font-medium">Cosmetic</span>
                    <CosmeticPicker
                        items={cosmetics.items}
                        value={reward.cosmetic_id ? [reward.cosmetic_id] : []}
                        onChange={(ids) => setReward({ cosmetic_id: ids[0] ?? 0 })}
                        multiple={false}
                        invalid={missing}
                    />
                    <span className="text-xs text-muted-foreground">A grouped cosmetic grants its whole group.</span>
                </div>
            )}
            {reward.type === "coupon" && <CouponEditor reward={reward} onChange={setReward} />}
            {reward.type === "external" && (
                <div className="flex flex-wrap gap-3">
                    <Field label="Name">
                        <input value={reward.name} onChange={(e) => setReward({ name: e.target.value })} required placeholder="Discord Nitro" className={inputClass} />
                    </Field>
                    <Field label="Message" help="Shown to the player, e.g. how to collect it.">
                        <input value={reward.message} onChange={(e) => setReward({ message: e.target.value })} required className={inputClass} />
                    </Field>
                    <Field label="Image or video URL" help="Optional.">
                        <input
                            type="url"
                            value={reward.preview_url ?? ""}
                            onChange={(e) => setReward({ preview_url: e.target.value || null })}
                            className={inputClass}
                        />
                    </Field>
                </div>
            )}
        </>
    );
}

function CouponEditor({ reward, onChange }: { reward: CouponReward; onChange: (next: Partial<CouponReward>) => void }) {
    const products = useCosmeticItems("key", { bundles: true });
    const lists = useTargetItems();
    const fixed = reward.amount_off_minor != null;
    const picked = [
        ...reward.targets.bundles.map((id) => `b${id}`),
        ...reward.targets.cosmetic_groups.map((id) => `g${id}`),
        ...reward.targets.cosmetics.map((id) => `c${id}`),
    ];
    const ids = (keys: string[], prefix: string) => keys.filter((k) => k.startsWith(prefix)).map((k) => Number(k.slice(1)));
    const setTargets = (next: Partial<Targets>) => onChange({ targets: { ...reward.targets, ...next } });

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
                <Field label="Coupon name">
                    <input value={reward.name} onChange={(e) => onChange({ name: e.target.value })} required className={inputClass} />
                </Field>
                <Field label="Code prefix" help="Up to 12 characters: XMAS gives XMAS-7KQ2M9TA.">
                    <input
                        value={reward.prefix}
                        maxLength={12}
                        onChange={(e) => onChange({ prefix: e.target.value.toUpperCase() })}
                        required
                        className={`${inputClass} font-mono`}
                    />
                </Field>
                <Field label="Discount">
                    <Select
                        value={fixed ? "fixed" : "percent"}
                        onValueChange={(next) =>
                            onChange(
                                next === "fixed"
                                    ? { percent_off: null, amount_off_minor: 100, currency: "usd" }
                                    : { percent_off: 10, amount_off_minor: null, currency: null },
                            )
                        }
                    >
                        <SelectTrigger className={selectClass}>
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="percent">Percent off</SelectItem>
                            <SelectItem value="fixed">Fixed amount off</SelectItem>
                        </SelectContent>
                    </Select>
                </Field>
                {fixed ? (
                    <>
                        <Field label="Amount off" help="In major units, e.g. 2.50.">
                            <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={(reward.amount_off_minor ?? 0) / 100}
                                onChange={(e) => onChange({ amount_off_minor: Math.round(Number(e.target.value) * 100) })}
                                className={inputClass}
                            />
                        </Field>
                        <Field label="Currency">
                            <input
                                value={reward.currency ?? ""}
                                onChange={(e) => onChange({ currency: e.target.value.toLowerCase() })}
                                className={inputClass}
                            />
                        </Field>
                    </>
                ) : (
                    <Field label="Percent off">
                        <input
                            type="number"
                            min={1}
                            max={100}
                            value={reward.percent_off ?? ""}
                            onChange={(e) => onChange({ percent_off: Number(e.target.value) })}
                            className={inputClass}
                        />
                    </Field>
                )}
            </div>

            <Toggle
                label="Applies to the whole store"
                checked={reward.applies_to_all}
                onChange={(applies_to_all) => onChange({ applies_to_all, targets: NO_TARGETS })}
            />
            {!reward.applies_to_all && (
                <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5 text-sm">
                        <span className="font-medium">Products</span>
                        <CosmeticPicker
                            items={products.items}
                            value={picked}
                            onChange={(keys) =>
                                setTargets({ bundles: ids(keys, "b"), cosmetic_groups: ids(keys, "g"), cosmetics: ids(keys, "c") })
                            }
                            title="Choose products"
                            placeholder="No products chosen"
                        />
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                        <Field label="Tags">
                            <CheckList items={lists.tags} selected={reward.targets.tags} onChange={(tags) => setTargets({ tags })} empty="No tags yet." />
                        </Field>
                        <Field label="Collections">
                            <CheckList
                                items={lists.collections}
                                selected={reward.targets.collections}
                                onChange={(collections) => setTargets({ collections })}
                                empty="No collections yet."
                            />
                        </Field>
                    </div>
                </div>
            )}

            <Collapsible.Root className="group/more flex flex-col gap-3">
                <Collapsible.Trigger className="flex w-fit items-center gap-1 rounded text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                    <ChevronDown className="size-4 transition-transform group-data-[state=closed]/more:-rotate-90" />
                    More coupon options
                </Collapsible.Trigger>
                <Collapsible.Content className="flex flex-col gap-3">
                    <div className="flex flex-wrap gap-3">
                        <Field label="Valid for (days)" help="Counted from the claim; empty never expires.">
                            <input
                                type="number"
                                min={1}
                                value={reward.valid_days ?? ""}
                                onChange={(e) => onChange({ valid_days: e.target.value ? Number(e.target.value) : null })}
                                className={inputClass}
                            />
                        </Field>
                        <Field label="Minimum basket" help="In major units; empty for none.">
                            <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={reward.min_subtotal_minor != null ? reward.min_subtotal_minor / 100 : ""}
                                onChange={(e) =>
                                    onChange({ min_subtotal_minor: e.target.value ? Math.round(Number(e.target.value) * 100) : null })
                                }
                                className={inputClass}
                            />
                        </Field>
                    </div>
                    {fixed && (
                        <Toggle
                            label="Take the amount off each covered item, not once off the order"
                            checked={reward.apply_individually}
                            onChange={(apply_individually) => onChange({ apply_individually })}
                        />
                    )}
                </Collapsible.Content>
            </Collapsible.Root>
        </div>
    );
}

function RequirementsEditor({
    requirements,
    onChange,
}: {
    requirements: Requirement[];
    onChange: (next: Requirement[]) => void;
}) {
    const patch = (index: number, next: Partial<Requirement>) =>
        onChange(requirements.map((r, i) => (i === index ? { ...r, ...next } : r)));

    return (
        <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-1 font-medium">Requirements</legend>
            <p className="-mt-1 text-xs text-muted-foreground">
                All must be met to claim. Activity counts from when the reward opens; friends and all-time referrals count however long ago.
            </p>
            {requirements.map((requirement, index) => {
                const measure = MEASURES[requirement.type];
                return (
                    <div key={index} className="flex flex-wrap items-center gap-2">
                        <Select
                            value={requirement.type}
                            onValueChange={(next) => {
                                const type = next as Measure;
                                patch(
                                    index,
                                    type === "linked_account"
                                        ? { type, target: 1, provider: "discord" }
                                        : { type, target: MEASURES[type].scale, provider: undefined },
                                );
                            }}
                        >
                            <SelectTrigger aria-label={`Requirement ${index + 1}`} className={cn(selectClass, "w-56")}>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {Object.entries(MEASURES).map(([key, m]) => (
                                    <SelectItem key={key} value={key}>
                                        {m.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {requirement.type === "linked_account" ? (
                            <span className="text-muted-foreground">on Discord</span>
                        ) : (
                            <>
                                <input
                                    type="number"
                                    min={1}
                                    aria-label={`Target in ${measure.unit}`}
                                    value={requirement.target / measure.scale}
                                    onChange={(e) => patch(index, { target: Math.round(Number(e.target.value) * measure.scale) })}
                                    className={cn(inputClass, "w-28")}
                                />
                                <span className="text-muted-foreground">{measure.unit}</span>
                            </>
                        )}
                        <IconButton label="Remove requirement" onClick={() => onChange(requirements.filter((_, i) => i !== index))} className="hover:text-destructive">
                            <X />
                        </IconButton>
                    </div>
                );
            })}
            <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-fit"
                onClick={() => onChange([...requirements, { type: "playtime", target: 30 * 60 }])}
            >
                <Plus />
                Add a requirement
            </Button>
        </fieldset>
    );
}
