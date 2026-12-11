import { Fragment, useState, type ReactNode } from "react";
import {
    CalendarDays,
    ChevronDown,
    ChevronRight,
    FileText,
    History,
    KeyRound,
    Monitor,
    Plug,
    Plus,
    VenetianMask,
    X,
} from "lucide-react";
import type { Session } from "@/lib/session";
import {
    SIGN_IN_LENGTH_MS,
    TOKEN_PREFIX,
    actionLabel,
    dayKey,
    dayLabel,
    daysAgo,
    nounFor,
    outcomeOf,
    shortTime,
    targetIds,
    isUuidLike,
    type AuditEvent,
    type LogRow,
    type SignInEntry,
    type SignInSession,
    type Via,
} from "@/lib/audit";
import { cn } from "@/lib/utils";
import { useNames } from "@/components/chat/shared";
import { PlayerLink, Table } from "@/components/store/shared";
import { PlayerAvatar, Tag } from "@/components/support/shared";
import { ModeBadge } from "@/components/moderation/impersonations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Names = (uuid: string) => string;

export function useAuditNames(session: Session, rows: LogRow[], extra: (string | undefined)[] = []) {
    const ids: string[] = [];
    for (const row of rows) {
        if (row.kind === "event") {
            for (const [, value] of targetIds(row.event.target)) if (isUuidLike(value)) ids.push(value);
        } else {
            if (row.entry.staff) ids.push(row.entry.staff);
            if (row.entry.target) ids.push(row.entry.target);
        }
    }
    for (const value of extra) if (value && isUuidLike(value)) ids.push(value);
    return useNames(session, ["audit", session.env], ids);
}

function Person({ name, uuid, link }: { name: string; uuid?: string | null; link?: boolean }) {
    return (
        <span className="inline-flex min-w-0 items-center gap-2">
            <PlayerAvatar name={name} uuid={uuid ?? undefined} className="rounded-[4px]" />
            {link && uuid ? (
                <span className="truncate">
                    <PlayerLink player={{ uuid, username: name }} />
                </span>
            ) : (
                <span className="truncate">{name}</span>
            )}
        </span>
    );
}

function Staff({ name }: { name: string }) {
    return (
        <span className="inline-flex min-w-0 items-center gap-2">
            <PlayerAvatar name={name} className="rounded-[4px]" />
            <span className="truncate">{name}</span>
        </span>
    );
}

function TwoLine({ top, bottom, mono }: { top: ReactNode; bottom?: ReactNode; mono?: boolean }) {
    return (
        <div className="flex min-w-0 flex-col gap-px">
            <span className="flex min-w-0 items-center gap-1.5 truncate">{top}</span>
            {bottom && <span className={cn("truncate text-xs text-muted-foreground", mono && "font-mono")}>{bottom}</span>}
        </div>
    );
}

const SOURCE_ICONS: Record<Via, typeof Monitor> = { panel: Monitor, mcp: Plug, api: KeyRound };
const SOURCE_LABELS: Record<Via, string> = { panel: "Panel", mcp: "MCP", api: "API" };

function Source({ via, sub }: { via: Via; sub?: string }) {
    const Icon = SOURCE_ICONS[via] ?? Monitor;
    return (
        <TwoLine
            top={
                <>
                    <Icon className="size-3.5 shrink-0" />
                    {SOURCE_LABELS[via] ?? via}
                </>
            }
            bottom={sub}
        />
    );
}

function eventSourceSub(event: AuditEvent): string | undefined {
    if (event.via === "mcp") {
        const client = [event.client_name, event.client_version].filter(Boolean).join(" ");
        return [client, event.tool].filter(Boolean).join(" · ") || undefined;
    }
    if (event.via === "api") return "API token";
    if (event.impersonation_id) return "Sign-in started here";
    return undefined;
}

export function OutcomeTag({ status }: { status: number }) {
    const outcome = outcomeOf(status);
    if (outcome === "ok") return <Tag tone="green" square>OK</Tag>;
    if (outcome === "denied") return <Tag tone="amber" square>Denied · {status}</Tag>;
    return <Tag tone="red" square>Failed · {status}</Tag>;
}

