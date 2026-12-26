import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import {
    AlarmClock,
    ArrowDown,
    ArrowUp,
    Bot,
    BotMessageSquare,
    Check,
    ChevronDown,
    CircleCheck,
    CircleHelp,
    CircleSlash,
    Clock,
    Coins,
    ExternalLink,
    Eye,
    Frown,
    Gauge,
    Hand,
    Hourglass,
    Info,
    Link2,
    LoaderCircle,
    Lock,
    Moon,
    Pause,
    PhoneOff,
    Play,
    RefreshCw,
    Repeat,
    Search,
    ShieldAlert,
    ShieldX,
    Siren,
    Timer,
    TriangleAlert,
    Undo2,
    User,
    UserCheck,
    Ellipsis,
    EyeOff,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SupportError, errorText } from "@/lib/support/api";
import { categoryLabel, categoryShort, handoffLabel } from "@/lib/support/copy";
import { isMe, type SupportAccess } from "@/lib/support/access";
import { ticketTitle } from "@/lib/support/discord-text";
import { DAY, HOUR, age, since, waitTone, type WaitTone } from "@/lib/support/format";
import type { TicketSummary } from "@/lib/support/types";
import { NotBuilt, PlayerAvatar, Spinner, StatusPill, Tag } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import {
    MAX_CLAIMS,
    canClaim,
    canResolveSolved,
    isAgentWorking,
    isDiscordOnly,
    isHandedOff,
    isPaused,
    isSnoozed,
    lastActivity,
    releaseAt,
    span,
    spanAgo,
    spanUntil,
    useAssign,
    useStaff,
    useTicketAction,
    waitingSince,
    type QueueTicket,
    type StaffMember,
} from "@/components/support/queue/data";
import type { QueueTab } from "@/components/support/queue/search";
import { handoverAskLine, useHandoverAsks, useRowHandoverAsk } from "@/components/support/queue/handover";

export interface RowContext {
    tab: QueueTab;
    stale: boolean;
    now: number;
    access: SupportAccess;
    projectNames: Map<string, string>;
    atCap: boolean;
    claimingId: string | null;
    lost: Map<string, string | null>;
    linkTickets: Set<string>;
    repliesCap: number | null;
    away: boolean;
    onClaim: (ticket: TicketSummary) => void;
    onResolve: (ticket: TicketSummary) => void;
    onOpen: (ticket: TicketSummary) => void;
    onWhisper: (ticket: TicketSummary) => void;
}

interface Column {
    key: string;
    header: ReactNode;
    width?: number;
    min?: number;
    drop?: number;
    align?: "right";
    render: (ticket: QueueTicket, context: RowContext) => ReactNode;
}

const FLEX_MIN = 180;
const FLEX_WANT = 280;

