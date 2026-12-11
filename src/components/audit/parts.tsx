import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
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
import { useSession, type Session } from "@/lib/session";
import {
    PLAYER_KIND,
    SIGN_IN_LENGTH_MS,
    TOKEN_PREFIX,
    actionLabel,
    auditPath,
    dayKey,
    dayLabel,
    daysAgo,
    rowKey,
    shortTime,
    targetText,
    useAuditRows,
    isUuidLike,
    type AccessEvent,
    type AuditEvent,
    type AuditPerson,
    type AuditRow,
    type AuditTarget,
    type Outcome as OutcomeValue,
    type Via,
} from "@/lib/audit";
import { cn } from "@/lib/utils";
import { useNames } from "@/components/chat/shared";
import { PlayerLink } from "@/components/store/shared";
import { PlayerAvatar, Tag } from "@/components/support/shared";
import { ModeBadge } from "@/components/moderation/impersonations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Table as UiTable, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Names = (uuid: string) => string;
type Who = Pick<AuditEvent, "actor_uuid" | "actor_username" | "api_token_id" | "api_token_label">;
type AuditItem = Extract<AuditRow, { kind: "audit" }>;
type AccessItem = Extract<AuditRow, { kind: "access" }>;

export function useAuditNames(session: Session, rows: AuditRow[], extra: (string | undefined)[] = []) {
    const ids: string[] = [];
    for (const row of rows) {
        for (const target of row.targets) if (target.kind === PLAYER_KIND && !target.label && isUuidLike(target.id)) ids.push(target.id);
        if (row.actor_uuid && !row.actor_username) ids.push(row.actor_uuid);
        if (row.kind === "audit" && row.impersonating && !row.impersonating.username) ids.push(row.impersonating.uuid);
    }
    for (const value of extra) if (value && isUuidLike(value)) ids.push(value);
    return useNames(session, ["audit", session.env], ids);
}

const personName = (person: AuditPerson, names: Names) => person.username ?? names(person.uuid);
const playerName = (target: AuditTarget, names: Names) => target.label ?? names(target.id);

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