function Outcome({ top, sub }: { top: ReactNode; sub?: string }) {
    if (!sub) return <>{top}</>;
    return (
        <div className="flex flex-col items-start gap-[3px]">
            {top}
            <span className="truncate text-xs text-muted-foreground">{sub}</span>
        </div>
    );
}

const confirmedText = (event: AuditEvent) => (event.confirmed_by ? `Confirmed: ${event.confirmed_by}` : undefined);

function AccessLogTag() {
    return (
        <Tag tone="gray" square icon={<FileText />}>
            Access log
        </Tag>
    );
}

function Actor({ event }: { event: AuditEvent }) {
    if (event.actor_uuid) return <Staff name={event.actor_username ?? event.actor_uuid.slice(0, 8)} />;
    if (event.api_token_id !== null) {
        return (
            <span className="inline-flex min-w-0 items-center gap-2">
                <KeyRound className="size-3.5 shrink-0" />
                <span className="truncate">{event.api_token_label ?? `Token #${event.api_token_id}`}</span>
            </span>
        );
    }
    return <span className="text-muted-foreground">Unknown</span>;
}

function SignedInAs({ name }: { name: string }) {
    return (
        <span className="flex items-center gap-1 text-xs text-violet-600 dark:text-violet-400">
            <VenetianMask className="size-3" />
            {name === "" ? "Signed in as a player" : `Signed in as ${name}`}
        </span>
    );
}

export function TargetText({ event, names }: { event: AuditEvent; names: Names }) {
    const ids = targetIds(event.target);
    if (!ids.length) return <span className="text-muted-foreground">None</span>;
    const players = ids.filter(([, value]) => isUuidLike(value));
    const others = ids.filter(([, value]) => !isUuidLike(value) && !/^\{.*\}$/.test(value));
    const rest = others.map(([key, value]) => `${nounFor(key, event.route)} ${value}`);
    if (players.length) {
        const [, uuid] = players[0];
        const more = players.length > 1 ? `+${players.length - 1} more` : undefined;
        return <TwoLine top={<Person name={names(uuid)} uuid={uuid} />} bottom={[more, ...rest].filter(Boolean).join(" · ") || undefined} />;
    }
    return <TwoLine top={rest[0]} bottom={rest.slice(1).join(" · ") || undefined} />;
}

function Time({ iso, showDay }: { iso: string; showDay?: boolean }) {
    const day = dayLabel(iso);
    return (
        <div className="flex flex-col gap-px whitespace-nowrap">
            <span className="tabular-nums">{shortTime(iso)}</span>
            {(showDay || day !== "Today") && <span className="text-xs text-muted-foreground">{day}</span>}
        </div>
    );
}

function signInState(entry: SignInEntry, session: SignInSession | undefined) {
    const ended = session?.ended_at ?? entry.ended_at ?? null;
    const expires = session?.expires_at ?? new Date(new Date(entry.at).getTime() + SIGN_IN_LENGTH_MS).toISOString();
    if (ended) return { kind: "ended" as const, at: ended, by: session?.ended_by?.username ?? null, expires };
    if (new Date(expires).getTime() <= Date.now()) return { kind: "expired" as const, at: expires, by: null, expires };
    return { kind: "active" as const, at: expires, by: null, expires };
}

function SignInOutcome({ entry, session }: { entry: SignInEntry; session: SignInSession | undefined }) {
    const state = signInState(entry, session);
    if (state.kind === "active") {
        return (
            <Outcome
                top={
                    <Tag tone="violet" square dot>
                        Active
                    </Tag>
                }
                sub={`Ends ${shortTime(state.at)}`}
            />
        );
    }
    const label = `${state.kind === "ended" ? "Ended" : "Expired"} ${dayLabel(state.at) === "Today" ? shortTime(state.at) : `${dayLabel(state.at)} ${shortTime(state.at)}`}`;
    return (
        <Outcome
            top={
                <Tag tone="gray" square>
                    {label}
                </Tag>
            }
            sub={state.by ? `by ${state.by}` : undefined}
        />
    );
}