function fitColumns(columns: Column[], available: number | null): { columns: Column[]; minWidth: number } {
    const total = (list: Column[], floor: boolean, want = false) =>
        list.reduce(
            (sum, column) =>
                sum + (column.width === undefined ? (want ? FLEX_WANT : (column.min ?? FLEX_MIN)) : floor ? (column.min ?? column.width) : column.width),
            0,
        );
    if (available === null) return { columns, minWidth: total(columns, false) };
    let kept = columns;
    while (total(kept, true) > available) {
        const droppable = kept.filter((column) => column.drop !== undefined);
        if (droppable.length === 0) break;
        const next = droppable.reduce((first, column) => (column.drop! < first.drop! ? column : first));
        kept = kept.filter((column) => column !== next);
    }
    const over = total(kept, false, true) - available;
    const slack = kept.reduce((sum, column) => sum + (column.width !== undefined && column.min !== undefined ? column.width - column.min : 0), 0);
    if (over > 0 && slack > 0) {
        const ratio = Math.min(1, over / slack);
        kept = kept.map((column) =>
            column.width !== undefined && column.min !== undefined
                ? { ...column, width: Math.floor(column.width - (column.width - column.min) * ratio) }
                : column,
        );
    }
    return { columns: kept, minWidth: total(kept, false) };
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

const TONE_CLASS: Record<WaitTone, string> = {
    normal: "",
    warn: "text-amber-700 dark:text-amber-400",
    overdue: "font-medium text-destructive",
};

const REASON_ICONS: Record<string, typeof User> = {
    asked_for_person: User,
    human_only: Lock,
    data_loss: ShieldAlert,
    reopened_twice: RefreshCw,
    repeat_tickets: Repeat,
    cap: Gauge,
    budget: Coins,
    agent_error: TriangleAlert,
    agent_timeout: Timer,
    agent_paused: Pause,
    guardrail: ShieldX,
    screened: ShieldAlert,
    not_sure: CircleHelp,
    two_fixes_failed: CircleSlash,
    upset: Frown,
    not_this_incident: Siren,
    agent_off: Bot,
};

const REASON_SHORT: Record<string, string> = {
    human_only: "Human-only",
    agent_paused: "Agent paused",
    not_sure: "Not sure",
    screened: "Screened",
    data_loss: "Data loss",
    guardrail: "Reply check",
};

export function waitInfo(ticket: TicketSummary, now: number): { ms: number; tone: WaitTone } | null {
    const start = waitingSince(ticket);
    if (!start) return null;
    const ms = since(start, now);
    return { ms, tone: waitTone(ms, isHandedOff(ticket) && ticket.handoff_reason !== "agent_off") };
}

function projectText(ticket: TicketSummary, names: Map<string, string>): string {
    return ticket.project_ids
        .map((id) => names.get(id))
        .filter((name): name is string => !!name)
        .join(", ");
}

export function reasonText(ticket: QueueTicket): string {
    const reason = ticket.handoff_reason;
    if (!reason) return "";
    if (reason === "agent_off" && ticket.category) return `Agent off for ${categoryLabel(ticket.category)}`;
    const detail = ticket.handoff_detail?.trim();
    if (detail) return `${REASON_SHORT[reason] ?? handoffLabel(reason)}: ${detail}`;
    return handoffLabel(reason);
}

function Reason({ icon: Icon, children }: { icon: typeof User; children: ReactNode }) {
    return (
        <span className="inline-flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <Icon className="size-3 shrink-0" />
            <span className="truncate">{children}</span>
        </span>
    );
}

function reasonLine(ticket: QueueTicket, context: RowContext): ReactNode {
    const lostBy = context.lost.get(ticket.id);
    if (context.lost.has(ticket.id)) {
        return <Reason icon={Hand}>{lostBy ? `Claimed by ${lostBy} just now` : "Claimed by someone else just now"}</Reason>;
    }
    if (context.tab === "live" && ticket.last_agent_action) return <Reason icon={Bot}>{ticket.last_agent_action}</Reason>;
    if (ticket.handoff_reason) return <Reason icon={REASON_ICONS[ticket.handoff_reason] ?? User}>{reasonText(ticket)}</Reason>;
    if (ticket.escalated_at && context.tab === "escalated") return <Reason icon={CircleHelp}>{escalationText(ticket, context)}</Reason>;
    if (!ticket.category && ticket.ownership === "up_for_grabs" && ticket.status === "open") {
        return <Reason icon={CircleHelp}>No category yet</Reason>;
    }
    if (ticket.escalated_at && (context.tab === "all" || context.tab === "open")) {
        return <Reason icon={CircleHelp}>Escalated {spanAgo(ticket.escalated_at, context.now)}</Reason>;
    }
    return null;
}

function escalationText(ticket: QueueTicket, context: RowContext): string {
    const project = projectText(ticket, context.projectNames);
    const when = spanAgo(ticket.escalated_at, context.now);
    const parts = project ? [project] : [];
    if (ticket.ownership === "agent") {
        parts.push(`asked by Frost ${when}`);
    } else {
        const to = ticket.escalated_to?.name;
        parts.push(to ? `asked ${to} ${when}` : `asked ${when}`);
        if (ticket.assignee_name) parts.push(`owner ${ticket.assignee_name}`);
    }
    return parts.join(" · ");
}

function awayText(ticket: QueueTicket, context: RowContext): string | null {
    if (!context.away || ticket.ownership !== "assigned") return null;
    if (!isMe(context.access, ticket.assignee_id, ticket.assignee_name)) return null;
    return ticket.assigned_by_name ? `Assigned by ${ticket.assigned_by_name} · Stale while you're away` : "Stale while you're away";
}

function MineSubject({ ticket, context }: { ticket: QueueTicket; context: RowContext }) {
    const away = awayText(ticket, context);
    const ask = useRowHandoverAsk(ticket);
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate" title={ticket.subject || undefined}>{ticketTitle(ticket).text}</span>
            {ask && <span className="truncate text-xs text-muted-foreground">{handoverAskLine(ask, context.now)}</span>}
            {away && <Reason icon={Moon}>{away}</Reason>}
        </div>
    );
}

function Markers({ ticket, context }: { ticket: QueueTicket; context: RowContext }) {
    const wait = waitInfo(ticket, context.now);
    const showWaiting = wait !== null && wait.ms >= DAY && context.tab !== "live" && context.tab !== "mine" && context.tab !== "escalated";
    return (
        <>
            {showWaiting && <Tag tone="red">Waiting 24 h</Tag>}
            {ticket.player_says_solved && (
                <Tag tone="green" icon={<CircleCheck />}>
                    Player says solved
                </Tag>
            )}
            {ticket.solving && <Tag tone="blue">Solved check</Tag>}
            {ticket.unreachable && (
                <Tag tone="red" icon={<PhoneOff />}>
                    Couldn't reach player
                </Tag>
            )}
        </>
    );
}

export function AgentAvatar({ className }: { className?: string }) {
    return (
        <span
            aria-hidden
            className={cn(
                "inline-grid size-5 shrink-0 place-items-center rounded-md bg-violet-500/18 text-violet-600 dark:text-violet-400",
                className,
            )}
        >
            <Bot className="size-3" />
        </span>
    );
}

