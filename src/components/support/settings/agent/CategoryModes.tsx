import { useState } from "react";
import { ArrowDown, CircleAlert, CircleCheck, History, Info, Lock, Send } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MODE_HINTS, MODE_LABELS, categoryLabel } from "@/lib/support/copy";
import { useSupportAccess } from "@/lib/support/access";
import type { AgentMode, KbCoverage, SettingsHistoryRow } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { SaveDialog, useSaveFlow } from "@/components/support/settings/agent/common";
import {
    useSaveAgent,
    useThumbsDownReviews,
    type AgentConfig,
    type AgentStatus,
    type Patch,
} from "@/components/support/settings/agent/data";
import {
    CATEGORY_NAMES,
    CATEGORY_NOTES,
    GateRow,
    HUMAN_ONLY,
    METRIC_LABELS,
    MTable,
    ModeSeg,
    Pill,
    REPLY_NOUNS,
    hhmm,
    isToday,
    shortDate,
} from "@/components/support/settings/agent/ui";

export function catName(category: string): string {
    return CATEGORY_NAMES[category] ?? categoryLabel(category);
}

export interface Drop {
    category: string;
    row: SettingsHistoryRow;
    from: AgentMode;
    to: AgentMode;
}

export function findDrops(config: AgentConfig, history: SettingsHistoryRow[]): Drop[] {
    const seen = new Set<string>();
    const drops: Drop[] = [];
    for (const row of history) {
        const match = /^support_agent\.category_modes\.(.+)$/.exec(row.key);
        if (!match || seen.has(match[1])) continue;
        seen.add(match[1]);
        const category = match[1];
        const now = config.category_modes[category] ?? config.mode;
        if (row.actor_user_id === null && row.data?.reason === "auto_downgrade" && row.after === now) {
            drops.push({ category, row, from: (row.before as AgentMode) ?? "send", to: now });
        }
    }
    return drops;
}

function dropData(row: SettingsHistoryRow) {
    const data = (row.data ?? {}) as Record<string, unknown>;
    return {
        metric: typeof data.metric === "string" ? data.metric : null,
        value: typeof data.value === "number" ? data.value : null,
        limit: typeof data.limit === "number" ? data.limit : null,
    };
}

export function dropReason(row: SettingsHistoryRow, long: boolean): string | null {
    const { metric, value, limit } = dropData(row);
    if (!metric || value === null) return null;
    const name = METRIC_LABELS[metric] ?? metric.replace(/_/g, " ");
    const over = long ? "over the last 24 hours" : "over 24 hours";
    return `${name} reached ${Math.round(value * 100)}% ${over}.${limit !== null ? ` The limit is ${Math.round(limit * 100)}%.` : ""}`;
}

export function whenText(iso: string): string {
    return isToday(iso) ? hhmm(iso) : `${shortDate(iso)}, ${hhmm(iso)}`;
}

function welcome(mode: AgentMode): string {
    if (mode === "send") return "AI answers first";
    if (mode === "off") return "No AI line";
    return "Drafted with AI";
}

function qualityText(value: number): string {
    return value === 0 ? "0%" : `${(value * 100).toFixed(1)}%`;
}

interface PendingMode {
    category: string;
    from: AgentMode;
    to: AgentMode;
}