const MODE_TEXT = { read_only: "Read only", full: "Allow changes" } as const;

export function AuditTable({
    rows,
    names,
    signInTargets,
    events,
    showDay,
    onFilter,
}: {
    rows: LogRow[];
    names: Names;
    signInTargets: Map<string, string>;
    events: AuditEvent[];
    showDay?: boolean;
    onFilter?: (patch: { actor?: string; route?: string }) => void;
}) {
    const [open, setOpen] = useState<string | null>(null);
    const tracksSignIns = events.some((event) => "impersonation_id" in event);

    return (
        <Table headers={["Action", "Actor", "Source", "Target", "Outcome", "Time"]} empty={false}>
            {rows.map((row) => {
                const expanded = open === row.key;
                const toggle = () => setOpen(expanded ? null : row.key);
                return (
                    <Fragment key={row.key}>
                        <tr className={cn("cursor-pointer", expanded && "bg-primary/[0.09] hover:bg-primary/[0.09]")} onClick={toggle}>
                            {row.kind === "event" ? (
                                <EventCells event={row.event} names={names} signInTargets={signInTargets} showDay={showDay} expanded={expanded} onToggle={toggle} />
                            ) : (
                                <SignInCells row={row} names={names} showDay={showDay} expanded={expanded} onToggle={toggle} />
                            )}
                        </tr>
                        {expanded && (
                            <tr className="bg-primary/[0.04] hover:bg-primary/[0.04]">
                                <td colSpan={6} className="px-4 py-3.5">
                                    {row.kind === "event" ? (
                                        <EventDetails event={row.event} names={names} signInTargets={signInTargets} onFilter={onFilter} />
                                    ) : (
                                        <SignInDetails
                                            row={row}
                                            names={names}
                                            changes={events.filter((event) => row.entry.impersonation_id && event.impersonation_id === row.entry.impersonation_id)}
                                            tracksSignIns={tracksSignIns}
                                        />
                                    )}
                                </td>
                            </tr>
                        )}
                    </Fragment>
                );
            })}
        </Table>
    );
}