export function StaffAvatar({ name, status, className }: { name: string; status?: "on" | "away"; className?: string }) {
    return (
        <span
            aria-hidden
            className={cn(
                "relative inline-grid size-5 shrink-0 place-items-center rounded-[4px] bg-sidebar-accent text-[10px] font-semibold uppercase",
                className,
            )}
        >
            {name.slice(0, 2)}
            {status && (
                <span
                    className={cn(
                        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-popover",
                        status === "away" ? "bg-amber-500 dark:bg-amber-400" : "bg-emerald-600 dark:bg-emerald-400",
                    )}
                />
            )}
        </span>
    );
}

function NumberCell({ ticket }: { ticket: TicketSummary }) {
    return (
        <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span className={cn("size-2 shrink-0 rounded-full", ticket.unread ? "bg-primary" : "bg-transparent")} aria-label={ticket.unread ? "Unread" : undefined} />
            <Link
                to="/support/tickets/$ticketId"
                params={{ ticketId: ticket.id }}
                className="font-medium tabular-nums hover:underline"
                onClick={(event) => event.stopPropagation()}
            >
                #{ticket.number}
            </Link>
            {ticket.priority > 0 && <ArrowUp className="size-3.5 text-destructive" aria-label="High priority" />}
        </span>
    );
}

function PlayerCell({ ticket }: { ticket: TicketSummary }) {
    const name = ticket.contact_name ?? "Unknown player";
    return (
        <span className="flex min-w-0 items-center gap-2">
            <PlayerAvatar name={name} uuid={ticket.contact_uuid} discordOnly={isDiscordOnly(ticket)} />
            <span className="truncate">{name}</span>
        </span>
    );
}

function SubjectCell({ ticket, context, line = true }: { ticket: QueueTicket; context: RowContext; line?: boolean }) {
    const reason = reasonLine(ticket, context);
    const markers = <Markers ticket={ticket} context={context} />;
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate" title={ticket.subject || undefined}>{ticketTitle(ticket).text}</span>
            {line && (
                <div className="flex h-5 min-w-0 items-center gap-1.5 overflow-hidden">
                    {reason}
                    {markers}
                </div>
            )}
        </div>
    );
}

function agentMarker(ticket: QueueTicket, context: RowContext): ReactNode {
    const { now } = context;
    if (ticket.status === "pending") {
        return (
            <Tag tone="gray" icon={<Hourglass />}>
                Waiting for player
            </Tag>
        );
    }
    if (ticket.status !== "open") return null;
    if (isPaused(ticket, now)) {
        const left = spanUntil(ticket.agent_paused_until, now);
        return (
            <Tag tone="amber" icon={<Pause />}>
                {ticket.agent_paused_by_name ? `Paused by ${ticket.agent_paused_by_name} · ${left}` : `Paused · ${left}`}
            </Tag>
        );
    }
    if (context.linkTickets.has(ticket.id)) {
        return (
            <Tag tone="amber" icon={<Link2 />}>
                Link approval
            </Tag>
        );
    }
    if (ticket.draft_ready) return <Tag tone="blue">Draft ready</Tag>;
    if (ticket.escalated_at) return <Tag tone="gray">Needs dev</Tag>;
    if (isAgentWorking(ticket)) {
        return (
            <Tag tone="violet" icon={<LoaderCircle />}>
                Writing a reply
            </Tag>
        );
    }
    return null;
}

export function OwnerCell({ ticket, context }: { ticket: QueueTicket; context: RowContext }) {
    if (context.lost.has(ticket.id)) {
        const by = context.lost.get(ticket.id);
        return by ? (
            <span className="flex min-w-0 items-center gap-1.5">
                <StaffAvatar name={by} />
                <span className="truncate">{by}</span>
            </span>
        ) : (
            <span className="text-muted-foreground">Claimed</span>
        );
    }
    if (ticket.ownership === "agent") {
        return (
            <span className="flex min-w-0 items-center gap-1.5">
                <AgentAvatar />
                <span>Frost</span>
                {agentMarker(ticket, context)}
            </span>
        );
    }
    if (ticket.ownership === "up_for_grabs" || ticket.assignee_id === null) {
        return <span className="text-muted-foreground">Up for grabs</span>;
    }
    const mine = isMe(context.access, ticket.assignee_id, ticket.assignee_name);
    const name = ticket.assignee_name ?? "Someone";
    return (
        <span className="flex min-w-0 items-center gap-1.5">
            <StaffAvatar name={name} />
            <span className="truncate">{mine ? `${name} (you)` : name}</span>
            {ticket.owner_away ? (
                <Tag tone="amber" icon={<Moon />}>
                    Away
                </Tag>
            ) : context.stale ? (
                <Tag tone="red">Stale</Tag>
            ) : null}
        </span>
    );
}

function WaitCell({ ticket, now }: { ticket: TicketSummary; now: number }) {
    const wait = waitInfo(ticket, now);
    if (!wait) return null;
    return <span className={cn("whitespace-nowrap tabular-nums", TONE_CLASS[wait.tone])}>{span(wait.ms)}</span>;
}

