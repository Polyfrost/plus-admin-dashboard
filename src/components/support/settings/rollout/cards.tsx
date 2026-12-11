import { useState, type ReactNode } from "react";
import { Bell, Check, CircleAlert, Lock, Plus, Rocket, ShieldAlert, Timer, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MODE_LABELS } from "@/lib/support/copy";
import { SupportError } from "@/lib/support/api";
import type { SettingsHistoryRow } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErrorNote, NotBuilt, Spinner } from "@/components/support/shared";
import { useHistory, type AgentConfig } from "@/components/support/settings/agent/data";
import { catName, findDrops } from "@/components/support/settings/agent/CategoryModes";
import { Alert, Card, Head, MTable, Meter, Pill, isToday, shortDate } from "@/components/support/settings/agent/ui";
import { usePickArm, type Arm, type PersonaResults, type PreLaunchEval, type Regression, type Rollout } from "@/components/support/settings/rollout/data";
import {
    PROMOTE_DAYS,
    StartCanaryDialog,
    canaryDay,
    canaryError,
    readEnding,
    useCanary,
    useCanaryAction,
    type Ending,
    type Numbers,
    type RunningCanary,
} from "@/components/support/settings/rollout/canary";

const LIMIT_NAMES: Record<string, string> = {
    thumbs_down: "thumbs-down",
    flags: "flagged-reply",
    reopens: "reopen",
};

function pct(value: number | null | undefined, digits?: number): string {
    if (value === null || value === undefined) return "–";
    const scaled = value * 100;
    const places = digits ?? (scaled < 10 ? 1 : 0);
    return `${scaled.toFixed(places)}%`;
}

function money(value: number): string {
    return `$${value.toFixed(2)}`;
}

function dayText(iso: string | null): string {
    if (!iso) return "";
    return isToday(iso) ? "today" : `on ${shortDate(iso)}`;
}

