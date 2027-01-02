import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
    Bell,
    Bot,
    BotOff,
    CircleDot,
    CircleHelp,
    Clock,
    Flag,
    GitPullRequest,
    Hand,
    History,
    Hourglass,
    Inbox,
    Link2,
    Pause,
    RefreshCw,
    Siren,
    SlidersHorizontal,
    Sparkles,
    TrendingUp,
    TriangleAlert,
    UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { errorText, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { alertLabel, categoryShort, handoffLabel, lower } from "@/lib/support/copy";
import { ticketTitle } from "@/lib/support/discord-text";
import { VIAS, adminAlertText, dayKey } from "@/lib/audit";
import { ago, clock, since, until, waitTone, DAY, HOUR, MINUTE, clockInline } from "@/lib/support/format";
import type { Feed, FeedItem, FeedReason, LinkApproval, Page as ListPage, TicketSummary } from "@/lib/support/types";
import { Page, PageHeader } from "@/components/page";
import { EmptyState, PlayerAvatar, QueryState, Spinner, Tag } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { canClaim, claimError, isDiscordOnly, useClaim, useNow, useProjectNames } from "@/components/support/queue/data";
import { FrostReason, LinkApprovalActions, hostOf } from "@/components/support/feed/LinkApproval";
import { openMyStatus } from "@/components/support/me/MyStatusSheet";
import { BandChip } from "@/components/issues/parts";
import { BANDS, useIssueAccess, type Band } from "@/lib/issues-api";

type TicketItem = Extract<FeedItem, { kind: "ticket" }>;
type AlertItem = Extract<FeedItem, { kind: "alert" }>;
type Tone = "danger" | "warn" | "default";

const HANDED_OFF = new Set<string>(["handed_off", "draft_ready"]);

const REASON_ORDER: FeedReason[] = ["link_approval", "draft_ready", "flagged", "escalated", "agent_paused", "handed_off", "up_for_grabs"];

function primaryReason(item: TicketItem): FeedReason | null {
    return REASON_ORDER.find((reason) => item.ticket.reasons.includes(reason)) ?? item.ticket.reasons[0] ?? null;
}

function itemKey(item: FeedItem): string {
    return item.kind === "ticket" ? item.ticket.summary.id : item.alert.id;
}

function waitingSince(item: TicketItem): string {
    return item.ticket.waiting_since ?? item.ticket.entered_at;
}

const REASON_ICONS: Record<string, ReactNode> = {
    handed_off: <UserRound />,
    escalated: <CircleHelp />,
    flagged: <Flag />,
    agent_paused: <Pause />,
    draft_ready: <Sparkles />,
    link_approval: <Link2 />,
};

const REASON_TONES: Record<string, Tone> = {
    flagged: "danger",
    agent_paused: "warn",
    link_approval: "warn",
};

const LINE_ICONS: Record<string, ReactNode> = {
    handed_off: <UserRound />,
    escalated: <CircleHelp />,
    flagged: <Flag />,
    agent_paused: <Bot />,
    draft_ready: <Sparkles />,
    link_approval: <Clock />,
};

const ALERT_ICONS: Record<string, ReactNode> = {
    agent_cap_paused: <Pause />,
    agent_kill_switch: <BotOff />,
    agent_circuit_breaker: <BotOff />,
    incident_candidate: <Siren />,
    incident_overflow_reconfirm: <Siren />,
    incident_fix_unreached: <Siren />,
};

function asList(data: FeedItem[] | Feed | undefined): FeedItem[] {
    if (!data) return [];
    return Array.isArray(data) ? data : (data.items ?? []);
}

function approvalList(data: LinkApproval[] | ListPage<LinkApproval> | undefined): LinkApproval[] {
    if (!data) return [];
    return Array.isArray(data) ? data : (data.items ?? []);
}

function excerpt(text: string): string {
    return text.length > 200 ? `${text.slice(0, 200).trimEnd()}…` : text;
}

function waitText(ms: number): string {
    if (ms < MINUTE) return "now";
    if (ms < HOUR) return `${Math.floor(ms / MINUTE)} m`;
    if (ms < 2 * DAY) {
        const hours = Math.floor(ms / HOUR);
        const minutes = Math.floor((ms % HOUR) / MINUTE);
        return hours < 10 && minutes ? `${hours} h ${minutes} m` : `${hours} h`;
    }
    return `${Math.floor(ms / DAY)} d`;
}

const FLAG_LABELS: Record<string, string> = { wrong: "Wrong", tone: "Tone", unsafe: "Unsafe" };

function reasonText(item: TicketItem, reason: FeedReason | null, projects = ""): string {
    const ticket = item.ticket.summary;
    const { flag, asked } = item.ticket;
    switch (reason) {
        case null:
            return "Needs a person";
        case "up_for_grabs":
            return ticket.handoff_reason ? `Handed off: ${lower(handoffLabel(ticket.handoff_reason))}` : "Up for grabs";
        case "handed_off":
            return ticket.handoff_reason ? `Handed off: ${lower(handoffLabel(ticket.handoff_reason))}` : "Handed off";
        case "escalated": {
            const base = projects ? `Escalated to ${projects}` : "Escalated to a maintainer";
            return asked?.name ? `${base} · asked ${asked.name}` : base;
        }
        case "flagged": {
            if (!flag) return "A Frost reply was flagged";
            const kind = flag.kind ? (FLAG_LABELS[flag.kind] ?? flag.kind) : null;
            const by = flag.by_name ? `Flagged by ${flag.by_name}` : "Flagged";
            const head = kind ? `${by}: ${kind}` : by;
            return flag.retracted ? `${head} · retracted for the player` : head;
        }
        case "agent_paused":
            return ticket.handoff_reason ? `Frost stopped: ${lower(handoffLabel(ticket.handoff_reason))}` : "Frost is paused";
        case "draft_ready":
            return "Frost's reply and resolve wait for you";
        case "link_approval":
            return "Frost wants to send a link";
        default:
            return String(reason).replace(/_/g, " ");
    }
}

function sortFeed(items: FeedItem[]): FeedItem[] {
    const overdue = items
        .filter((item): item is TicketItem => item.kind === "ticket" && !!item.ticket.overdue)
        .sort((a, b) => new Date(waitingSince(a)).getTime() - new Date(waitingSince(b)).getTime());
    const rest = items.filter((item) => !(item.kind === "ticket" && item.ticket.overdue));
    return [...overdue, ...rest];
}

const HIDE_ESCALATED_KEY = "support.feedHideEscalated";

function readHideEscalated(): boolean {
    try {
        return localStorage.getItem(HIDE_ESCALATED_KEY) === "true";
    } catch {
        return false;
    }
}

/** The rows labelled as escalated, claimed or not. One that also has a flag, draft or link to check stays, because that needs support staff. */
function shownAsEscalated(item: FeedItem): boolean {
    return item.kind === "ticket" && primaryReason(item) === "escalated";
}

export function FeedPage() {
    const access = useSupportAccess();
    const alertsOnly = !access.view;
    const feed = useSupportQuery<Feed | FeedItem[]>(["feed"], "/admin/support/feed");
    const all = useMemo(() => sortFeed(asList(feed.data)), [feed.data]);
    const [hideEscalated, setHideEscalated] = useState(readHideEscalated);
    const hideEscalatedId = useId();
    const wantsApprovals = all.some((item) => item.kind === "ticket" && !!item.ticket.link_approval_id);
    const approvalQuery = useSupportQuery<LinkApproval[] | ListPage<LinkApproval>>(
        ["link-approvals", "open"],
        wantsApprovals ? "/admin/support/link-approvals?status=open" : null,
        { retry: false },
    );
    const approvals = useMemo(() => new Map(approvalList(approvalQuery.data).map((approval) => [approval.id, approval])), [approvalQuery.data]);
    const now = useNow();
    const { names } = useProjectNames();
    const target = useLocation({
        select: (location) => {
            const value = (location.search as Record<string, unknown>).item;
            return value === undefined || value === null ? null : String(value);
        },
    });

    const escalated = useMemo(() => all.filter(shownAsEscalated).length, [all]);
    const items = useMemo(
        () => (hideEscalated ? all.filter((item) => !shownAsEscalated(item) || itemKey(item) === target) : all),
        [all, hideEscalated, target],
    );
    const toggleEscalated = (hide: boolean) => {
        setHideEscalated(hide);
        try {
            localStorage.setItem(HIDE_ESCALATED_KEY, String(hide));
        } catch {}
    };

    useEffect(() => {
        if (!target || items.length === 0) return;
        const node = document.querySelector<HTMLElement>(`[data-feed-item="${CSS.escape(target)}"]`);
        node?.scrollIntoView({ block: "center" });
    }, [target, items.length]);

    if (feed.isSuccess && all.length === 0) {
        return (
            <div className="flex min-h-[calc(100svh-3rem)] flex-col">
                <EmptyState
                    icon={<Inbox />}
                    title={alertsOnly ? "Nothing needs you" : "Nothing needs a person"}
                    description={
                        alertsOnly
                            ? "Alerts about issues you look after show up here as they happen."
                            : "Handoffs, escalations, flags and alerts show up here as they happen."
                    }
                />
            </div>
        );
    }

    return (
        <Page className="max-w-none gap-4">
            <PageHeader
                title="Feed"
                description={
                    alertsOnly
                        ? "Alerts about issues you look after. It updates live."
                        : "Tickets and alerts that need a person. It updates live, and overdue tickets move back to the top."
                }
                actions={
                    access.manage ? (
                        <Button variant="outline" size="sm" onClick={openMyStatus}>
                            <Bell />
                            Push settings
                        </Button>
                    ) : (
                        <Button variant="outline" size="sm" asChild>
                            <Link to="/support/me">
                                <Bell />
                                Push settings
                            </Link>
                        </Button>
                    )
                }
            />
            <QueryState query={feed} rows={5}>
                <section className="overflow-hidden rounded-xl border bg-card" aria-label="Feed items">
                    <div className="flex flex-wrap items-center gap-2 bg-muted px-4 py-2 text-xs text-muted-foreground">
                        <span>{items.length === 1 ? "1 item" : `${items.length} items`}</span>
                        {!alertsOnly && <span>Frost's own tickets show only when a draft waits</span>}
                        {escalated > 0 && (
                            <label htmlFor={hideEscalatedId} className="ml-auto flex cursor-pointer items-center gap-2">
                                Hide escalated ({escalated})
                                <Switch id={hideEscalatedId} size="sm" checked={hideEscalated} onCheckedChange={toggleEscalated} />
                            </label>
                        )}
                    </div>
                    {items.length === 0 && (
                        <p className="border-t px-4 py-6 text-center text-sm text-muted-foreground">Only escalated tickets are left, and they're hidden.</p>
                    )}
                    <ul>
                        {items.map((item) => (
                            <li
                                key={itemKey(item)}
                                data-feed-item={itemKey(item)}
                                className={cn(
                                    "flex items-center gap-3 border-t px-4 py-2.5",
                                    item.kind === "ticket" && item.ticket.overdue && "bg-destructive/[0.06]",
                                    target === itemKey(item) && "outline-2 outline-offset-[-2px] outline-ring",
                                )}
                            >
                                {item.kind === "ticket" ? (
                                    <TicketFeedItem
                                        item={item}
                                        now={now}
                                        projectNames={names}
                                        approval={item.ticket.link_approval_id ? (approvals.get(item.ticket.link_approval_id) ?? null) : null}
                                    />
                                ) : (
                                    item.alert.kind === "issue_alert" ? <IssueAlertFeedItem item={item} now={now} /> : <AlertFeedItem item={item} now={now} />
                                )}
                            </li>
                        ))}
                    </ul>
                </section>
            </QueryState>
        </Page>
    );
}

function ItemIcon({ children, tone = "default" }: { children: ReactNode; tone?: Tone }) {
    return (
        <span
            aria-hidden
            className={cn(
                "grid size-8 shrink-0 place-items-center rounded-lg bg-muted [&>svg]:size-4",
                tone === "danger" && "text-destructive",
                tone === "warn" && "text-amber-700 dark:text-amber-400",
            )}
        >
            {children}
        </span>
    );
}

function Reason({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
    return (
        <span className="inline-flex min-w-0 items-center gap-1 text-xs leading-5 text-muted-foreground [&>svg]:size-3 [&>svg]:shrink-0">
            {icon}
            <span className="truncate">{children}</span>
        </span>
    );
}

function ItemBody({ top, subject, line }: { top: ReactNode; subject: ReactNode; line?: ReactNode }) {
    return (
        <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
            <div className="flex min-w-0 items-center gap-2 text-sm">{top}</div>
            <div className="truncate text-[13px] leading-[18px]">{subject}</div>
            {line && <div className="flex min-w-0 items-center gap-2">{line}</div>}
        </div>
    );
}

function TicketFeedItem({
    item,
    now,
    projectNames,
    approval: found,
}: {
    item: TicketItem;
    now: number;
    projectNames: Map<string, string>;
    approval: LinkApproval | null;
}) {
    const access = useSupportAccess();
    const claim = useClaim();
    const ticket: TicketSummary = item.ticket.summary;
    const reason = primaryReason(item);
    const overdue = item.ticket.overdue;
    const since_ = waitingSince(item);
    const name = ticket.contact_name ?? "Unknown player";
    const projects = ticket.project_ids
        .map((id) => projectNames.get(id))
        .filter((value): value is string => !!value)
        .join(", ");
    const meta = [projects, categoryShort(ticket.category)].filter(Boolean).join(" · ");
    const waited = since(since_, now);
    const tone = overdue ? "overdue" : waitTone(waited, HANDED_OFF.has(reason ?? "") || item.ticket.reasons.includes("handed_off"));
    const approval = found && found.status === "open" ? found : null;
    const icon = overdue ? <Hourglass /> : ((reason && REASON_ICONS[reason]) ?? <UserRound />);
    const iconTone: Tone = overdue ? "danger" : ((reason && REASON_TONES[reason]) ?? "default");

    const onClaim = () =>
        claim.mutate(ticket.id, {
            onSuccess: () => toast.success(`You claimed #${ticket.number}.`),
            onError: (error) => toast.error(claimError(error)),
        });

    const line = approval ? (
        <div className="flex min-w-0 flex-col">
            <Reason icon={<Clock />}>
                Reply on hold · {until(approval.expires_at, now)} left, then it goes without the link
            </Reason>
            {/* The subject cuts off the link's host, and the reason must not stand in for it. */}
            <p className="text-xs leading-5 break-all">Goes to {hostOf(approval)}</p>
            <FrostReason approval={approval} />
        </div>
    ) : (
        <>
            {overdue && (
                <Tag tone="red" square>
                    {overdue.label || `Waiting ${overdue.hours} h`}
                </Tag>
            )}
            {reason === "draft_ready" && (
                <Tag tone="blue" square>
                    Draft ready
                </Tag>
            )}
            <Reason icon={(reason && LINE_ICONS[reason]) ?? <UserRound />}>{reasonText(item, reason, projects)}</Reason>
            {reason === "escalated" && ticket.assignee_name && (
                <span className="inline-flex min-w-0 items-center gap-1.5 text-sm">
                    <span
                        aria-hidden
                        className="grid size-5 shrink-0 place-items-center rounded-[4px] bg-sidebar-accent text-[10px] font-semibold uppercase"
                    >
                        {ticket.assignee_name.slice(0, 2)}
                    </span>
                    <span className="truncate">{ticket.assignee_name}</span>
                </span>
            )}
        </>
    );

    return (
        <>
            <ItemIcon tone={iconTone}>{icon}</ItemIcon>
            <ItemBody
                top={
                    <>
                        <Link
                            to="/support/tickets/$ticketId"
                            params={{ ticketId: ticket.id }}
                            className="shrink-0 font-medium tabular-nums hover:underline"
                        >
                            #{ticket.number}
                        </Link>
                        <span className="flex min-w-0 shrink-0 items-center gap-2">
                            <PlayerAvatar name={name} uuid={ticket.contact_uuid} discordOnly={isDiscordOnly(ticket)} />
                            <span className="truncate">{name}</span>
                        </span>
                        {meta && <span className="truncate text-xs text-muted-foreground">{meta}</span>}
                    </>
                }
                subject={
                    approval ? (
                        <span title={approval.url}>
                            Frost wants to send a link: {approval.url.replace(/^https?:\/\//, "") || hostOf(approval)}
                        </span>
                    ) : (
                        excerpt(ticketTitle(ticket).text)
                    )
                }
                line={line}
            />
            <div className="flex shrink-0 flex-col items-end gap-1.5">
                {!approval && (
                    <span
                        className={cn(
                            "text-sm tabular-nums",
                            tone === "overdue" && "font-medium text-destructive",
                            tone === "warn" && "text-amber-700 dark:text-amber-400",
                        )}
                        title={`Waiting since ${clockInline(since_)}`}
                    >
                        {waitText(waited)}
                    </span>
                )}
                {approval ? (
                    <LinkApprovalActions approval={approval} size="xs" className="justify-end" />
                ) : (
                    <div className="flex flex-wrap justify-end gap-1.5">
                        <Button variant="outline" size="xs" asChild>
                            <Link to="/support/tickets/$ticketId" params={{ ticketId: ticket.id }}>
                                Open
                            </Link>
                        </Button>
                        {reason === "flagged" && (
                            <Button variant="outline" size="xs" asChild>
                                <Link to="/support/tickets" search={{ tab: "review" }}>
                                    Review
                                </Link>
                            </Button>
                        )}
                        {reason === "draft_ready" && (
                            <Button variant="outline" size="xs" asChild>
                                <Link to="/support/tickets/$ticketId" params={{ ticketId: ticket.id }}>
                                    Review draft
                                </Link>
                            </Button>
                        )}
                        {access.manage && canClaim(ticket) && (
                            <Button variant="outline" size="xs" disabled={claim.isPending} onClick={onClaim}>
                                {claim.isPending ? <Spinner className="size-3" /> : <Hand />}
                                Claim
                            </Button>
                        )}
                    </div>
                )}
            </div>
        </>
    );
}

function text(value: unknown): string | null {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    return null;
}

function isoText(value: unknown): string | null {
    const raw = text(value);
    if (!raw || Number.isNaN(new Date(raw).getTime())) return null;
    return clock(raw);
}

function alertSummary(data: Record<string, unknown>): string | null {
    return text(data.summary) ?? text(data.message) ?? text(data.error);
}

function alertFacts(data: Record<string, unknown>): string[] {
    const facts: string[] = [];
    const bot = text(data.bot_name) ?? text(data.bot);
    if (bot) facts.push(`Bot: ${bot}`);
    const project = text(data.project_name) ?? text(data.project);
    if (project) facts.push(`Project: ${project}`);
    const mod = text(data.mod_id) ?? text(data.mod);
    if (mod) facts.push(`Mod: ${mod}`);
    const version = text(data.version);
    if (version) facts.push(`Version ${version}`);
    const category = text(data.category);
    if (category) facts.push(categoryShort(category));
    const count = text(data.count) ?? text(data.ticket_count);
    if (count) facts.push(`${count} tickets`);
    const failures = text(data.failures);
    if (failures) facts.push(`${failures} failures in a row`);
    const step = text(data.step);
    if (step) facts.push(`Step ${step}`);
    const organization = text(data.organization);
    if (organization) facts.push(`Organization: ${organization}`);
    const issue = text(data.issue_number) ?? text(data.issue);
    if (issue) facts.push(`Issue ${issue.startsWith("#") ? issue : `#${issue}`}`);
    const player = text(data.minecraft_name) ?? text(data.contact_name) ?? text(data.player);
    if (player) facts.push(`Player: ${player}`);
    const sinceAt = isoText(data.since) ?? isoText(data.disconnected_at);
    if (sinceAt) facts.push(`Since ${sinceAt}`);
    const untilAt = isoText(data.until) ?? isoText(data.resumes_at);
    if (untilAt) facts.push(`Until ${untilAt}`);
    return facts;
}

const CAUSES: Record<string, string> = {
    hourly_cap: "hourly cap",
    daily_cap: "daily cap",
    budget: "token budget",
    pacing: "daily pacing",
    key_pool: "key pool empty",
};

function hourMinute(value: string | Date): string {
    return new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

function alertMeta(item: AlertItem, now: number): string {
    const alert = item.alert;
    const data = alert.data ?? {};
    if (alert.kind === "agent_cap_paused") {
        const cause = text(data.cause) ?? "hourly_cap";
        return [CAUSES[cause] ?? cause.replace(/_/g, " "), hourMinute(alert.created_at)].join(" · ");
    }
    if (alert.kind === "incident_candidate") return `from Frost · ${ago(alert.created_at, now)}`;
    return ago(alert.created_at, now);
}

function capSummary(item: AlertItem): string | null {
    const data = item.alert.data ?? {};
    const turns = text(data.turns_last_hour);
    const cap = text(data.cap);
    if (!turns || !cap) return null;
    const resumes = new Date(item.alert.created_at);
    resumes.setMinutes(0, 0, 0);
    resumes.setHours(resumes.getHours() + 1);
    return `${turns} of ${cap} turns this hour. New tickets go Up for grabs until ${hourMinute(resumes)}.`;
}

function alertLine(item: AlertItem): { icon: ReactNode; text: string } | null {
    const kind = item.alert.kind;
    const data = item.alert.data ?? {};
    const detail = text(data.detail) ?? text(data.reason);
    if (kind === "agent_cap_paused") {
        const handed = Number(data.handed_off);
        if (Number.isFinite(handed) && data.handed_off !== undefined) {
            return { icon: <Bot />, text: `${handed} ${handed === 1 ? "ticket" : "tickets"} handed off so far` };
        }
        return detail ? { icon: <Bot />, text: detail } : null;
    }
    if (detail) return { icon: kind === "incident_candidate" ? <CircleDot /> : <TriangleAlert />, text: detail };
    const facts = alertFacts(data);
    return facts.length ? { icon: null, text: facts.join(" · ") } : null;
}

function bandOf(value: unknown): Band | null {
    return typeof value === "string" && (BANDS as string[]).includes(value) ? (value as Band) : null;
}

const SCORING_PARTS: [string, string][] = [
    ["issue_tracker.weights", "the issue weights"],
    ["issue_tracker.bands", "the bands"],
    ["issue_tracker.labels", "the label map"],
    ["issue_tracker.regression_window_days", "the regression window"],
    ["issue_tracker.reach", "reach by project"],
    ["issue_tracker.ai", "the guesses"],
];

function scoringWho(actor: string | null, key: string | null): string {
    const part = key ? SCORING_PARTS.find(([prefix]) => key === prefix || key.startsWith(`${prefix}.`))?.[1] : null;
    if (!actor) return part ? `Someone changed ${part}` : "Scoring changed";
    return `${actor} changed ${part ?? "scoring"}`;
}

function scoreText(value: number): string {
    return String(Math.round(value * 10) / 10);
}

function IssueAlertFeedItem({ item, now }: { item: AlertItem; now: number }) {
    const issueAccess = useIssueAccess();
    const data = item.alert.data ?? {};
    const kind = text(data.alert) ?? "entered_p0";
    const issueId = text(data.issue_id);
    const repo = text(data.repo);
    const number = text(data.number);
    const ref = repo && number ? `${repo.split("/").pop()} #${number}` : "An issue";
    const band = bandOf(data.band);
    const from = bandOf(data.from);
    const score = typeof data.score === "number" ? data.score : null;
    const previous = typeof data.previous_score === "number" ? data.previous_score : null;
    const hours = typeof data.stale_hours === "number" ? data.stale_hours : null;
    const signal = text(data.signal);
    const meta = `Issue alert · ${ago(item.alert.created_at, now)}`;

    if (kind === "scoring_change") {
        const moved = typeof data.entered_p0 === "number" ? data.entered_p0 : null;
        const key = text(data.settings_key);
        return (
            <>
                <ItemIcon>
                    <SlidersHorizontal />
                </ItemIcon>
                <ItemBody
                    top={
                        <>
                            <span className="font-medium">Scoring change</span>
                            <span className="truncate text-xs text-muted-foreground">
                                {scoringWho(text(data.actor_name), key)} · {ago(item.alert.created_at, now)}
                            </span>
                        </>
                    }
                    subject={moved === null ? "The scoring change moved issues into P0" : `The scoring change moved ${moved} ${moved === 1 ? "issue" : "issues"} into P0`}
                    line={key && <Reason icon={<History />}>{key}</Reason>}
                />
                <Button variant="outline" size="xs" className="shrink-0" asChild>
                    {issueAccess.any ? (
                        <Link to="/issues" search={{ band: "p0" }}>
                            See P0 issues
                        </Link>
                    ) : (
                        <Link to="/issues/scoring">Open scoring</Link>
                    )}
                </Button>
            </>
        );
    }

    const stale = kind === "stale_p0";
    const title =
        kind === "band_jump"
            ? `${ref} jumped from ${(from ?? "p3").toUpperCase()} to ${(band ?? "p1").toUpperCase()}`
            : stale
              ? `${ref} has sat at P0${hours !== null ? ` for ${hours} h` : ""}`
              : `${ref} entered P0`;
    return (
        <>
            <ItemIcon tone={kind === "entered_p0" ? "danger" : "warn"}>{stale ? <Hourglass /> : <CircleDot />}</ItemIcon>
            <ItemBody
                top={
                    <>
                        <span className="truncate font-medium">{title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{meta}</span>
                    </>
                }
                subject={text(data.title) ?? ""}
                line={
                    <>
                        <BandChip band={band ?? "p0"} />
                        {score !== null && (
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                Score {scoreText(score)}
                                {previous !== null && `, was ${scoreText(previous)}`}
                            </span>
                        )}
                        {stale ? (
                            <Reason icon={<GitPullRequest />}>No open or draft PR, nobody assigned</Reason>
                        ) : (
                            signal && <Reason icon={<TrendingUp />}>{signal}</Reason>
                        )}
                    </>
                }
            />
            {issueId && (
                <Button variant="outline" size="xs" className="shrink-0" asChild>
                    <Link to="/issues" search={{ issue: issueId }}>
                        Open
                    </Link>
                </Button>
            )}
        </>
    );
}

function AlertFeedItem({ item, now }: { item: AlertItem; now: number }) {
    const access = useSupportAccess();
    const kind = item.alert.kind;
    const data = item.alert.data ?? {};
    const summary =
        alertSummary(data) ?? (kind === "agent_cap_paused" ? capSummary(item) : kind === "admin_alert" ? adminAlertText(data) : null);
    const line = alertLine(item);
    const ticketId = text(data.ticket_id);
    const ticketNumber = text(data.number) ?? text(data.ticket_number);
    const incidentId = text(data.incident_id);
    const auditId = kind === "admin_alert" && typeof data.audit_id === "number" ? data.audit_id : null;
    const auditDay = dayKey(new Date(item.alert.created_at));
    const confirm = useSupportMutation<string>(
        (session, id) => supportRequest(session, "POST", `/admin/support/incidents/${id}/overflow/confirm`),
        [["feed"], ["incidents"]],
    );
    const canConfirm = access.admin && kind === "incident_overflow_reconfirm" && incidentId !== null;
    return (
        <>
            <ItemIcon tone="warn">{ALERT_ICONS[kind] ?? <TriangleAlert />}</ItemIcon>
            <ItemBody
                top={
                    <>
                        <span className="font-medium">{alertLabel(kind)}</span>
                        <span className="truncate text-xs text-muted-foreground">{alertMeta(item, now)}</span>
                    </>
                }
                subject={summary ?? (kind === "incident_overflow_reconfirm" && !access.admin ? "Re-confirming needs an admin." : "")}
                line={line && <Reason icon={line.icon}>{line.text}</Reason>}
            />
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                {ticketId && (
                    <Button variant="outline" size="xs" asChild>
                        <Link to="/support/tickets/$ticketId" params={{ ticketId }}>
                            {ticketNumber ? `Open #${ticketNumber}` : "Open ticket"}
                        </Link>
                    </Button>
                )}
                {incidentId && (
                    <Button variant="outline" size="xs" asChild>
                        <Link to="/support/incidents/$incidentId" params={{ incidentId }}>
                            Open incident
                        </Link>
                    </Button>
                )}
                {!incidentId && kind === "incident_candidate" && (
                    <>
                        <Button variant="outline" size="xs" asChild>
                            <Link to="/support/incidents">See tickets</Link>
                        </Button>
                        {access.manage && (
                            <Button size="xs" asChild>
                                <Link to="/support/incidents">
                                    <Siren />
                                    Create incident
                                </Link>
                            </Button>
                        )}
                    </>
                )}
                {(kind === "agent_cap_paused" || kind === "agent_kill_switch" || kind === "agent_pacing_step") && (
                    <Button variant="outline" size="xs" asChild>
                        <Link to="/support/tickets" search={{ tab: "live" }}>
                            Open Live
                        </Link>
                    </Button>
                )}
                {auditId !== null && (
                    <Button variant="outline" size="xs" asChild>
                        <Link
                            to="/audit"
                            search={{ entry: auditId, from: auditDay, to: auditDay, via: VIAS.find((option) => option.value === data.via)?.value }}
                        >
                            View in audit log
                        </Link>
                    </Button>
                )}
                {canConfirm && (
                    <Button
                        size="xs"
                        disabled={confirm.isPending}
                        onClick={() =>
                            confirm.mutate(incidentId, {
                                onSuccess: () => toast.success("Overflow re-confirmed."),
                                onError: (error) => toast.error(errorText(error)),
                            })
                        }
                    >
                        {confirm.isPending ? <Spinner className="size-3" /> : <RefreshCw />}
                        Re-confirm
                    </Button>
                )}
            </div>
        </>
    );
}