export function CategoryModes({
    config,
    categories,
    coverage,
    coverageError,
    history,
    status,
    drops,
    canEdit,
    canSend,
    focused,
}: {
    config: AgentConfig;
    categories: string[];
    coverage: KbCoverage | undefined;
    coverageError: unknown;
    history: SettingsHistoryRow[];
    status: AgentStatus | undefined;
    drops: Drop[];
    canEdit: boolean;
    canSend: boolean;
    focused: string | null;
}) {
    const save = useSaveAgent();
    const flow = useSaveFlow<PendingMode>();
    const pending = flow.pending;
    const [selected, setSelected] = useState<string | null>(drops[0]?.category ?? null);
    const turningSend = pending !== null && pending.to === "send";

    const latest = (category: string) => history.find((row) => row.key === `support_agent.category_modes.${category}`);

    const confirm = (reason?: string) => {
        if (!pending) return;
        const patch: Patch = { category_modes: { [pending.category]: pending.to } };
        save.mutate(
            { patch, reason },
            {
                onSuccess: () => {
                    flow.close();
                    toast.success(`${catName(pending.category)} is in ${MODE_LABELS[pending.to].toLowerCase()} now.`);
                },
            },
        );
    };

    return (
        <div className="min-w-0 overflow-x-auto">
            <MTable
                heads={[
                    { label: "Category" },
                    { label: "Mode", width: 250 },
                    { label: "Coverage", width: 120 },
                    { label: "24 h: thumbs down · flags · reopens", width: 220 },
                    { label: "Welcome says", width: 150 },
                ]}
            >
                {categories.map((category) => {
                    const own = config.category_modes[category];
                    const mode = own ?? config.mode;
                    const human = HUMAN_ONLY.has(category);
                    const drop = drops.find((entry) => entry.category === category);
                    const row = latest(category);
                    const setting = `support_agent.category_modes.${category}`;
                    const note =
                        CATEGORY_NOTES[category] ??
                        (mode === "off" && !human
                            ? row?.actor_name
                                ? `Turned off by ${row.actor_name}`
                                : "Turned off by an admin"
                            : null);
                    const topic = coverage?.categories.find((entry) => entry.category === category);
                    const quality = status?.quality[category];
                    const effective = config.enabled ? mode : "off";
                    return (
                        <tr
                            key={category}
                            data-setting={setting}
                            data-sel={selected === category || focused === setting}
                            onClick={() => setSelected(category)}
                        >
                            <td>
                                <div className="flex flex-col gap-px">
                                    <span className="flex items-center gap-1.5 font-medium">
                                        {catName(category)}
                                        {drop && (
                                            <Pill tone="red" square icon={<ArrowDown />}>
                                                Dropped to {MODE_LABELS[drop.to].toLowerCase()} {whenText(drop.row.created_at)}
                                            </Pill>
                                        )}
                                    </span>
                                    {note && <span className="text-xs text-muted-foreground">{note}</span>}
                                </div>
                            </td>
                            <td>
                                {human ? (
                                    <span className="flex items-center gap-1.5">
                                        <Pill tone="gray">Off</Pill>
                                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                            <Lock className="size-3" />
                                            Human only
                                        </span>
                                    </span>
                                ) : (
                                    <ModeSeg
                                        label={`Mode for ${catName(category)}`}
                                        value={mode}
                                        disabled={!canEdit}
                                        locked={!canSend}
                                        onPick={(to) => {
                                            setSelected(category);
                                            flow.start({ category, from: mode, to });
                                        }}
                                        lockedSlot={(button) => (
                                            <Popover>
                                                <PopoverTrigger asChild>{button}</PopoverTrigger>
                                                <PopoverContent align="start" className="w-[300px] gap-0 rounded-[12px] p-4 text-[13px] leading-[18px]">
                                                    <p>
                                                        <Lock className="mr-1 inline size-3.5 align-[-2px]" />
                                                        <span className="font-medium">Send needs Administrator</span>
                                                    </p>
                                                    <p className="mt-1 text-muted-foreground">
                                                        Ask an admin to put {catName(category)} {drop ? "back " : ""}in send. Off, shadow and draft are yours to
                                                        change. Every change is logged in History.
                                                    </p>
                                                </PopoverContent>
                                            </Popover>
                                        )}
                                    />
                                )}
                            </td>
                            <td>
                                <Coverage human={human} covered={topic?.covered} total={topic?.total} failed={!!coverageError} />
                            </td>
                            <td>
                                {quality ? (
                                    <span className="tabular-nums">
                                        <span className={cn(drop && "font-medium text-destructive")}>{qualityText(quality.thumbs_down)}</span>
                                        <span className="text-xs text-muted-foreground"> · </span>
                                        {qualityText(quality.flags)}
                                        <span className="text-xs text-muted-foreground"> · </span>
                                        {qualityText(quality.reopens)}
                                    </span>
                                ) : (
                                    <span className="text-xs text-muted-foreground">{status ? "Not in send" : "No data"}</span>
                                )}
                            </td>
                            <td className="text-xs text-muted-foreground">{welcome(effective)}</td>
                        </tr>
                    );
                })}
            </MTable>
            {coverageError ? <ErrorNote error={coverageError} className="px-3.5 pb-3" /> : null}
            {turningSend && pending ? (
                <SendDialog
                    pending={pending}
                    config={config}
                    drop={drops.find((entry) => entry.category === pending.category) ?? null}
                    busy={save.isPending}
                    error={save.error}
                    onOpenChange={flow.onOpenChange}
                    onConfirm={() => confirm()}
                />
            ) : (
                <SaveDialog
                    open={flow.open}
                    onOpenChange={flow.onOpenChange}
                    title={pending ? `Change ${catName(pending.category)} to ${MODE_LABELS[pending.to].toLowerCase()}?` : ""}
                    description={pending ? MODE_HINTS[pending.to] : undefined}
                    busy={save.isPending}
                    error={save.error}
                    onConfirm={confirm}
                >
                    {pending && (
                        <div className="flex flex-col gap-2 text-sm">
                            <p>
                                {MODE_LABELS[pending.from]} → {MODE_LABELS[pending.to]}
                            </p>
                            {pending.from === "send" && <p className="text-muted-foreground">Only an admin can turn send back on.</p>}
                        </div>
                    )}
                </SaveDialog>
            )}
        </div>
    );
}