function ExpandButton({ expanded, onToggle, label }: { expanded: boolean; onToggle: () => void; label: string }) {
    return (
        <button
            type="button"
            aria-expanded={expanded}
            aria-label={`${expanded ? "Close" : "Open"} ${label}`}
            onClick={(click) => {
                click.stopPropagation();
                onToggle();
            }}
            className="-ml-1 grid size-5 shrink-0 place-items-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
            {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        </button>
    );
}

function EventCells({
    event,
    names,
    signInTargets,
    showDay,
    expanded,
    onToggle,
}: {
    event: AuditEvent;
    names: Names;
    signInTargets: Map<string, string>;
    showDay?: boolean;
    expanded: boolean;
    onToggle: () => void;
}) {
    const label = actionLabel(event);
    const asPlayer = event.impersonation_id ? signInTargets.get(event.impersonation_id) : undefined;
    return (
        <>
            <td className="max-w-md">
                <div className="flex min-w-0 items-start gap-1.5">
                    <ExpandButton expanded={expanded} onToggle={onToggle} label={label} />
                    <TwoLine top={<span className="truncate font-medium">{label}</span>} bottom={`${event.method} ${event.route}`} mono />
                </div>
            </td>
            <td className="max-w-44">
                {event.impersonation_id ? (
                    <div className="flex min-w-0 flex-col gap-px">
                        <Actor event={event} />
                        <SignedInAs name={asPlayer ? names(asPlayer) : ""} />
                    </div>
                ) : (
                    <Actor event={event} />
                )}
            </td>
            <td className="max-w-72">
                <Source via={event.via} sub={eventSourceSub(event)} />
            </td>
            <td className="max-w-40">
                <TargetText event={event} names={names} />
            </td>
            <td>
                <Outcome top={<OutcomeTag status={event.status} />} sub={confirmedText(event)} />
            </td>
            <td className="text-muted-foreground">
                <Time iso={event.created_at} showDay={showDay} />
            </td>
        </>
    );
}

function SignInCells({
    row,
    names,
    showDay,
    expanded,
    onToggle,
}: {
    row: Extract<LogRow, { kind: "signin" }>;
    names: Names;
    showDay?: boolean;
    expanded: boolean;
    onToggle: () => void;
}) {
    const { entry, session } = row;
    const mode = session?.mode ?? entry.mode ?? "read_only";
    const via = session?.via ?? "panel";
    return (
        <>
            <td className="max-w-md">
                <div className="flex min-w-0 items-start gap-1.5">
                    <ExpandButton expanded={expanded} onToggle={onToggle} label="Signed in as a player" />
                    <TwoLine
                        top={
                            <>
                                <AccessLogTag />
                                <span className="truncate font-medium">Signed in as a player</span>
                            </>
                        }
                        bottom={[MODE_TEXT[mode], entry.reason].filter(Boolean).join(" · ")}
                    />
                </div>
            </td>
            <td className="max-w-44">
                {entry.staff ? (
                    <Staff name={names(entry.staff)} />
                ) : entry.api_token ? (
                    <span className="inline-flex items-center gap-2">
                        <KeyRound className="size-3.5" />
                        {entry.api_token}
                    </span>
                ) : (
                    <span className="text-muted-foreground">Unknown</span>
                )}
            </td>
            <td>
                <Source via={via} sub={via === "mcp" ? "MCP" : undefined} />
            </td>
            <td className="max-w-40">{entry.target ? <Person name={names(entry.target)} uuid={entry.target} /> : <span className="text-muted-foreground">None</span>}</td>
            <td>
                <SignInOutcome entry={entry} session={session} />
            </td>
            <td className="text-muted-foreground">
                <Time iso={entry.at} showDay={showDay} />
            </td>
        </>
    );
}

function Facts({ items }: { items: [string, ReactNode][] }) {
    return (
        <dl className="grid grid-cols-[128px_minmax(0,1fr)] items-start gap-x-4 gap-y-2 text-sm leading-[18px]">
            {items.map(([label, value]) => (
                <Fragment key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="min-w-0 break-words">{value}</dd>
                </Fragment>
            ))}
        </dl>
    );
}

function sourceText(event: AuditEvent) {
    if (event.via === "mcp") return ["MCP", [event.client_name, event.client_version].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
    if (event.via === "api") return "API token";
    return "Panel";
}

function confirmedDetail(event: AuditEvent): string | undefined {
    if (!event.confirmed_by) return undefined;
    const client = event.client_name ?? "the client";
    if (event.confirmed_by === "elicitation") {
        const who = event.actor_username ?? "They";
        return `In ${client}, by elicitation. ${who} answered yes.`;
    }
    return `With a single-use confirm code from ${client}.`;
}

function EventDetails({
    event,
    names,
    signInTargets,
    onFilter,
}: {
    event: AuditEvent;
    names: Names;
    signInTargets: Map<string, string>;
    onFilter?: (patch: { actor?: string; route?: string }) => void;
}) {
    const actorKey = event.actor_uuid ?? (event.api_token_id !== null ? `${TOKEN_PREFIX}${event.api_token_id}` : undefined);
    const asPlayer = event.impersonation_id ? signInTargets.get(event.impersonation_id) : undefined;
    const items: [string, ReactNode][] = [
        ["Actor", <Actor event={event} />],
        ...(event.impersonation_id ? [["Signed in as", asPlayer ? <Person name={names(asPlayer)} uuid={asPlayer} link /> : "A player"] as [string, ReactNode]] : []),
        ["Source", sourceText(event)],
        ...(event.tool ? [["Tool", <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{event.tool}</code>] as [string, ReactNode]] : []),
        ["Route", <span className="font-mono text-xs [overflow-wrap:anywhere]">{`${event.method} ${event.route}`}</span>],
        ["Target", <TargetText event={event} names={names} />],
        ...(confirmedDetail(event) ? [["Confirmed", confirmedDetail(event)] as [string, ReactNode]] : []),
        [
            "Outcome",
            <span className="inline-flex items-center gap-2">
                <OutcomeTag status={event.status} />
                <span className="text-xs text-muted-foreground">{event.status}</span>
            </span>,
        ],
        ["When", `${dayLabel(event.created_at)} ${shortTime(event.created_at)}`],
    ];
    return (
        <div className="flex flex-col gap-3" onClick={(click) => click.stopPropagation()}>
            <Facts items={items} />
            {onFilter && (
                <div className="flex flex-wrap gap-2">
                    {actorKey && (
                        <Button variant="outline" size="xs" onClick={() => onFilter({ actor: actorKey })}>
                            Only this {event.actor_uuid ? "actor" : "token"}
                        </Button>
                    )}
                    <Button variant="outline" size="xs" onClick={() => onFilter({ route: event.route })}>
                        Only this route
                    </Button>
                </div>
            )}
            <details className="text-sm">
                <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Input</summary>
                <p className="mt-1.5 text-xs text-muted-foreground">
                    Query and body as sent. Secrets, files and message text show as <code className="font-mono">omitted</code>.
                </p>
                <pre className="mt-1.5 overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs text-muted-foreground">
                    {JSON.stringify(event.input, null, 2)}
                </pre>
            </details>
        </div>
    );
}

function SignInDetails({
    row,
    names,
    changes,
    tracksSignIns,
}: {
    row: Extract<LogRow, { kind: "signin" }>;
    names: Names;
    changes: AuditEvent[];
    tracksSignIns: boolean;
}) {
    const { entry, session } = row;
    const mode = session?.mode ?? entry.mode ?? "read_only";
    const state = signInState(entry, session);
    const fullReason = session?.full_reason ?? entry.full_reason;
    const items: [string, ReactNode][] = [
        ["Staff", entry.staff ? <Staff name={names(entry.staff)} /> : (entry.api_token ?? "Unknown")],
        ["Player", entry.target ? <Person name={names(entry.target)} uuid={entry.target} link /> : "None"],
        ["Mode", <ModeBadge mode={mode} />],
        ["Reason", entry.reason ?? "None given"],
        ...(fullReason ? [["Reason for changes", fullReason] as [string, ReactNode]] : []),
        ["Started", `${dayLabel(entry.at)} ${shortTime(entry.at)} from ${session?.via === "mcp" ? "an MCP client" : "the panel"}`],
        ["Token expiry", shortTime(state.expires)],
        [
            "Ended",
            state.kind === "active"
                ? "Still active"
                : state.kind === "expired"
                  ? `${shortTime(state.at)}, when the token expired`
                  : state.by
                    ? `${shortTime(state.at)}, by ${state.by} with End now`
                    : shortTime(state.at),
        ],
    ];
    return (
        <div className="flex flex-col gap-3" onClick={(click) => click.stopPropagation()}>
            <Facts items={items} />
            {(changes.length > 0 || (tracksSignIns && mode === "full")) && (
                <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-muted-foreground">Changes made while signed in</span>
                    {changes.length ? (
                        <div className="flex flex-col divide-y rounded-lg border">
                            {changes.map((event) => (
                                <div key={event.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                                    <History className="size-3.5 shrink-0" />
                                    <span className="grow truncate">{actionLabel(event)}</span>
                                    <span className="truncate font-mono text-xs text-muted-foreground">
                                        {event.method} {event.route}
                                    </span>
                                    <span className="text-xs text-muted-foreground tabular-nums">{shortTime(event.created_at)}</span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <span className="text-xs text-muted-foreground">No changes logged.</span>
                    )}
                </div>
            )}
        </div>
    );
}

export function TextFilterChip({
    label,
    value,
    shown,
    placeholder,
    onChange,
}: {
    label: string;
    value: string | undefined;
    shown?: string;
    placeholder: string;
    onChange: (next: string | undefined) => void;
}) {
    const [open, setOpen] = useState(false);
    const [text, setText] = useState(value ?? "");
    const editor = (
        <PopoverContent align="start" className="w-64 p-2">
            <form
                className="flex gap-1.5"
                onSubmit={(submit) => {
                    submit.preventDefault();
                    onChange(text.trim() || undefined);
                    setOpen(false);
                }}
            >
                <Input value={text} onChange={(change) => setText(change.target.value)} placeholder={placeholder} aria-label={label} autoFocus />
                <Button type="submit" size="sm">
                    Apply
                </Button>
            </form>
        </PopoverContent>
    );
    const openWith = (next: boolean) => {
        if (next) setText(value ?? "");
        setOpen(next);
    };

    if (value) {
        return (
            <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-input/30 pr-2.5 text-[13px] font-medium whitespace-nowrap">
                <button
                    type="button"
                    onClick={() => onChange(undefined)}
                    className="flex h-full items-center pl-2.5 text-muted-foreground hover:text-foreground"
                    aria-label={`Clear ${label}`}
                >
                    <X className="size-3.5" />
                </button>
                <Popover open={open} onOpenChange={openWith}>
                    <PopoverTrigger className="flex h-full max-w-56 items-center gap-1.5 outline-none">
                        {label}
                        <span className="truncate border-l pl-1.5 font-normal">{shown ?? value}</span>
                    </PopoverTrigger>
                    {editor}
                </Popover>
            </span>
        );
    }
    return (
        <Popover open={open} onOpenChange={openWith}>
            <PopoverTrigger className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-input px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground">
                <Plus className="size-3.5" />
                {label}
            </PopoverTrigger>
            {editor}
        </Popover>
    );
}

const PRESETS = [
    { label: "Today", days: 0 },
    { label: "Last 7 days", days: 6 },
    { label: "Last 30 days", days: 29 },
] as const;

const shortDay = (day: string) => {
    const [year, month, date] = day.split("-").map(Number);
    return new Date(year, month - 1, date).toLocaleDateString([], { month: "short", day: "numeric" });
};

export function rangeLabel(from: string | undefined, to: string | undefined): string {
    if (!from && !to) return "All time";
    if (from && !to) {
        const preset = PRESETS.find((option) => daysAgo(option.days) === from);
        if (preset) return preset.label;
        return `From ${shortDay(from)}`;
    }
    if (!from && to) return `Until ${shortDay(to)}`;
    return `${shortDay(from!)} to ${shortDay(to!)}`;
}

export function DateRangeFilter({
    from,
    to,
    onChange,
}: {
    from: string | undefined;
    to: string | undefined;
    onChange: (range: { from?: string; to?: string }) => void;
}) {
    const [open, setOpen] = useState(false);
    const today = dayKey(new Date());
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button variant="outline" size="sm">
                    <CalendarDays />
                    {rangeLabel(from, to)}
                    <ChevronDown className="text-muted-foreground" />
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="flex w-64 flex-col gap-2 p-2">
                <div className="flex flex-col">
                    {[...PRESETS, { label: "All time", days: -1 }].map((preset) => (
                        <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                                onChange(preset.days < 0 ? {} : { from: daysAgo(preset.days) });
                                setOpen(false);
                            }}
                            className={cn(
                                "rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted",
                                rangeLabel(from, to) === preset.label && "font-medium text-primary",
                            )}
                        >
                            {preset.label}
                        </button>
                    ))}
                </div>
                <div className="grid grid-cols-2 gap-2 border-t pt-2 text-xs text-muted-foreground">
                    <label className="flex flex-col gap-1">
                        From
                        <Input type="date" value={from ?? ""} max={to ?? today} onChange={(change) => onChange({ from: change.target.value || undefined, to })} />
                    </label>
                    <label className="flex flex-col gap-1">
                        To
                        <Input type="date" value={to ?? ""} min={from} max={today} onChange={(change) => onChange({ from, to: change.target.value || undefined })} />
                    </label>
                </div>
            </PopoverContent>
        </Popover>
    );
}

export function rangeSuffix(from: string | undefined, to: string | undefined): string {
    const label = rangeLabel(from, to);
    if (label === "All time") return "";
    if (label === "Today") return " today";
    if (label.startsWith("Last")) return ` in the ${label.toLowerCase()}`;
    if (label.startsWith("From") || label.startsWith("Until")) return ` ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
    return ` between ${label.replace(" to ", " and ")}`;
}
