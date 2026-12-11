import { useState, type ReactNode } from "react";
import { Check, Lock, Rocket, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MODE_LABELS } from "@/lib/support/copy";
import { SupportError } from "@/lib/support/api";
import type { SettingsHistoryRow } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErrorNote, NotBuilt, Spinner } from "@/components/support/shared";
import type { AgentConfig } from "@/components/support/settings/agent/data";
import { catName, findDrops } from "@/components/support/settings/agent/CategoryModes";
import { Alert, Card, Head, MTable, Pill, isToday, shortDate } from "@/components/support/settings/agent/ui";
import { usePickArm, type Arm, type PersonaResults, type PreLaunchEval, type Regression, type Rollout } from "@/components/support/settings/rollout/data";
import {
    LIMIT_TEXT,
    StartCanaryDialog,
    canaryError,
    endedText,
    share,
    useCanary,
    useCanaryAction,
    versionName,
    type RunningCanary,
} from "@/components/support/settings/rollout/canary";

const LIMIT_NAMES: Record<string, string> = {
    thumbs_down: "thumbs-down",
    flags: "flagged-reply",
    reopens: "reopen",
};

function pct(value: number | null, digits?: number): string {
    if (value === null) return "–";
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
                <CanaryStep admin={admin} />
            </div>
        </Card>
    );
}

function canaryStatus(running: RunningCanary): string {
    if (running.crossed) return `crossed ${LIMIT_TEXT[running.crossed] ?? "a limit"}`;
    if (!running.judged) return "limits checked from 30 resolved";
    return "within limits";
}

function promoteHint(running: RunningCanary): string | null {
    if (running.can_promote) return null;
    if (running.crossed) return "It crossed a limit, so it can't be promoted.";
    const waiting = new Date(running.promote_from).getTime() > Date.now();
    const short = running.canary.resolved < running.promote_resolved;
    if (waiting && short) return `Promote opens on ${shortDate(running.promote_from)} with ${running.promote_resolved} resolved.`;
    if (waiting) return `Promote opens on ${shortDate(running.promote_from)}.`;
    if (short) return `Promote opens at ${running.promote_resolved} resolved.`;
    return null;
}

function CanaryStep({ admin }: { admin: boolean }) {
    const canary = useCanary();
    const action = useCanaryAction();
    const [starting, setStarting] = useState(false);
    const state = canary.data;
    const running = state?.running ?? null;

    const run = (kind: "promote" | "stop") =>
        action.mutate(kind, {
            onSuccess: (next) =>
                toast.success(
                    kind === "promote"
                        ? `Promoted. Everyone gets ${versionName(next.live_prompt_version, next.live_model)} from their next turn.`
                        : `Canary stopped. Everyone is back on ${versionName(next.live_prompt_version, next.live_model)}.`,
                ),
            onError: (error) => toast.error(canaryError(error, kind === "promote" ? "Couldn't promote the canary." : "Couldn't stop the canary.")),
        });

    if (canary.error instanceof SupportError && canary.error.notBuilt) {
        return (
            <Step state="todo" number={5} title="Canary">
                <NotBuilt what="The canary" />
            </Step>
        );
    }

    if (canary.isPending) {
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
        const hint = promoteHint(running);
        const model = running.model ? ` with ${running.model}` : "";
        return (
            <Step
                state="now"
                number={5}
                title="Canary"
                badge={
                    <Pill tone={running.crossed ? "red" : "blue"}>
                        Day {running.day} of {running.max_days}
                    </Pill>
                }
                when={`Started ${shortDate(running.started_at)}`}
            >
                <span>
                    Canary: prompt {running.prompt_version}
                    {model} on {running.share}% of players · day {running.day} of {running.max_days} · {running.canary.resolved} resolved ·{" "}
                    {canaryStatus(running)}
                </span>
                <span className="mt-1 block text-xs">
                    Thumbs down {share(running.canary.thumbs_down)} vs {share(running.live.thumbs_down)} live · Flagged {share(running.canary.flags)} vs{" "}
                    {share(running.live.flags)} · Reopened {share(running.canary.reopens)} vs {share(running.live.reopens)}
                </span>
                {admin && (
                    <span className="mt-2 flex flex-wrap items-center gap-2">
                        <Button size="xs" disabled={!running.can_promote || action.isPending} onClick={() => run("promote")}>
                            {action.isPending && action.variables === "promote" && <Spinner />}
                            Promote
                        </Button>
                        <Button variant="outline" size="xs" disabled={action.isPending} onClick={() => run("stop")}>
                            {action.isPending && action.variables === "stop" && <Spinner />}
                            Stop
                        </Button>
                        {hint && <span className="text-xs">{hint}</span>}
                    </span>
                )}
            </Step>
        );
    }

    const ended = state?.last_ended ?? null;
    return (
        <Step
            state="todo"
            number={5}
            title="Canary"
            badge={<Pill tone="gray">Off</Pill>}
            when={ended ? `Ended ${shortDate(ended.ended_at)}` : undefined}
        >
            <span>
                {ended
                    ? `${endedText(ended)} ${capital(versionName(state?.live_prompt_version ?? null, state?.live_model ?? null))} is live.`
                    : "A prompt or model change runs on 10% of players first. Promote it once it has run 3 days and has 100 resolved tickets."}
            </span>
            {admin && state && (
                <span className="mt-2 flex">
                    <Button variant="outline" size="xs" onClick={() => setStarting(true)}>
                        Start canary
                    </Button>
                </span>
            )}
            {canary.error && !(canary.error instanceof SupportError && canary.error.notBuilt) && (
                <span className="mt-1 block text-xs text-destructive">Couldn't load the canary.</span>
            )}
            <StartCanaryDialog open={starting} onOpenChange={setStarting} state={state} />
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