function waitingOn(ticket: TicketSummary, now: number): string {
    if (ticket.status === "pending") return "Player";
    if (ticket.status === "on_hold") return ticket.incident_id || isSnoozed(ticket, now) ? "Release" : "On hold";
    if (ticket.status === "resolved" || ticket.status === "closed") return "Nobody";
    if (ticket.escalated_at) return "Developer";
    return "You";
}

function WaitingOnCell({ ticket, now }: { ticket: TicketSummary; now: number }) {
    const text = waitingOn(ticket, now);
    return text === "You" ? <span className="font-medium">You</span> : <span className="text-muted-foreground">{text}</span>;
}

function AutoReleaseCell({ ticket, now }: { ticket: TicketSummary; now: number }) {
    if (ticket.escalated_at && ticket.status === "open") return <Tag tone="gray">Needs dev</Tag>;
    if (isSnoozed(ticket, now)) {
        return (
            <Tag tone="violet" icon={<AlarmClock />}>
                Snoozed
            </Tag>
        );
    }
    if (ticket.status === "pending") {
        const start = lastActivity(ticket);
        const at = new Date(new Date(start).getTime() + DAY).toISOString();
        return <span className="whitespace-nowrap text-muted-foreground">Reminder in {spanUntil(at, now)}</span>;
    }
    if (ticket.ownership === "assigned") return <span className="text-muted-foreground">Never</span>;
    const at = releaseAt(ticket, now);
    if (!at) return null;
    const left = new Date(at).getTime() - now;
    if (left <= 6 * HOUR) {
        return (
            <Tag tone={left <= 3 * HOUR ? "red" : "amber"} icon={<Clock />}>
                Releases in {spanUntil(at, now)}
            </Tag>
        );
    }
    return <span className="whitespace-nowrap text-muted-foreground">In {spanUntil(at, now)}</span>;
}

function OwnerReplyCell({ ticket, now }: { ticket: TicketSummary; now: number }) {
    const last = ticket.owner_last_reply_at;
    if (!last) return <span className="text-destructive">No reply yet</span>;
    return <span className="whitespace-nowrap text-destructive">{spanAgo(last, now)}</span>;
}

function AssignedCell({ ticket, now }: { ticket: QueueTicket; now: number }) {
    const when = ticket.owned_at ? spanAgo(ticket.owned_at, now).replace(/ ago$/, "") : null;
    const by = ticket.assigned_by_name;
    if (!by && !when) return null;
    return (
        <span className="block truncate text-muted-foreground">
            {by ? `by ${by}` : "Assigned"}
            {when ? `, ${when}` : ""}
        </span>
    );
}

function stop(event: { stopPropagation: () => void }) {
    event.stopPropagation();
}

export function RowAction({ ticket, context, className }: { ticket: TicketSummary; context: RowContext; className?: string }) {
    if (context.lost.has(ticket.id) || !context.access.manage) {
        return (
            <Button
                variant="ghost"
                size="xs"
                className={className}
                onClick={(event) => {
                    stop(event);
                    context.onOpen(ticket);
                }}
            >
                Open
            </Button>
        );
    }
    if (canResolveSolved(ticket)) {
        return (
            <Button
                variant="outline"
                size="xs"
                className={className}
                onClick={(event) => {
                    stop(event);
                    context.onResolve(ticket);
                }}
            >
                <Check />
                Resolve
            </Button>
        );
    }
    if (!canClaim(ticket)) return null;
    const busy = context.claimingId === ticket.id;
    return (
        <span
            className="inline-flex"
            title={context.atCap ? `You're at ${MAX_CLAIMS} of ${MAX_CLAIMS} claims. Reply to or release one of yours first.` : undefined}
            onClick={stop}
        >
            <Button
                variant="outline"
                size="xs"
                className={className}
                disabled={context.atCap || busy}
                onClick={(event) => {
                    stop(event);
                    context.onClaim(ticket);
                }}
            >
                {busy ? <Spinner className="size-3" /> : <Hand />}
                Claim
            </Button>
        </span>
    );
}

function failed(error: unknown) {
    toast.error(error instanceof SupportError && error.notBuilt ? "The backend doesn't have this yet." : errorText(error));
}

function MenuTrigger({ label }: { label: string }) {
    return (
        <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-xs" aria-label={label} onClick={stop} className="aria-expanded:bg-muted">
                <Ellipsis />
            </Button>
        </DropdownMenuTrigger>
    );
}