export function OutcomeTag({ outcome, status }: { outcome: OutcomeValue; status?: number }) {
    if (outcome === "ok") return <Tag tone="green" square>OK</Tag>;
    const code = status ? ` · ${status}` : "";
    if (outcome === "denied") return <Tag tone="amber" square>Denied{code}</Tag>;
    return <Tag tone="red" square>Failed{code}</Tag>;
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

function Actor({ who, names }: { who: Who; names: Names }) {
    if (who.actor_uuid) return <Staff name={who.actor_username ?? names(who.actor_uuid)} />;
    if (who.api_token_id !== null) {
        return (
            <span className="inline-flex min-w-0 items-center gap-2">
                <KeyRound className="size-3.5 shrink-0" />
                <span className="truncate">{who.api_token_label ?? `Token #${who.api_token_id}`}</span>
            </span>
        );
    }
    return <span className="text-muted-foreground">Unknown</span>;
}

function SignedInAs({ name }: { name: string | undefined }) {
    return (
        <span className="flex items-center gap-1 text-xs text-violet-600 dark:text-violet-400">
            <VenetianMask className="size-3" />
            {name ? `Signed in as ${name}` : "Signed in as a player"}
        </span>
    );
}

export function Targets({ targets, names, self, route }: { targets: AuditTarget[]; names: Names; self?: string; route?: string }) {
    const isSelf = (target: AuditTarget) => !!self && `${target.kind}:${target.id}`.toLowerCase() === self.toLowerCase();
    const shown = targets.filter((target) => !isSelf(target));
    if (!shown.length) {
        const own = targets.find(isSelf);
        if (own) return <span className="truncate text-muted-foreground">{own.kind === PLAYER_KIND ? playerName(own, names) : targetText(own, route)}</span>;
        return <span className="text-muted-foreground">None</span>;
    }
    const players = shown.filter((target) => target.kind === PLAYER_KIND);
    const rest = shown.filter((target) => target.kind !== PLAYER_KIND).map((target) => targetText(target, route));
    if (players.length) {
        const first = players[0];
        const more = players.length > 1 ? `+${players.length - 1} more` : undefined;
        return (
            <TwoLine top={<Person name={playerName(first, names)} uuid={first.id} />} bottom={[more, ...rest].filter(Boolean).join(" · ") || undefined} />
        );
    }
    return <TwoLine top={<span className="truncate">{rest[0]}</span>} bottom={rest.slice(1).join(" · ") || undefined} />;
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

function signInState(row: AccessEvent) {
    const expires = row.expires_at ?? new Date(new Date(row.created_at).getTime() + SIGN_IN_LENGTH_MS).toISOString();
    if (row.ended_at) return { kind: "ended" as const, at: row.ended_at, by: row.ended_by?.username ?? null, expires };
    if (!row.active || new Date(expires).getTime() <= Date.now()) return { kind: "expired" as const, at: expires, by: null, expires };
    return { kind: "active" as const, at: expires, by: null, expires };
}

function AccessOutcome({ row }: { row: AccessEvent }) {
    if (row.scope !== "impersonation") return <OutcomeTag outcome={row.outcome} />;
    const state = signInState(row);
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

type Column = "action" | "actor" | "source" | "target" | "outcome" | "time";

const COLUMNS: Record<Column, { label: string; width?: string }> = {
    action: { label: "Action" },
    actor: { label: "Actor", width: "14%" },
    source: { label: "Source", width: "20%" },
    target: { label: "Target", width: "14%" },
    outcome: { label: "Outcome", width: "136px" },
    time: { label: "Time", width: "92px" },
};

function visibleColumns(width: number | null): Column[] {
    if (width === null || width >= 860) return ["action", "actor", "source", "target", "outcome", "time"];
    if (width >= 600) return ["action", "actor", "target", "outcome", "time"];
    if (width >= 440) return ["action", "outcome", "time"];
    return ["action", "outcome"];
}

function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number | null] {
    const ref = useRef<T>(null);
    const [width, setWidth] = useState<number | null>(null);
    useLayoutEffect(() => {
        const node = ref.current;
        if (!node) return;
        setWidth(node.clientWidth);
        const observer = new ResizeObserver(() => setWidth(node.clientWidth));
        observer.observe(node);
        return () => observer.disconnect();
    }, []);
    return [ref, width];
}

const whenText = (iso: string) => `${dayLabel(iso)} ${shortTime(iso)}`;

export function AuditTable({
    rows,
    names,
    showDay,
    self,
    selected,
    onFilter,
}: {
    rows: AuditRow[];
    names: Names;
    showDay?: boolean;
    self?: string;
    selected?: string;
    onFilter?: (patch: { actor?: string; route?: string }) => void;
}) {
    const [open, setOpen] = useState<string | null>(null);
    const selectedRow = useRef<HTMLTableRowElement>(null);
    const found = !!selected && rows.some((row) => rowKey(row) === selected);

    const [box, width] = useWidth<HTMLDivElement>();
    const columns = visibleColumns(width);
    const show = (column: Column) => columns.includes(column);

    useEffect(() => {
        if (!found || !selected) return;
        setOpen(selected);
        selectedRow.current?.scrollIntoView({ block: "center" });
    }, [found, selected]);

    return (
        <div ref={box} className="overflow-hidden rounded-xl border">
            <UiTable className="table-fixed [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-middle [&_tbody_tr]:border-b [&_tbody_tr:last-child]:border-0 [&_tbody_tr:hover]:bg-muted/40">
                <TableHeader className="bg-muted/40">
                    <TableRow>
                        {columns.map((column) => (
                            <TableHead key={column} className="px-3" style={{ width: COLUMNS[column].width }}>
                                {COLUMNS[column].label}
                            </TableHead>
                        ))}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {rows.map((row) => {
                        const key = rowKey(row);
                        const expanded = open === key;
                        const toggle = () => setOpen(expanded ? null : key);
                        return (
                            <Fragment key={key}>
                                <tr
                                    ref={key === selected ? selectedRow : undefined}
                                    className={cn("cursor-pointer", expanded && "bg-primary/[0.09] hover:bg-primary/[0.09]")}
                                    onClick={toggle}
                                >
                                    {row.kind === "audit" ? (
                                        <EventCells event={row} names={names} self={self} showDay={showDay} expanded={expanded} onToggle={toggle} show={show} />
                                    ) : (
                                        <AccessCells row={row} names={names} self={self} showDay={showDay} expanded={expanded} onToggle={toggle} show={show} />
                                    )}
                                </tr>
                                {expanded && (
                                    <tr className="bg-primary/[0.04] hover:bg-primary/[0.04]">
                                        <td colSpan={columns.length} className="px-4 py-3.5">
                                            {row.kind === "audit" ? (
                                                <EventDetails event={row} names={names} onFilter={onFilter} />
                                            ) : (
                                                <AccessDetails row={row} names={names} />
                                            )}
                                        </td>
                                    </tr>
                                )}
                            </Fragment>
                        );
                    })}
                </TableBody>
            </UiTable>
        </div>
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
    self,
    showDay,
    expanded,
    onToggle,
    show,
}: {
    event: AuditItem;
    names: Names;
    self?: string;
    showDay?: boolean;
    expanded: boolean;
    onToggle: () => void;
    show: (column: Column) => boolean;
}) {
    const label = actionLabel(event);
    const withTime = show("time");
    return (
        <>
            <td>
                <div className="flex min-w-0 items-start gap-1.5">
                    <ExpandButton expanded={expanded} onToggle={onToggle} label={label} />
                    <TwoLine
                        top={<span className="truncate font-medium">{label}</span>}
                        bottom={withTime ? `${event.method} ${event.route}` : whenText(event.created_at)}
                        mono={withTime}
                    />
                </div>
            </td>
            {show("actor") && (
                <td>
                    {event.impersonation_id ? (
                        <div className="flex min-w-0 flex-col gap-px">
                            <Actor who={event} names={names} />
                            <SignedInAs name={event.impersonating ? personName(event.impersonating, names) : undefined} />
                        </div>
                    ) : (
                        <Actor who={event} names={names} />
                    )}
                </td>
            )}
            {show("source") && (
                <td>
                    <Source via={event.via} sub={eventSourceSub(event)} />
                </td>
            )}
            {show("target") && (
                <td>
                    <Targets targets={event.targets} names={names} self={self} route={event.route} />
                </td>
            )}
            <td className="overflow-hidden">
                <Outcome top={<OutcomeTag outcome={event.outcome} status={event.status} />} sub={confirmedText(event)} />
            </td>
            {withTime && (
                <td className="text-muted-foreground">
                    <Time iso={event.created_at} showDay={showDay} />
                </td>
            )}
        </>
    );
}

function accessSub(row: AccessEvent): string {
    if (row.scope !== "impersonation") return row.reason ?? "";
    return [MODE_TEXT[row.mode ?? "read_only"], row.reason].filter(Boolean).join(" · ");
}

function AccessCells({
    row,
    names,
    self,
    showDay,
    expanded,
    onToggle,
    show,
}: {
    row: AccessItem;
    names: Names;
    self?: string;
    showDay?: boolean;
    expanded: boolean;
    onToggle: () => void;
    show: (column: Column) => boolean;
}) {
    const withTime = show("time");
    return (
        <>
            <td>
                <div className="flex min-w-0 items-start gap-1.5">
                    <ExpandButton expanded={expanded} onToggle={onToggle} label={row.action} />
                    <TwoLine
                        top={
                            <>
                                <AccessLogTag />
                                <span className="truncate font-medium">{row.action}</span>
                            </>
                        }
                        bottom={withTime ? accessSub(row) || undefined : whenText(row.created_at)}
                    />
                </div>
            </td>
            {show("actor") && (
                <td>
                    <Actor who={row} names={names} />
                </td>
            )}
            {show("source") && (
                <td>
                    <Source via={row.via ?? "panel"} />
                </td>
            )}
            {show("target") && (
                <td>
                    <Targets targets={row.targets} names={names} self={self} />
                </td>
            )}
            <td className="overflow-hidden">
                <AccessOutcome row={row} />
            </td>
            {withTime && (
                <td className="text-muted-foreground">
                    <Time iso={row.created_at} showDay={showDay} />
                </td>
            )}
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
    onFilter,
}: {
    event: AuditEvent;
    names: Names;
    onFilter?: (patch: { actor?: string; route?: string }) => void;
}) {
    const actorKey = event.actor_uuid ?? (event.api_token_id !== null ? `${TOKEN_PREFIX}${event.api_token_id}` : undefined);
    const asPlayer = event.impersonating;
    const items: [string, ReactNode][] = [
        ["Actor", <Actor who={event} names={names} />],
        ...(event.impersonation_id
            ? [["Signed in as", asPlayer ? <Person name={personName(asPlayer, names)} uuid={asPlayer.uuid} link /> : "A player"] as [string, ReactNode]]
            : []),
        ["Source", sourceText(event)],
        ...(event.tool ? [["Tool", <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{event.tool}</code>] as [string, ReactNode]] : []),
        ["Route", <span className="font-mono text-xs [overflow-wrap:anywhere]">{`${event.method} ${event.route}`}</span>],
        ["Target", <Targets targets={event.targets} names={names} route={event.route} />],
        ...(confirmedDetail(event) ? [["Confirmed", confirmedDetail(event)] as [string, ReactNode]] : []),
        [
            "Outcome",
            <span className="inline-flex items-center gap-2">
                <OutcomeTag outcome={event.outcome} status={event.status} />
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

function AccessDetails({ row, names }: { row: AccessEvent; names: Names }) {
    const player = row.targets.find((target) => target.kind === PLAYER_KIND);
    const others = row.targets.filter((target) => target.kind !== PLAYER_KIND);
    const staff: [string, ReactNode] = ["Staff", <Actor who={row} names={names} />];
    const playerFact: [string, ReactNode] = ["Player", player ? <Person name={playerName(player, names)} uuid={player.id} link /> : "None"];
    if (row.scope !== "impersonation") {
        const items: [string, ReactNode][] = [
            staff,
            playerFact,
            ...(others.length ? [["Target", others.map((target) => targetText(target)).join(" · ")] as [string, ReactNode]] : []),
            ["Reason", row.reason ?? "None given"],
            ["When", `${dayLabel(row.created_at)} ${shortTime(row.created_at)}`],
        ];
        return (
            <div onClick={(click) => click.stopPropagation()}>
                <Facts items={items} />
            </div>
        );
    }
    const mode = row.mode ?? "read_only";
    const state = signInState(row);
    const items: [string, ReactNode][] = [
        staff,
        playerFact,
        ["Mode", <ModeBadge mode={mode} />],
        ["Reason", row.reason ?? "None given"],
        ...(row.full_reason ? [["Reason for changes", row.full_reason] as [string, ReactNode]] : []),
        ["Started", `${dayLabel(row.created_at)} ${shortTime(row.created_at)} from ${row.via === "mcp" ? "an MCP client" : "the panel"}`],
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
            {row.impersonation_id && <SignInChanges id={row.impersonation_id} />}
        </div>
    );
}

function SignInChanges({ id }: { id: string }) {
    const session = useSession();
    const log = useAuditRows(session, auditPath({ impersonation: id }));
    const changes = log.rows.filter((row): row is AuditItem => row.kind === "audit");
    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Changes made while signed in</span>
            {log.isPending ? (
                <Skeleton className="h-9 w-full rounded-lg" />
            ) : log.error && !changes.length ? (
                <span className="text-xs text-muted-foreground">The changes didn't load.</span>
            ) : changes.length ? (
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
            {log.hasMore && (
                <Button variant="outline" size="xs" className="self-start" onClick={log.loadMore} disabled={log.loadingMore}>
                    {log.loadingMore ? "Loading…" : "Load more"}
                </Button>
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

export function loadErrorText(error: Error, forbidden: string): string {
    const status = (error as { status?: number }).status;
    if (status === 403) return forbidden;
    if (status === undefined || status === 408 || status === 504) return "The server didn't answer in time.";
    if (status >= 500) return "The server ran into a problem.";
    return error.message;
}

export function rangeSuffix(from: string | undefined, to: string | undefined): string {
    const label = rangeLabel(from, to);
    if (label === "All time") return "";
    if (label === "Today") return " today";
    if (label.startsWith("Last")) return ` in the ${label.toLowerCase()}`;
    if (label.startsWith("From") || label.startsWith("Until")) return ` ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
    return ` between ${label.replace(" to ", " and ")}`;
}