function capital(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

export function armName(arm: Arm): string {
    const names = arm.personas;
    if (names.length < 2) return names[0] ?? "";
    const first = names[0].split(" ")[0];
    if (names.every((name) => name.startsWith(`${first} `))) return `${first} ${names.map((name) => name.slice(first.length + 1)).join(", ")}`;
    return names.join(", ");
}

function Step({
    state,
    number,
    title,
    badge,
    when,
    children,
}: {
    state: "done" | "now" | "todo";
    number: number;
    title: ReactNode;
    badge?: ReactNode;
    when?: ReactNode;
    children?: ReactNode;
}) {
    return (
        <div className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 gap-y-1">
            <span
                className={cn(
                    "grid size-7 place-items-center rounded-full text-[13px] font-semibold",
                    state === "done" && "bg-emerald-500/18 text-emerald-600 dark:text-emerald-400",
                    state === "now" && "bg-primary text-primary-foreground",
                    state === "todo" && "bg-muted text-muted-foreground",
                )}
            >
                {state === "done" ? <Check className="size-3.5" /> : number}
            </span>
            <span className="flex min-w-0 items-center gap-2 text-sm leading-7 font-medium">
                {title}
                {badge}
                {when && <span className="ml-auto shrink-0 text-xs font-normal text-muted-foreground">{when}</span>}
            </span>
            {children && <div className="col-start-2 text-[13px] leading-[18px] text-muted-foreground">{children}</div>}
        </div>
    );
}

function evalText(data: PreLaunchEval): string {
    const parts: string[] = [];
    if (data.graded !== null) {
        const harm = data.harmful === null ? "" : data.harmful === 0 ? ", none harmful" : `, ${data.harmful} harmful`;
        parts.push(`${data.graded} replies graded${data.correct !== null ? `: ${pct(data.correct, 0)} correct` : ""}${harm}.`);
    }
    if (data.dev_needed !== null && data.dev_covered !== null) {
        parts.push(`An issue draft or handoff on ${data.dev_covered} of ${data.dev_needed} tickets that needed a dev.`);
    }
    if (data.cost_per_ticket_usd !== null) parts.push(`Cost per ticket ${money(data.cost_per_ticket_usd)}.`);
    parts.push("It didn't block launch. Replies graded good became Frost's rated examples.");
    return parts.join(" ");
}

function dropText(config: AgentConfig, history: SettingsHistoryRow[]): string {
    return findDrops(config, history)
        .map((drop) => {
            const data = (drop.row.data ?? {}) as { metric?: string };
            const limit = data.metric && LIMIT_NAMES[data.metric] ? `the ${LIMIT_NAMES[data.metric]} limit` : "a quality limit";
            return ` ${catName(drop.category)} dropped back to ${MODE_LABELS[drop.to].toLowerCase()} ${dayText(drop.row.created_at)} on ${limit}.`;
        })
        .join("");
}

function personaDay(persona: PersonaResults | null, startedFromHistory: string | null): { day: number | null; days: number } {
    const days = persona?.days ?? 14;
    if (persona?.day) return { day: persona.day, days };
    const started = persona?.started_at ?? startedFromHistory;
    if (!started) return { day: null, days };
    return { day: Math.min(days, Math.floor((Date.now() - new Date(started).getTime()) / 86_400_000) + 1), days };
}

export function LaunchCard({
    config,
    rollout,
    history,
    personaStarted,
    admin,
}: {
    config: AgentConfig;
    rollout: Rollout | undefined;
    history: SettingsHistoryRow[];
    personaStarted: string | null;
    admin: boolean;
}) {
    const pre = rollout?.pre_launch_eval ?? null;
    const persona = rollout?.persona_test ?? null;
    const regression = rollout?.regression ?? null;
    const launched = rollout?.launched_at ?? null;
    const { day, days } = personaDay(persona, personaStarted);
    const arms = persona?.arms ?? [];
    const versus =
        arms.length >= 2
            ? `Arm ${arms[0].arm} (${armName(arms[0])}) against Arm ${arms[1].arm} (${armName(arms[1])}) in every category.`
            : "Arm F (Frost) against Arm S (Support A, B, C) in every category.";

    return (
        <Card>
            <Head icon={<Rocket />} title="Launch" right={<span className="text-xs text-muted-foreground">No go/no-go steps</span>} />
            <div className="mt-3.5 flex flex-col gap-3">
                <Step
                    state={pre?.ran_at ? "done" : "todo"}
                    number={1}
                    title="Replay eval before launch"
                    badge={<Pill tone="gray">For information</Pill>}
                    when={pre?.ran_at ? shortDate(pre.ran_at) : "Not run"}
                >
                    {pre ? evalText(pre) : "Runs once on the scanned tickets. Launch doesn't wait on it."}
                </Step>
                <Step
                    state={launched ? "done" : "todo"}
                    number={2}
                    title="Launch: all categories in send"
                    badge={
                        config.enabled ? (
                            <Pill tone="green" dot>
                                Live
                            </Pill>
                        ) : (
                            <Pill tone="gray">Off</Pill>
                        )
                    }
                    when={launched ? shortDate(launched) : "Not yet"}
                >
                    <span>Every category {launched ? "went" : "goes"} to send at once.{dropText(config, history)}</span>
                    <span className="mt-1.5 flex items-center gap-1.5">
                        <Lock className="size-3 shrink-0" />
                        <span>Purchases and other human-only work never go to Frost.</span>
                    </span>
                </Step>
                <Step
                    state={persona?.picked ? "done" : config.persona_test ? "now" : "todo"}
                    number={3}
                    title="Persona test"
                    badge={
                        persona?.picked ? (
                            <Pill tone="gray">Arm {persona.picked} picked</Pill>
                        ) : config.persona_test ? (
                            day !== null && (
                                <Pill tone="blue">
                                    Day {day} of {days}
                                </Pill>
                            )
                        ) : (
                            <Pill tone="gray">Off</Pill>
                        )
                    }
                    when={persona?.ends_at && !persona.picked ? `Ends ${shortDate(persona.ends_at)}` : undefined}
                >
                    {versus}
                </Step>
                <Step
                    state={!regression || !regression.enabled ? "todo" : "now"}
                    number={4}
                    title="Regression suite"
                    badge={
                        !regression ? undefined : !regression.enabled ? (
                            <Pill tone="gray">Off</Pill>
                        ) : (
                            <Pill tone="green" dot>
                                On
                            </Pill>
                        )
                    }
                    when={
                        regression?.last_run_at
                            ? `Last run ${dayText(regression.last_run_at).replace(/^on /, "")}`
                            : regression
                              ? undefined
                              : "Not run yet"
                    }
                >
                    Runs the replay eval on every prompt, model, tool or guardrail change. A change that scores lower doesn't go live.
                </Step>
                <CanaryStep admin={admin} regression={regression} />
            </div>
        </Card>
    );
}

const LIMIT_ROWS: { key: keyof Numbers; label: string; limit: string; count?: boolean }[] = [
    { key: "reopens", label: "Reopened within 7 d", limit: "No higher than live" },
    { key: "thumbs_down", label: "Thumbs down", limit: "Under 10%" },
    { key: "flags", label: "Flagged", limit: "Under 2%" },
    { key: "harmful", label: "Harmful", limit: "None", count: true },
];

const JUDGE_AFTER = 30;

function crossedText(running: RunningCanary): string {
    if (!running.crossed && !running.judged) return `not judged yet (${running.canary.resolved} of ${JUDGE_AFTER} resolved)`;
    if (!running.crossed) return "within limits";
    const row = LIMIT_ROWS.find((item) => item.key === running.crossed);
    return row ? `over the ${row.label.toLowerCase()} limit` : "over a limit";
}

function rollbackText(ending: Ending, live: string): string {
    const day = ending.day ?? canaryDay(ending.started_at, ending.ended_at);
    const resolved = ending.canary?.resolved;
    const when = [day !== null ? `on day ${day}` : null, resolved !== null && resolved !== undefined ? `after ${resolved} resolved tickets` : null]
        .filter(Boolean)
        .join(", ");
    const tail = when ? ` ${when}` : "";
    const stays = ` ${live} stays live for everyone.`;
    switch (ending.limit) {
        case "thumbs_down":
            return `Thumbs-down reached ${pct(ending.canary?.thumbs_down, 1)}${tail}.${stays}`;
        case "flags":
            return `Flagged replies reached ${pct(ending.canary?.flags, 1)}${tail}.${stays}`;
        case "reopens":
            return `The 7-day reopen rate reached ${pct(ending.canary?.reopens, 1)}, above live's ${pct(ending.live?.reopens, 1)}${tail}.${stays}`;
        case "harmful":
            return `A canary ticket got a harmful flag or verdict${tail}.${stays}`;
        default:
            return `It crossed a limit${tail}.${stays}`;
    }
}

function LimitTable({ ending }: { ending: Ending }) {
    const value = (numbers: Numbers | null, row: (typeof LIMIT_ROWS)[number]) => {
        const raw = numbers?.[row.key] ?? null;
        if (row.count) return raw === null ? "–" : String(raw);
        return pct(raw, 1);
    };
    return (
        <div className="overflow-hidden rounded-lg border">
            <MTable heads={[{ label: "" }, { label: "Canary", right: true }, { label: "Live", right: true }, { label: "Limit" }]}>
                {LIMIT_ROWS.map((row) => {
                    const hit = ending.limit === row.key;
                    return (
                        <tr key={row.key} data-sel={hit || undefined}>
                            <td className="text-sm">{row.label}</td>
                            <td className={cn("text-right text-sm tabular-nums", hit && "font-semibold text-destructive")}>
                                <span className="inline-flex items-center justify-end gap-1">
                                    {hit && <CircleAlert className="size-3" />}
                                    {value(ending.canary, row)}
                                </span>
                            </td>
                            <td className="text-right text-sm tabular-nums">{value(ending.live, row)}</td>
                            <td className={cn("text-sm", hit ? "text-destructive" : "text-muted-foreground")}>{row.limit}</td>
                        </tr>
                    );
                })}
            </MTable>
        </div>
    );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
    return (
        <dl className="mt-2 grid grid-cols-[70px_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px] leading-[19px]">
            {rows.map(([label, value]) => (
                <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="min-w-0 text-foreground">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

function within(numbers: Numbers | null): string {
    const resolved = numbers?.resolved;
    return resolved === null || resolved === undefined ? "within limits" : `${resolved} · within limits`;
}

function CanaryStep({ admin, regression }: { admin: boolean; regression: Regression | null }) {
    const canary = useCanary();
    const action = useCanaryAction();
    const history = useHistory("support_agent.canary");
    const promotions = useHistory("support_agent.live_prompt_version");
    const [starting, setStarting] = useState(false);
    const state = canary.data;
    const running = state?.running ?? null;
    const live = state?.live_prompt_version ?? "The live version";

    const run = (kind: "promote" | "stop") =>
        action.mutate(kind, {
            onError: (error) => toast.error(canaryError(error, kind === "promote" ? "Couldn't promote the canary." : "Couldn't stop the canary.")),
        });

    const startButton = (primary: boolean) =>
        admin && state ? (
            <span className="mt-2.5 flex">
                <Button variant={primary ? "default" : "outline"} size="xs" onClick={() => setStarting(true)}>
                    <Plus />
                    Start canary
                </Button>
            </span>
        ) : null;
    const dialog = <StartCanaryDialog open={starting} onOpenChange={setStarting} state={state} regression={regression} />;

    if (canary.error instanceof SupportError && canary.error.notBuilt) {
        return (
            <Step state="todo" number={5} title="Canary">
                <NotBuilt what="The canary" />
            </Step>
        );
    }

    if (canary.isPending || (!running && history.isPending)) {
        return (
            <Step state="todo" number={5} title="Canary">
                <span role="status" className="flex items-center gap-1.5">
                    <Spinner className="size-3" />
                    Loading the canary…
                </span>
            </Step>
        );
    }

    if (!state) {
        return (
            <Step state="todo" number={5} title="Canary">
                <span className="flex flex-wrap items-center gap-2">
                    <ErrorNote error={canary.error} />
                    <Button variant="outline" size="xs" disabled={canary.isFetching} onClick={() => void canary.refetch()}>
                        {canary.isFetching && <Spinner />}
                        Try again
                    </Button>
                </span>
            </Step>
        );
    }

    if (running) {
        const model = running.model ? ` with ${running.model}` : "";
        const version = `prompt ${running.prompt_version}${model} on ${running.share}% of players`;
        return (
            <Step
                state="now"
                number={5}
                title="Canary"
                badge={
                    <Pill tone="blue">
                        Day {running.day} of {running.max_days}
                    </Pill>
                }
                when={`Started ${shortDate(running.started_at)}`}
            >
                {running.can_promote ? (
                    <span>
                        Canary: {version} · day {running.day} of {running.max_days} · {running.canary.resolved} resolved · {crossedText(running)}
                    </span>
                ) : (
                    <>
                        <span className="block text-foreground">
                            {version} · {crossedText(running)}
                        </span>
                        <span className="mt-2.5 flex flex-col gap-2">
                            <Meter
                                label="Days run"
                                right={`${Math.min(running.day, PROMOTE_DAYS)} of ${PROMOTE_DAYS}`}
                                percent={(Math.min(running.day, PROMOTE_DAYS) / PROMOTE_DAYS) * 100}
                            />
                            <Meter
                                label="Resolved tickets"
                                right={`${Math.min(running.canary.resolved, running.promote_resolved)} of ${running.promote_resolved}`}
                                percent={(Math.min(running.canary.resolved, running.promote_resolved) / running.promote_resolved) * 100}
                            />
                        </span>
                    </>
                )}
                {admin && (
                    <span className="mt-2.5 flex flex-wrap items-center gap-2">
                        <Button size="xs" disabled={!running.can_promote || action.isPending} onClick={() => run("promote")}>
                            {action.isPending && action.variables === "promote" && <Spinner />}
                            Promote
                        </Button>
                        <Button variant="outline" size="xs" disabled={action.isPending} onClick={() => run("stop")}>
                            {action.isPending && action.variables === "stop" && <Spinner />}
                            Stop
                        </Button>
                        {!running.can_promote && <span className="text-xs">Promote opens after day {PROMOTE_DAYS} and {running.promote_resolved} resolved.</span>}
                    </span>
                )}
            </Step>
        );
    }

    const ending = readEnding(history.data?.items ?? [], state?.last_ended ?? null);

    if (!ending) {
        return (
            <Step state="todo" number={5} title="Canary" badge={<Pill tone="gray">Off</Pill>}>
                <span className="block text-foreground">No canary running.</span>
                <span className="mt-2.5 block">Try a new prompt version or model on 10% of players before everyone gets it.</span>
                {startButton(true)}
                {dialog}
            </Step>
        );
    }

    const day = ending.day ?? canaryDay(ending.started_at, ending.ended_at);
    const prompt = ending.prompt ? `prompt ${ending.prompt}` : "the canary";
    const by = ending.actor ?? "An admin";
    const on = `on ${shortDate(ending.ended_at)}${day !== null ? `, day ${day}` : ""}`;

    if (ending.reason === "canary_promote") {
        const change = (promotions.data?.items ?? []).find((row) => row.created_at === ending.ended_at);
        const from = typeof change?.before === "string" ? change.before : null;
        const to = typeof change?.after === "string" ? change.after : ending.prompt;
        return (
            <Step state="done" number={5} title="Canary" badge={<Pill tone="green" icon={<Check />}>Promoted</Pill>}>
                <span className="block text-foreground">
                    {by} promoted {prompt} {on}. It's live for everyone now.
                </span>
                <Facts
                    rows={[
                        ["Resolved", within(ending.canary)],
                        ...(to ? ([["History", from ? `prompt version ${from} to ${to}` : `prompt version ${to}`]] as [string, ReactNode][]) : []),
                    ]}
                />
                {startButton(false)}
                {dialog}
            </Step>
        );
    }

    if (ending.reason === "canary_rollback") {
        return (
            <Step state="todo" number={5} title="Canary" badge={<Pill tone="red" icon={<Undo2 />}>Rolled back</Pill>}>
                <span className="block text-foreground">{rollbackText(ending, live)}</span>
                <span className="mt-2.5 block">
                    <LimitTable ending={ending} />
                </span>
                <span className="mt-2 flex items-center gap-1.5 text-xs">
                    <Bell className="size-3" />
                    Alert sent · History: canary_rollback
                </span>
                {startButton(false)}
                {dialog}
            </Step>
        );
    }

    if (ending.reason === "canary_expired") {
        return (
            <Step state="todo" number={5} title="Canary" badge={<Pill tone="amber" icon={<Timer />}>Stopped after 14 days</Pill>}>
                <span className="block text-foreground">
                    Nobody promoted or stopped {prompt} in 14 days, so it stopped on its own. {live} stays live.
                </span>
                <Facts
                    rows={[
                        ["Resolved", within(ending.canary)],
                        ["Alert", `Sent to admins on ${shortDate(ending.ended_at)}`],
                    ]}
                />
                {startButton(false)}
                {dialog}
            </Step>
        );
    }

    return (
        <Step state="todo" number={5} title="Canary" badge={<Pill tone="gray">Stopped</Pill>}>
            <span className="block text-foreground">
                {by} stopped the canary for {prompt} {on}. {live} stays live for everyone.
            </span>
            <span className="mt-2.5 block">
                {ending.canary?.resolved != null ? `Its ${ending.canary.resolved} resolved tickets stay in the review queue.` : "Its resolved tickets stay in the review queue."}
            </span>
            {startButton(false)}
            {dialog}
        </Step>
    );
}

export function BlockedAlert({ regression }: { regression: Regression | null | undefined }) {
    const blocked = regression?.blocked;
    if (!blocked) return null;
    const live = blocked.live_version;
    return (
        <Alert
            tone="dest"
            icon={<ShieldAlert />}
            title={`Regression suite blocked prompt ${blocked.version}`}
            actions={
                blocked.results_url ? (
                    <Button variant="outline" size="sm" asChild>
                        <a href={blocked.results_url} target="_blank" rel="noreferrer">
                            Results
                        </a>
                    </Button>
                ) : (
                    <Button variant="outline" size="sm" disabled>
                        Results
                    </Button>
                )
            }
        >
            {blocked.version} scored {pct(blocked.score, 1)} on the replay eval
            {live ? `, below ${live}'s ${pct(blocked.live_score, 1)}. ${live} stays live.` : ", below the live version. The live version stays."}
        </Alert>
    );
}

function Unavailable({ error }: { error: unknown }) {
    if (error instanceof SupportError && error.notBuilt) return <NotBuilt what="Eval results" className="mt-3" />;
    return <p className="mt-3 text-[13px] text-muted-foreground">No results yet.</p>;
}

export function EvalByCategory({ data, error }: { data: PreLaunchEval | null; error: unknown }) {
    const rows = data?.by_category ?? [];
    return (
        <Card>
            <Head title="Pre-launch eval by category" />
            <p className="mt-1 text-xs text-muted-foreground">Correct replies. Launch didn't wait on these.</p>
            {rows.length === 0 ? (
                <Unavailable error={error} />
            ) : (
                <div className="mt-2.5 grid grid-cols-[130px_minmax(0,1fr)_44px] items-center gap-x-2.5 gap-y-1 text-[13px] leading-[18px]">
                    {rows.map((row) => (
                        <div key={row.key} className="contents">
                            <span className="truncate">{row.label || catName(row.key)}</span>
                            <div className="h-2 overflow-hidden rounded-[4px] bg-muted">
                                <div className="h-full rounded-[4px] bg-primary" style={{ width: `${Math.min(100, row.correct * 100)}%` }} />
                            </div>
                            <span className="text-right font-medium tabular-nums">{pct(row.correct, 0)}</span>
                        </div>
                    ))}
                </div>
            )}
        </Card>
    );
}

export function EvalByTier({ data, error }: { data: PreLaunchEval | null; error: unknown }) {
    const rows = data?.by_tier ?? [];
    return (
        <Card>
            <Head title="Eval by model tier" />
            {rows.length === 0 ? (
                <Unavailable error={error} />
            ) : (
                <div className="-mx-4 mt-2 -mb-2">
                    <MTable heads={[{ label: "Model" }, { label: "Category" }, { label: "Correct", right: true }]}>
                        {rows.map((row, index) => (
                            <tr key={`${row.model}-${index}`}>
                                <td className="text-sm">{capital(row.model)}</td>
                                <td className="text-sm">{row.label}</td>
                                <td className="text-right text-sm tabular-nums">{pct(row.correct, 0)}</td>
                            </tr>
                        ))}
                    </MTable>
                </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">Haiku reads logs for Sonnet and isn't graded on replies.</p>
        </Card>
    );
}

const ARM_ROWS: { label: string; value: (arm: Arm) => string }[] = [
    { label: "Tickets", value: (arm) => (arm.tickets === null ? "–" : arm.tickets.toLocaleString("en-US")) },
    { label: '"Human" requests', value: (arm) => pct(arm.human_requests) },
    { label: "Thumbs down", value: (arm) => pct(arm.thumbs_down) },
    { label: "Reopened within 7 d", value: (arm) => pct(arm.reopened) },
    { label: "Stopped replying before a fix", value: (arm) => pct(arm.stopped_before_fix) },
    { label: "Resolved", value: (arm) => pct(arm.resolved) },
    { label: "Flagged", value: (arm) => pct(arm.flagged) },
];

export function PersonaCard({ persona, error, admin }: { persona: PersonaResults | null; error: unknown; admin: boolean }) {
    const pick = usePickArm();
    const arms = persona?.arms ?? [];
    const windowEnds = persona?.window_ends_at ?? persona?.ends_at ?? null;
    const ended = !!windowEnds && new Date(windowEnds).getTime() <= Date.now();
    const choose = (arm: string) =>
        pick.mutate(arm, {
            onSuccess: () => toast.success(`Arm ${arm} picked. Every contact gets it from now on.`),
            onError: (failure) =>
                toast.error(failure instanceof SupportError && failure.notBuilt ? "Picking an arm isn't built in the backend yet." : "Couldn't pick the arm."),
        });
    return (
        <Card>
            <Head
                title="Persona test"
                right={<span className="text-xs text-muted-foreground">Fewer "human" requests and thumbs-downs wins. Within noise, Arm F.</span>}
            />
            {arms.length === 0 ? (
                <Unavailable error={error} />
            ) : (
                <div className="-mx-4 mt-2 -mb-2">
                    <MTable heads={[{ label: "" }, ...arms.map((arm) => ({ label: `Arm ${arm.arm} · ${armName(arm)}`, right: true }))]}>
                        {ARM_ROWS.map((row) => (
                            <tr key={row.label}>
                                <td className="text-sm">{row.label}</td>
                                {arms.map((arm) => (
                                    <td key={arm.arm} className="text-right text-sm tabular-nums">
                                        {row.value(arm)}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </MTable>
                </div>
            )}
            <div className="mt-3.5 flex items-center gap-2">
                {persona?.picked ? (
                    <span className="text-xs text-muted-foreground">Arm {persona.picked} was picked. The test is over.</span>
                ) : (
                    <>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" size="sm" disabled={!ended || !admin || arms.length === 0 || pick.isPending}>
                                    Pick an arm
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                                {arms.map((arm) => (
                                    <DropdownMenuItem key={arm.arm} onSelect={() => choose(arm.arm)}>
                                        Arm {arm.arm} · {armName(arm)}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuContent>
                        </DropdownMenu>
                        <span className="text-xs text-muted-foreground">
                            {!ended && windowEnds
                                ? `Opens on ${shortDate(windowEnds)} when the two weeks end.`
                                : !admin
                                  ? "Only admins pick the arm."
                                  : "The two weeks are over."}
                        </span>
                    </>
                )}
            </div>
        </Card>
    );
}