function SendDialog({
    pending,
    config,
    drop,
    busy,
    error,
    onOpenChange,
    onConfirm,
}: {
    pending: PendingMode;
    config: AgentConfig;
    drop: Drop | null;
    busy: boolean;
    error: unknown;
    onOpenChange: (open: boolean) => void;
    onConfirm: () => void;
}) {
    const access = useSupportAccess();
    const reviews = useThumbsDownReviews(!!drop);
    const name = catName(pending.category);
    const noun = REPLY_NOUNS[pending.category] ?? categoryLabel(pending.category).toLowerCase();
    const again = drop ? " again" : "";
    let reviewed: { done: number; total: number; fix: boolean } | null = null;
    if (drop && reviews.data) {
        const dropAt = new Date(drop.row.created_at).getTime();
        const items = reviews.items.filter((item) => {
            const at = new Date(item.created_at).getTime();
            return item.category === pending.category && at <= dropAt && at >= dropAt - 86_400_000;
        });
        reviewed = {
            done: items.filter((item) => item.verdict !== null).length,
            total: items.length,
            fix: items.some((item) => (item.fix_note ?? "").startsWith("Macro edit")),
        };
    }
    const reviewedAt = drop
        ? (reviews.items
              .map((item) => item.reviewed_at)
              .filter((at): at is string => !!at)
              .sort()
              .at(-1) ?? null)
        : null;
    return (
        <InsetDialog
            open
            onOpenChange={onOpenChange}
            width={520}
            scrim="none"
            align="end"
            offset={20}
            top={96}
            title={`Turn send ${drop ? "back on" : "on"} for ${name}?`}
            description={`Frost's ${noun} replies will reach players without a staff check${again}. Guardrails, handoffs and caps still apply.`}
            footerLeft={
                <>
                    <History className="size-3" />
                    Logged in History as {access.username ?? "you"}
                </>
            }
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={onConfirm} disabled={busy}>
                        {busy ? <Spinner /> : <Send />}
                        Turn send {drop ? "back on" : "on"}
                    </Button>
                </>
            }
        >
            <div className="flex flex-col">
                {drop && (
                    <GateRow icon={<ArrowDown className="text-destructive" />} title="Why it dropped" value={whenText(drop.row.created_at)}>
                        {dropReason(drop.row, false) ?? "A quality limit tripped over the last 24 hours."}
                    </GateRow>
                )}
                {drop && reviewed && reviewed.total > 0 && (
                    <GateRow
                        icon={<Info className="text-primary" />}
                        title="Reviewed since"
                        value={reviewedAt ? (isToday(reviewedAt) ? "Today" : shortDate(reviewedAt)) : undefined}
                    >
                        {reviewed.done} of {reviewed.total} thumbs-down tickets{reviewed.fix ? ", with a macro fix recorded" : ""}
                    </GateRow>
                )}
                <GateRow icon={<Info className="text-primary" />} title="Players see">
                    The send welcome naming their persona{config.persona_test ? `, and ${name} stays in the persona test` : ""}
                </GateRow>
                <GateRow icon={<Info className="text-primary" />} title="If it drops again">
                    Frost goes back to draft on its own, and admins get a feed post and a Web Push
                </GateRow>
            </div>
            {!config.enabled && (
                <p className="text-[13px] text-amber-700 dark:text-amber-400">
                    The kill switch is on, so Frost does nothing right now. Send applies once Frost is back on.
                </p>
            )}
            <ErrorNote error={error} />
        </InsetDialog>
    );
}

function Coverage({
    human,
    covered,
    total,
    failed,
}: {
    human: boolean;
    covered: number | undefined;
    total: number | undefined;
    failed: boolean;
}) {
    if (failed) return <span className="text-xs text-muted-foreground">Unavailable</span>;
    if (human || covered === undefined || total === undefined || total === 0) {
        return <span className="text-xs text-muted-foreground">Not needed</span>;
    }
    const full = covered === total;
    return (
        <span className="flex items-center gap-1.5">
            {full ? (
                <CircleCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
                <CircleAlert className="size-3.5 text-amber-700 dark:text-amber-400" />
            )}
            <span className="tabular-nums">
                {covered} of {total}
            </span>
            <span className="text-xs text-muted-foreground">fresh</span>
        </span>
    );
}

export function DropAlertText({ drop }: { drop: Drop }) {
    const noun = REPLY_NOUNS[drop.category] ?? categoryLabel(drop.category).toLowerCase();
    const reason = dropReason(drop.row, true);
    return (
        <>
            {reason ? `${reason} ` : ""}Admins got a panel feed post and a Web Push. Frost's {noun} replies wait as drafts until an admin turns send
            back on.
        </>
    );
}

export function dropTitle(drop: Drop): string {
    const at = isToday(drop.row.created_at) ? `at ${hhmm(drop.row.created_at)}` : `on ${shortDate(drop.row.created_at)}`;
    return `${catName(drop.category)} dropped from ${MODE_LABELS[drop.from].toLowerCase()} to ${MODE_LABELS[drop.to].toLowerCase()} ${at}`;
}