function RowMenu({ ticket, context }: { ticket: QueueTicket; context: RowContext }) {
    const takeover = useTicketAction("POST", "/takeover");
    const pause = useTicketAction("PUT", "/agent-pause");
    const resume = useTicketAction("DELETE", "/agent-pause");
    const watching = context.tab === "watching";
    const watch = useTicketAction(watching ? "DELETE" : "PUT", "/watch");
    const release = useTicketAction("DELETE", "/claim");
    const { access, now } = context;
    const agent = ticket.ownership === "agent";
    const mine = isMe(access, ticket.assignee_id, ticket.assignee_name);
    const canRelease = (ticket.ownership === "claimed" || ticket.ownership === "assigned") && (mine || access.assign);
    const canTakeOver = agent ? access.manage : !mine && access.assign && ticket.assignee_id !== null;
    const run = (action: ReturnType<typeof useTicketAction>, done: string) =>
        action.mutate(ticket.id, { onSuccess: () => toast.success(done), onError: failed });
    return (
        <DropdownMenu modal={false}>
            <MenuTrigger label={`Actions for #${ticket.number}`} />
            <DropdownMenuContent align="end" className="w-[220px]" onClick={stop}>
                <DropdownMenuItem onSelect={() => context.onOpen(ticket)}>
                    <ExternalLink className="text-muted-foreground" />
                    Open
                </DropdownMenuItem>
                {agent && access.manage && (
                    <>
                        <DropdownMenuItem onSelect={() => context.onWhisper(ticket)}>
                            <BotMessageSquare className="text-muted-foreground" />
                            Whisper to Frost
                            <Kbd className="ml-auto">w</Kbd>
                        </DropdownMenuItem>
                        {isPaused(ticket, now) ? (
                            <DropdownMenuItem onSelect={() => run(resume, `Frost is back on #${ticket.number}.`)}>
                                <Play className="text-muted-foreground" />
                                Resume Frost now
                            </DropdownMenuItem>
                        ) : (
                            ticket.status === "open" && (
                                <DropdownMenuItem onSelect={() => run(pause, `Frost is paused on #${ticket.number}.`)}>
                                    <Pause className="text-muted-foreground" />
                                    Pause Frost
                                </DropdownMenuItem>
                            )
                        )}
                    </>
                )}
                {canTakeOver && (
                    <DropdownMenuItem onSelect={() => run(takeover, `#${ticket.number} is yours now.`)}>
                        <UserCheck className="text-muted-foreground" />
                        Take over
                    </DropdownMenuItem>
                )}
                {canRelease && access.manage && (
                    <DropdownMenuItem onSelect={() => run(release, `#${ticket.number} is up for grabs again.`)}>
                        <Undo2 className="text-muted-foreground" />
                        Release
                    </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => run(watch, watching ? `You stopped watching #${ticket.number}.` : `You're watching #${ticket.number}.`)}>
                    {watching ? <EyeOff className="text-muted-foreground" /> : <Eye className="text-muted-foreground" />}
                    {watching ? "Stop watching" : "Watch"}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function TakeOverButton({ ticket }: { ticket: TicketSummary }) {
    const takeover = useTicketAction("POST", "/takeover");
    return (
        <Button
            variant="outline"
            size="xs"
            title="The ticket becomes yours and Frost stops answering"
            disabled={takeover.isPending}
            onClick={(event) => {
                stop(event);
                takeover.mutate(ticket.id, { onSuccess: () => toast.success(`#${ticket.number} is yours now.`), onError: failed });
            }}
        >
            {takeover.isPending && <Spinner className="size-3" />}
            Take over
        </Button>
    );
}

function staffOf(data: StaffMember[] | { items: StaffMember[] } | undefined): StaffMember[] {
    if (!data) return [];
    return Array.isArray(data) ? data : data.items;
}

function awayLabel(member: StaffMember, now: number): string | null {
    if (!member.away_until) return null;
    const until = new Date(member.away_until);
    if (until.getTime() <= now) return null;
    return `Away until ${until.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

function AssignMenu({ ticket, context }: { ticket: TicketSummary; context: RowContext }) {
    const [open, setOpen] = useState(false);
    const [text, setText] = useState("");
    const staff = useStaff(open);
    const assign = useAssign();
    const { access, now } = context;
    const members = useMemo(() => {
        const list = staffOf(staff.data);
        const typed = text.trim().toLowerCase();
        return typed ? list.filter((member) => member.name.toLowerCase().includes(typed)) : list;
    }, [staff.data, text]);
    const pick = (member: { id: number; name: string }) =>
        assign.mutate(
            { id: ticket.id, assignee: member.id },
            {
                onSuccess: () => toast.success(`Assigned #${ticket.number} to ${isMe(access, member.id, member.name) ? "you" : member.name}.`),
                onError: failed,
            },
        );
    const notBuilt = staff.error instanceof SupportError && staff.error.notBuilt;
    return (
        <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" size="xs" onClick={stop} className="aria-expanded:bg-muted">
                    Assign
                    <ChevronDown />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto min-w-[300px]" onClick={stop}>
                <div className="p-1">
                    <label className="flex h-7 items-center gap-2 rounded-lg border border-input px-2.5 text-[13px] dark:bg-input/30">
                        <Search className="size-4 shrink-0 text-muted-foreground" />
                        <input
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            onKeyDown={(event) => event.stopPropagation()}
                            placeholder="Find staff"
                            aria-label="Find staff"
                            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
                        />
                    </label>
                </div>
                <DropdownMenuSeparator />
                {staff.isPending && (
                    <div className="flex justify-center p-3">
                        <Spinner />
                    </div>
                )}
                {notBuilt && <NotBuilt what="Staff list" className="m-1" />}
                {staff.error && !notBuilt && <p className="px-2 py-1.5 text-sm text-destructive">{errorText(staff.error)}</p>}
                {notBuilt && access.userId !== null && (
                    <DropdownMenuItem onSelect={() => pick({ id: access.userId!, name: access.username ?? "you" })}>Assign to me</DropdownMenuItem>
                )}
                {members.map((member) => {
                    const away = awayLabel(member, now);
                    const you = isMe(access, member.id, member.name);
                    const claims = member.claims ?? null;
                    return (
                        <DropdownMenuItem
                            key={member.id}
                            disabled={!!away}
                            onSelect={() => pick(member)}
                        >
                            <StaffAvatar name={member.name} status={away ? "away" : "on"} />
                            <span className="truncate">{you ? `${member.name} (you)` : member.name}</span>
                            <span className="ml-auto pl-4 text-xs text-muted-foreground">
                                {away ?? (claims === null ? "" : claims >= MAX_CLAIMS ? `${claims} of ${MAX_CLAIMS} claims` : claims === 1 ? "1 claim" : `${claims} claims`)}
                            </span>
                        </DropdownMenuItem>
                    );
                })}
                {!staff.isPending && !staff.error && members.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">Nobody matches.</p>}
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled>
                    <Info className="text-muted-foreground" />
                    Assigned tickets don't count toward claims
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function ActionRow({ children }: { children: ReactNode }) {
    return <span className="flex items-center justify-end gap-1">{children}</span>;
}

const NUMBER: Column = { key: "number", header: "#", width: 86, min: 80, render: (ticket) => <NumberCell ticket={ticket} /> };
const PLAYER: Column = { key: "player", header: "Player", width: 150, min: 100, render: (ticket) => <PlayerCell ticket={ticket} /> };
const PROJECT: Column = {
    key: "project",
    header: "Project",
    width: 130,
    min: 96,
    drop: 3,
    render: (ticket, context) => <span className="block truncate">{projectText(ticket, context.projectNames)}</span>,
};
const CATEGORY: Column = {
    key: "category",
    header: "Category",
    width: 124,
    min: 96,
    drop: 2,
    render: (ticket) => <span className="block truncate">{categoryShort(ticket.category)}</span>,
};
const SUBJECT: Column = { key: "subject", header: "Subject", render: (ticket, context) => <SubjectCell ticket={ticket} context={context} /> };
const SUBJECT_ONLY: Column = {
    key: "subject",
    header: "Subject",
    render: (ticket) => <span className="block truncate" title={ticket.subject || undefined}>{ticketTitle(ticket).text}</span>,
};
const AGE: Column = {
    key: "age",
    header: "Age",
    width: 52,
    drop: 1,
    render: (ticket, context) => <span className="whitespace-nowrap text-muted-foreground">{age(ticket.created_at, context.now)}</span>,
};
const ACTIVITY: Column = {
    key: "activity",
    header: "Last activity",
    width: 104,
    drop: 0,
    render: (ticket, context) => <span className="whitespace-nowrap text-muted-foreground">{spanAgo(lastActivity(ticket), context.now)}</span>,
};
const STATUS: Column = { key: "status", header: "Status", width: 100, render: (ticket) => <StatusPill status={ticket.status} /> };
const OWNER: Column = { key: "owner", header: "Owner", width: 120, min: 96, render: (ticket, context) => <OwnerCell ticket={ticket} context={context} /> };
const WAITING: Column = { key: "waiting", header: "Waiting", width: 86, render: (ticket, context) => <WaitCell ticket={ticket} now={context.now} /> };
const ACTION: Column = {
    key: "action",
    header: "",
    width: 108,
    align: "right",
    render: (ticket, context) => <RowAction ticket={ticket} context={context} />,
};

export function columnsFor(tab: QueueTab, stale: boolean): Column[] {
    if (stale) {
        return [
            NUMBER,
            PLAYER,
            PROJECT,
            { ...SUBJECT_ONLY, min: 150 },
            { ...OWNER, width: 220, min: 130 },
            { key: "assigned", header: "Assigned", width: 110, drop: 0, render: (ticket, context) => <AssignedCell ticket={ticket} now={context.now} /> },
            { key: "owner-reply", header: "Owner's last reply", width: 140, min: 110, render: (ticket, context) => <OwnerReplyCell ticket={ticket} now={context.now} /> },
            {
                key: "action",
                header: "",
                width: 136,
                min: 128,
                align: "right",
                render: (ticket, context) => (
                    <ActionRow>
                        {context.access.assign && <AssignMenu ticket={ticket} context={context} />}
                        <RowMenu ticket={ticket} context={context} />
                    </ActionRow>
                ),
            },
        ];
    }
    if (tab === "live") {
        return [
            { ...NUMBER, width: 80 },
            { ...PLAYER, width: 130, min: 100 },
            { ...PROJECT, width: 112, min: 90, drop: 3 },
            { ...CATEGORY, width: 104, min: 90, drop: 1 },
            { ...SUBJECT, header: "Subject and Frost's last action" },
            {
                key: "replies",
                header: "Replies",
                width: 66,
                drop: 2,
                render: (ticket, context) => (
                    <span className="whitespace-nowrap text-muted-foreground tabular-nums">
                        {ticket.agent_replies ?? 0}
                        {context.repliesCap !== null ? ` of ${context.repliesCap}` : ""}
                    </span>
                ),
            },
            { ...ACTIVITY, width: 98, drop: 0 },
            { ...OWNER, width: 250, min: 220 },
            {
                key: "action",
                header: "",
                width: 112,
                align: "right",
                render: (ticket, context) => (
                    <ActionRow>
                        {context.access.manage && ticket.ownership === "agent" && <TakeOverButton ticket={ticket} />}
                        <RowMenu ticket={ticket} context={context} />
                    </ActionRow>
                ),
            },
        ];
    }
    if (tab === "mine") {
        return [
            NUMBER,
            PLAYER,
            PROJECT,
            STATUS,
            { ...SUBJECT_ONLY, render: (ticket, context) => <MineSubject ticket={ticket} context={context} /> },
            { ...ACTIVITY, width: 110 },
            { key: "waiting-on", header: "Waiting on", width: 120, drop: 1, render: (ticket, context) => <WaitingOnCell ticket={ticket} now={context.now} /> },
            { key: "release", header: "Auto-release", width: 170, min: 140, render: (ticket, context) => <AutoReleaseCell ticket={ticket} now={context.now} /> },
            { key: "action", header: "", width: 50, align: "right", render: (ticket, context) => <RowMenu ticket={ticket} context={context} /> },
        ];
    }
    if (tab === "watching") {
        return [
            NUMBER,
            PLAYER,
            PROJECT,
            STATUS,
            SUBJECT,
            ACTIVITY,
            OWNER,
            {
                ...ACTION,
                width: 136,
                render: (ticket, context) => (
                    <ActionRow>
                        <RowAction ticket={ticket} context={context} />
                        <RowMenu ticket={ticket} context={context} />
                    </ActionRow>
                ),
            },
        ];
    }
    const waiting: Column =
        tab === "up_for_grabs"
            ? {
                  ...WAITING,
                  header: (
                      <span className="inline-flex items-center gap-1">
                          Waiting
                          <ArrowDown className="size-3" aria-hidden />
                          <span className="sr-only">, longest first</span>
                      </span>
                  ),
              }
            : WAITING;
    return [NUMBER, PLAYER, PROJECT, CATEGORY, SUBJECT, AGE, ACTIVITY, OWNER, waiting, ACTION];
}

function rowClass(ticket: TicketSummary, context: RowContext, selected: boolean, open: boolean) {
    return cn(
        "cursor-pointer border-b last:border-b-0 hover:bg-muted/50",
        context.tab === "mine" && !context.stale && "h-[38px]",
        (context.lost.has(ticket.id) || open) && "bg-muted/50",
        selected && "bg-muted hover:bg-muted",
    );
}

export function QueueTable({
    rows,
    context,
    selectedId,
    dim,
    footer,
}: {
    rows: QueueTicket[];
    context: RowContext;
    selectedId: string | null;
    dim?: boolean;
    footer?: ReactNode;
}) {
    const [box, available] = useWidth<HTMLDivElement>();
    const { columns, minWidth } = fitColumns(columnsFor(context.tab, context.stale), available);
    const [menuRow, setMenuRow] = useState<string | null>(null);
    const asks = useHandoverAsks();
    return (
        <div className="hidden min-h-0 overflow-hidden rounded-xl border bg-card md:block">
            <div ref={box} className={cn("relative overflow-x-auto", dim && "opacity-60")}>
                <table className="w-full table-fixed border-collapse text-sm" style={{ minWidth }}>
                    <colgroup>
                        {columns.map((column) => (
                            <col key={column.key} style={column.width ? { width: column.width } : undefined} />
                        ))}
                    </colgroup>
                    <thead>
                        <tr className="border-b text-left">
                            {columns.map((column) => (
                                <th
                                    key={column.key}
                                    scope="col"
                                    className={cn(
                                        "h-10 overflow-hidden px-2 text-[13px] font-medium text-ellipsis whitespace-nowrap text-foreground first:pl-4 last:pr-4",
                                        column.align === "right" && "text-right",
                                    )}
                                >
                                    {column.header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody
                        onPointerDownCapture={(event) => {
                            const row = (event.target as HTMLElement).closest("tr[data-ticket]");
                            const trigger = (event.target as HTMLElement).closest("[aria-haspopup=menu]");
                            setMenuRow(row && trigger ? row.getAttribute("data-ticket") : null);
                        }}
                    >
                        {rows.map((ticket) => {
                            const selected = ticket.id === selectedId;
                            return (
                                <tr
                                    key={ticket.id}
                                    data-ticket={ticket.id}
                                    aria-selected={selected}
                                    onClick={() => context.onOpen(ticket)}
                                    className={cn(rowClass(ticket, context, selected, menuRow === ticket.id), (asks.has(ticket.id) || !!ticket.handover_requests?.length) && !selected && "bg-muted/50")}
                                >
                                    {columns.map((column) => (
                                        <td
                                            key={column.key}
                                            className={cn(
                                                "overflow-hidden px-2 py-1.5 align-middle whitespace-nowrap first:pl-4 last:pr-4",
                                                column.align === "right" && "text-right",
                                            )}
                                        >
                                            {column.render(ticket, context)}
                                        </td>
                                    ))}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {footer}
        </div>
    );
}

function MobileLine({ ticket, context }: { ticket: QueueTicket; context: RowContext }) {
    const ask = useRowHandoverAsk(ticket);
    if (context.stale) {
        return (
            <>
                <OwnerCell ticket={ticket} context={context} />
                <span className="text-xs">
                    <OwnerReplyCell ticket={ticket} now={context.now} />
                </span>
            </>
        );
    }
    if (context.tab === "mine") {
        if (ask) return <span className="min-w-0 truncate text-xs text-muted-foreground">{handoverAskLine(ask, context.now)}</span>;
        const away = awayText(ticket, context);
        if (away) return <span className="truncate text-xs text-muted-foreground">{away}</span>;
        return (
            <>
                <StatusPill status={ticket.status} />
                <span className="text-xs">
                    <AutoReleaseCell ticket={ticket} now={context.now} />
                </span>
            </>
        );
    }
    if (context.tab === "escalated" && ticket.escalated_at && !context.lost.has(ticket.id)) {
        return <span className="truncate text-xs text-muted-foreground">{escalationText(ticket, context)}</span>;
    }
    if (context.tab === "live") {
        return (
            <>
                {reasonLine(ticket, context)}
                {agentMarker(ticket, context)}
            </>
        );
    }
    return (
        <>
            {context.tab === "watching" && <StatusPill status={ticket.status} />}
            {reasonLine(ticket, context)}
            {ticket.ownership !== "up_for_grabs" && !context.lost.has(ticket.id) && (
                <span className="text-xs">
                    <OwnerCell ticket={ticket} context={context} />
                </span>
            )}
        </>
    );
}

function MobileAction({ ticket, context }: { ticket: QueueTicket; context: RowContext }) {
    if (context.stale) return context.access.assign ? <AssignMenu ticket={ticket} context={context} /> : null;
    if (context.tab === "live") return context.access.manage && ticket.ownership === "agent" ? <TakeOverButton ticket={ticket} /> : null;
    if (context.tab === "mine" || context.tab === "watching") return <RowMenu ticket={ticket} context={context} />;
    return <RowAction ticket={ticket} context={context} />;
}

export function QueueList({
    rows,
    context,
    selectedId,
    dim,
}: {
    rows: QueueTicket[];
    context: RowContext;
    selectedId: string | null;
    dim?: boolean;
}) {
    const asks = useHandoverAsks();
    return (
        <ul className={cn("md:hidden", dim && "opacity-60")}>
            {rows.map((ticket) => {
                const selected = ticket.id === selectedId;
                const name = ticket.contact_name ?? "Unknown player";
                const projects = projectText(ticket, context.projectNames);
                const right =
                    context.tab === "mine" || context.tab === "watching" ? (
                        <span className="text-sm whitespace-nowrap text-muted-foreground">{spanAgo(lastActivity(ticket), context.now)}</span>
                    ) : context.lost.has(ticket.id) ? (
                        <span className="text-sm">
                            <OwnerCell ticket={ticket} context={context} />
                        </span>
                    ) : (
                        <span className="text-sm">
                            <WaitCell ticket={ticket} now={context.now} />
                        </span>
                    );
                return (
                    <li
                        key={ticket.id}
                        data-ticket={ticket.id}
                        aria-selected={selected}
                        onClick={() => context.onOpen(ticket)}
                        className={cn(
                            "flex cursor-pointer items-start gap-2.5 border-b px-3 py-2.5 hover:bg-muted/50",
                            (context.lost.has(ticket.id) || asks.has(ticket.id) || !!ticket.handover_requests?.length) && "bg-muted/50",
                            selected && "bg-muted hover:bg-muted",
                        )}
                    >
                        <PlayerAvatar name={name} uuid={ticket.contact_uuid} discordOnly={isDiscordOnly(ticket)} size="md" className="size-6" />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <div className="flex h-5 min-w-0 items-center gap-1.5">
                                {ticket.unread && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                                <span className="text-sm font-medium tabular-nums">#{ticket.number}</span>
                                <span className="min-w-0 truncate text-xs text-muted-foreground">
                                    {name}
                                    {projects ? ` · ${projects}` : ticket.category ? ` · ${categoryShort(ticket.category)}` : ""}
                                </span>
                                <span className="ml-auto shrink-0">{right}</span>
                            </div>
                            <span className="truncate text-sm">{ticketTitle(ticket).text}</span>
                            <div className="flex h-6 min-w-0 items-center gap-1.5">
                                <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                                    <MobileLine ticket={ticket} context={context} />
                                </span>
                                <span className="ml-auto shrink-0">
                                    <MobileAction ticket={ticket} context={context} />
                                </span>
                            </div>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
