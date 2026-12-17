import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
    Check,
    ChevronDown,
    Gauge,
    GitMerge,
    GitPullRequest,
    GitPullRequestClosed,
    GitPullRequestDraft,
    Pin,
    PinOff,
    Rocket,
    Send,
    Siren,
    Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { useSupportAccess } from "@/lib/support/access";
import { projectsOf, useSupportQuery } from "@/lib/support/api";
import { ago, clock } from "@/lib/support/format";
import type { Project } from "@/lib/support/types";
import {
    clearPriority,
    clearRegression,
    clearRepro,
    clearSeverity,
    pinIssue,
    setRegression,
    setRepro,
    unpinIssue,
    useIssueMutation,
    type IssueDetail,
    type IssueGuess,
    type LinkedPr,
    type LinkedTicketRef,
    type PrState,
    type Provenance,
} from "@/lib/issues-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErrorNote, Spinner, Tag } from "@/components/support/shared";
import { Block, Fields, Hint, Row } from "@/components/support/ticket/sidebar/common";
import { ItemRow, RING, shortDay } from "@/components/support/ticket/sidebar/ui";
import { maintains } from "@/components/support/test-builds/model";
import { BAND_LABELS, BandChip, DataLossChip, GuessTag, KIND_LABELS, PR_LABELS, SEVERITY_LABELS, issueRef } from "@/components/issues/parts";
import { plural, provenanceText } from "@/components/issues/drawer/text";
import { oneDecimal } from "@/components/issues/drawer/Breakdown";

export type DrawerDialog = "severity" | "priority" | "fix" | "send";

const UNGUESSED: Record<Exclude<IssueGuess["status"], "ok">, string> = {
    screened: "Not guessed: screening flagged the text.",
    failed: "Not guessed: Haiku's last try failed.",
};

function Muted({ children }: { children: ReactNode }) {
    return <span className="min-w-0 text-muted-foreground">{children}</span>;
}

export function SeverityBlock({
    issue,
    canManage,
    dialog,
    onOpen,
}: {
    issue: IssueDetail;
    canManage: boolean;
    dialog: DrawerDialog | null;
    onOpen: (dialog: DrawerDialog) => void;
}) {
    const clear = useIssueMutation((session, id: string) => clearSeverity(session, id));
    const provenance: Provenance = issue.severity_provenance ?? { origin: issue.severity_origin };
    const guess = issue.severity_origin === "guess";
    const override = issue.severity_origin === "override";
    const detail = provenance.detail?.trim() || null;
    const stored = issue.guess ?? null;
    const underneath = stored?.status === "ok" && !guess ? stored : null;

    return (
        <Block title="Severity">
            <Fields>
                <Row label="Severity">
                    <span className={cn(issue.severity === "unknown" && "text-muted-foreground")}>{SEVERITY_LABELS[issue.severity]}</span>
                    {guess && <GuessTag reason={detail} />}
                </Row>
                <Row label="Data loss">
                    {issue.data_loss_kinds.length > 0 ? <DataLossChip kinds={issue.data_loss_kinds} className="max-w-full truncate" /> : <span>None</span>}
                    {guess && issue.data_loss_kinds.length > 0 && <GuessTag reason={detail} />}
                </Row>
                <Row label="Source">
                    <Muted>{provenanceText(provenance)}</Muted>
                </Row>
                {underneath && (
                    <Row label="Haiku guessed">
                        <span className={cn(!underneath.severity && "text-muted-foreground")}>{SEVERITY_LABELS[underneath.severity ?? "unknown"]}</span>
                        <DataLossChip kinds={underneath.data_loss_kinds} className="max-w-full truncate" />
                    </Row>
                )}
            </Fields>
            {guess && detail && <Hint>{detail}</Hint>}
            {override && detail && <Hint>{detail}</Hint>}
            {override && issue.severity_note && <p className="rounded-md border px-2.5 py-1.5 text-xs break-words text-muted-foreground">“{issue.severity_note}”</p>}
            {underneath?.reason && <Hint>Haiku's reason: {underneath.reason}</Hint>}
            {stored && stored.status !== "ok" && <Hint>{UNGUESSED[stored.status]}</Hint>}
            {canManage && (
                <div className="flex flex-wrap gap-1.5">
                    <Button size="xs" variant="outline" className={cn(dialog === "severity" && RING)} onClick={() => onOpen("severity")}>
                        <Gauge />
                        Change severity
                    </Button>
                    {override && (
                        <Button
                            size="xs"
                            variant="outline"
                            disabled={clear.isPending}
                            onClick={() => clear.mutate(issue.id, { onSuccess: () => toast.success("Override cleared. Haiku's guess applies again.") })}
                        >
                            {clear.isPending ? <Spinner /> : <Undo2 />}
                            Clear override
                        </Button>
                    )}
                </div>
            )}
            <ErrorNote error={clear.error} />
        </Block>
    );
}

export function usePinToggle(issue: IssueDetail | undefined) {
    const pin = useIssueMutation((session, input: { id: string; pinned: boolean }) =>
        input.pinned ? unpinIssue(session, input.id) : pinIssue(session, input.id),
    );
    const toggle = () => {
        if (!issue || pin.isPending) return;
        const pinned = issue.pinned;
        pin.mutate({ id: issue.id, pinned }, { onSuccess: () => toast.success(pinned ? `Unpinned ${issueRef(issue)}.` : `Pinned ${issueRef(issue)}.`) });
    };
    return { toggle, pending: pin.isPending, error: pin.error };
}

export function PriorityBlock({
    issue,
    canManage,
    dialog,
    onOpen,
    pin,
}: {
    issue: IssueDetail;
    canManage: boolean;
    dialog: DrawerDialog | null;
    onOpen: (dialog: DrawerDialog) => void;
    pin: ReturnType<typeof usePinToggle>;
}) {
    const clear = useIssueMutation((session, id: string) => clearPriority(session, id));
    const manual = issue.manual_band !== null;
    const closed = issue.state === "closed";
    const sub = [
        manual ? `Set by ${issue.manual_by_name ?? "someone"}` : "Computed",
        manual && issue.computed_band ? `${BAND_LABELS[issue.computed_band]} from the score` : null,
        issue.pinned ? (issue.pinned_at ? `pinned ${ago(issue.pinned_at)}` : "pinned") : null,
    ]
        .filter(Boolean)
        .join(" · ");

    return (
        <section className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 flex-col gap-2 rounded-[10px] border bg-card px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                    <BandChip band={issue.band} pinned={issue.pinned} manual={manual} muted={closed} />
                    <span className={cn("text-[22px] leading-7 font-semibold tabular-nums", closed && "text-muted-foreground")}>
                        {issue.score === null ? "Not scored yet" : oneDecimal(issue.score)}
                    </span>
                    <span className="min-w-0 truncate text-xs text-muted-foreground" title={sub}>
                        {sub}
                    </span>
                </div>
                {canManage && (
                    <div className="flex flex-wrap gap-1.5">
                        <Button size="xs" variant="outline" disabled={pin.pending} onClick={pin.toggle}>
                            {pin.pending ? <Spinner /> : issue.pinned ? <PinOff /> : <Pin />}
                            {issue.pinned ? "Unpin" : "Pin"}
                        </Button>
                        <Button size="xs" variant="outline" className={cn(dialog === "priority" && RING)} onClick={() => onOpen("priority")}>
                            Set priority
                            <ChevronDown />
                        </Button>
                        {manual && (
                            <Button
                                size="xs"
                                variant="outline"
                                disabled={clear.isPending}
                                onClick={() =>
                                    clear.mutate(issue.id, {
                                        onSuccess: () =>
                                            toast.success(issue.computed_band ? `Back to ${BAND_LABELS[issue.computed_band]} from the score.` : "Manual priority cleared."),
                                    })
                                }
                            >
                                {clear.isPending ? <Spinner /> : <Undo2 />}
                                Clear
                            </Button>
                        )}
                    </div>
                )}
            </div>
            {closed && <Hint>Closed issues keep the score and band they had when they closed.</Hint>}
            <ErrorNote error={pin.error} />
            <ErrorNote error={clear.error} />
        </section>
    );
}

function SignalRow({
    label,
    value,
    provenance,
    canManage,
    onSet,
    onClear,
    pending,
}: {
    label: string;
    value: boolean;
    provenance: Provenance;
    canManage: boolean;
    onSet: (value: boolean) => void;
    onClear: () => void;
    pending: boolean;
}) {
    const override = provenance.origin === "override";
    return (
        <Row label={label}>
            <span className={cn(!value && "text-muted-foreground")}>{value ? "Yes" : "No"}</span>
            <Muted>{provenanceText(provenance)}</Muted>
            {canManage && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button size="icon-xs" variant="ghost" className="ml-auto" aria-label={`Change ${label}`} disabled={pending}>
                            {pending ? <Spinner className="size-3" /> : <ChevronDown />}
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem onSelect={() => onSet(true)}>
                            Set to yes
                            {override && value && <Check className="ml-auto" />}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onSet(false)}>
                            Set to no
                            {override && !value && <Check className="ml-auto" />}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem disabled={!override} onSelect={onClear}>
                            Clear override
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </Row>
    );
}

export function SignalsBlock({ issue, canManage }: { issue: IssueDetail; canManage: boolean }) {
    const repro = useIssueMutation((session, input: { id: string; value: boolean | null }) =>
        input.value === null ? clearRepro(session, input.id) : setRepro(session, input.id, input.value),
    );
    const regression = useIssueMutation((session, input: { id: string; value: boolean | null }) =>
        input.value === null ? clearRegression(session, input.id) : setRegression(session, input.id, input.value),
    );
    const done = (what: string, value: boolean | null) => () =>
        toast.success(value === null ? `${what} override cleared.` : `${what} set to ${value ? "yes" : "no"}.`);

    return (
        <Block title="Signals">
            <Fields>
                <SignalRow
                    label="Has repro"
                    value={issue.has_repro.value}
                    provenance={issue.has_repro.provenance}
                    canManage={canManage}
                    pending={repro.isPending}
                    onSet={(value) => repro.mutate({ id: issue.id, value }, { onSuccess: done("Has repro", value) })}
                    onClear={() => repro.mutate({ id: issue.id, value: null }, { onSuccess: done("Has repro", null) })}
                />
                <SignalRow
                    label="Regression"
                    value={issue.regression.value}
                    provenance={issue.regression.provenance}
                    canManage={canManage}
                    pending={regression.isPending}
                    onSet={(value) => regression.mutate({ id: issue.id, value }, { onSuccess: done("Regression", value) })}
                    onClear={() => regression.mutate({ id: issue.id, value: null }, { onSuccess: done("Regression", null) })}
                />
            </Fields>
            {canManage && <Hint>Changes here stay in the tracker. GitHub labels aren't touched.</Hint>}
            <ErrorNote error={repro.error} />
            <ErrorNote error={regression.error} />
        </Block>
    );
}

function TicketChip({ ticket }: { ticket: LinkedTicketRef }) {
    const label = ticket.number !== null && ticket.number !== undefined ? `#${ticket.number}` : "Ticket";
    const linked = (ticket.link === "full" || ticket.link === "redacted") && ticket.id;
    const classes =
        "inline-flex h-[22px] shrink-0 items-center rounded-[6px] border px-2 text-xs tabular-nums whitespace-nowrap text-foreground";
    if (linked) {
        return (
            <Link
                to="/support/tickets/$ticketId"
                params={{ ticketId: ticket.id! }}
                className={cn(classes, "hover:bg-muted")}
                title={ticket.link === "redacted" ? "Opens the redacted view" : undefined}
            >
                {label}
            </Link>
        );
    }
    return <span className={cn(classes, "text-muted-foreground")}>{label}</span>;
}

function DayStrip({ days }: { days: { day: string; count: number }[] }) {
    const [hover, setHover] = useState<number | null>(null);
    const top = Math.max(1, ...days.map((row) => row.count));
    const total = days.reduce((sum, row) => sum + row.count, 0);
    const label = (row: { day: string; count: number }) =>
        `${new Date(`${row.day.slice(0, 10)}T12:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}: ${plural(row.count, "ticket")}`;
    const shown = hover !== null ? days[hover] : null;
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <div
                role="img"
                aria-label={`Tickets per day for the last ${days.length} days, ${plural(total, "ticket")} in all`}
                className="flex h-10 items-end gap-[2px]"
                onMouseLeave={() => setHover(null)}
            >
                {days.map((row, index) => (
                    <span
                        key={row.day}
                        title={label(row)}
                        onMouseEnter={() => setHover(index)}
                        className="flex h-full min-w-0 flex-1 items-end"
                    >
                        <span
                            className={cn(
                                "block w-full rounded-t-[2px]",
                                row.count === 0 ? "bg-muted" : "bg-primary",
                                hover !== null && hover !== index && row.count > 0 && "bg-[color-mix(in_oklab,var(--primary)_55%,var(--background))]",
                            )}
                            style={{ height: row.count === 0 ? 2 : `${Math.max(8, (row.count / top) * 100)}%` }}
                        />
                    </span>
                ))}
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                <span>{days.length ? shortDay(`${days[0].day.slice(0, 10)}T12:00`) : ""}</span>
                <span className="text-foreground">{shown ? label(shown) : `${plural(total, "ticket")} in ${days.length} days`}</span>
                <span>{days.length ? shortDay(`${days[days.length - 1].day.slice(0, 10)}T12:00`) : ""}</span>
            </div>
        </div>
    );
}

export function useCanFixVersion(issue: IssueDetail): boolean {
    const access = useSupportAccess();
    const confirmed = !!issue.support?.support_issue_id && !!issue.support.fixed_in_version;
    const projects = useSupportQuery<Project[]>(["projects"], confirmed && !access.manage && access.dev ? "/admin/support/projects" : null, {
        staleTime: 5 * 60_000,
        select: projectsOf,
    });
    if (!confirmed) return false;
    return access.manage || (access.dev && maintains(projects.data?.find((project) => project.id === issue.project?.id), access));
}

export function SupportBlock({
    issue,
    canFix,
    dialog,
    onOpen,
    canSend = false,
}: {
    issue: IssueDetail;
    canFix: boolean;
    dialog: DrawerDialog | null;
    onOpen: (dialog: DrawerDialog) => void;
    canSend?: boolean;
}) {
    const support = issue.support;
    if (!support) {
        return (
            <Block title="Support">
                <Hint>No linked tickets or incidents.</Hint>
            </Block>
        );
    }
    const tickets = support.tickets;
    const shownTickets = tickets?.filter((ticket) => ticket.number !== null && ticket.number !== undefined) ?? [];
    const extra = Math.max(0, support.ticket_count - shownTickets.length);

    return (
        <Block title="Support">
            <Fields>
                <Row label="Tickets" className={shownTickets.length ? "items-start" : undefined}>
                    {support.ticket_count === 0 ? (
                        <Muted>None linked</Muted>
                    ) : shownTickets.length === 0 ? (
                        <span>{plural(support.ticket_count, "linked ticket")}</span>
                    ) : (
                        <>
                            {shownTickets.map((ticket, index) => (
                                <TicketChip key={ticket.id ?? `${ticket.number}-${index}`} ticket={ticket} />
                            ))}
                            {extra > 0 && <Muted>+{extra} more</Muted>}
                        </>
                    )}
                </Row>
                <Row label="Players">
                    <span className="tabular-nums">{support.players_affected.toLocaleString()}</span>
                    <Muted>affected</Muted>
                </Row>
                <Row label="Incident">
                    {support.incident ? (
                        <Link
                            to="/support/incidents/$incidentId"
                            params={{ incidentId: support.incident.id }}
                            className="flex min-w-0 items-center gap-1.5 font-medium text-primary hover:underline"
                        >
                            <Siren className="size-3.5 shrink-0" />
                            <span className="truncate">{support.incident.title}</span>
                        </Link>
                    ) : (
                        <Muted>None</Muted>
                    )}
                </Row>
                <Row label="Fixed in">{support.fixed_in_version ? <span>{support.fixed_in_version}</span> : <Muted>Not yet</Muted>}</Row>
            </Fields>
            {support.per_day.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-1">
                    <span className="text-xs text-muted-foreground">Tickets per day</span>
                    <DayStrip days={support.per_day} />
                </div>
            )}
            {tickets === null && support.ticket_count > 0 && <Hint>Ticket numbers need View support or a maintainer role on this project.</Hint>}
            {(canFix || canSend) && (
                <div className="flex flex-wrap gap-1.5">
                    {canSend && (
                        <Button size="xs" variant="outline" className={cn(dialog === "send" && RING)} onClick={() => onOpen("send")}>
                            <Send />
                            Send to linked tickets
                        </Button>
                    )}
                    {canFix && (
                        <Button size="xs" variant="outline" className={cn(dialog === "fix" && RING)} onClick={() => onOpen("fix")}>
                            <Rocket />
                            Change fix version
                        </Button>
                    )}
                </div>
            )}
        </Block>
    );
}

const PR_ICONS: Record<PrState, { icon: typeof GitPullRequest; className: string }> = {
    open: { icon: GitPullRequest, className: "text-emerald-600 dark:text-emerald-400" },
    draft: { icon: GitPullRequestDraft, className: "text-muted-foreground" },
    merged: { icon: GitMerge, className: "text-violet-600 dark:text-violet-400" },
    closed: { icon: GitPullRequestClosed, className: "text-destructive" },
};

export function PrsBlock({ issue }: { issue: IssueDetail }) {
    if (issue.prs.length === 0) return null;
    return (
        <Block title="Pull requests">
            <div className="flex flex-col gap-2.5">
                {issue.prs.map((pr: LinkedPr) => {
                    const state = PR_ICONS[pr.state] ?? PR_ICONS.open;
                    const Icon = state.icon;
                    const ref = pr.repo === issue.repo ? `#${pr.number}` : `${issueRef(pr)}`;
                    return (
                        <ItemRow
                            key={`${pr.repo}-${pr.number}`}
                            icon={<Icon className={state.className} />}
                            title={
                                <a href={pr.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                                    {ref} {pr.title}
                                </a>
                            }
                            sub={[PR_LABELS[pr.state], pr.author ? `by ${pr.author}` : null].filter(Boolean).join(" · ")}
                        />
                    );
                })}
            </div>
        </Block>
    );
}

function When({ iso }: { iso: string | null | undefined }) {
    if (!iso) return <Muted>Unknown</Muted>;
    return (
        <>
            <span>{clock(iso)}</span>
            <Muted>{ago(iso)}</Muted>
        </>
    );
}

export function DetailsBlock({ issue }: { issue: IssueDetail }) {
    const type = issue.issue_type && issue.issue_type.toLowerCase() !== KIND_LABELS[issue.kind].toLowerCase() ? `${KIND_LABELS[issue.kind]}, GitHub type ${issue.issue_type}` : KIND_LABELS[issue.kind];
    return (
        <Block title="Details">
            <Fields>
                <Row label="Project">{issue.project ? <span className="truncate">{issue.project.name}</span> : <Muted>No project</Muted>}</Row>
                <Row label="Source">
                    <span>{issue.source === "support" ? "Filed or linked by support" : "Opened on GitHub"}</span>
                </Row>
                <Row label="Type">
                    <span>{type}</span>
                </Row>
                <Row label="Labels" className={issue.labels.length ? "items-start" : undefined}>
                    {issue.labels.length ? (
                        issue.labels.map((label) => (
                            <Tag key={label} tone="outline" className="max-w-full truncate">
                                {label}
                            </Tag>
                        ))
                    ) : (
                        <Muted>None</Muted>
                    )}
                </Row>
                <Row label="Assignees">{issue.assignees.length ? <span className="break-words">{issue.assignees.join(", ")}</span> : <Muted>Nobody</Muted>}</Row>
                <Row label="Created">
                    <When iso={issue.created_at} />
                </Row>
                <Row label="Updated">
                    <When iso={issue.updated_at} />
                </Row>
                <Row label="Last activity">
                    <When iso={issue.last_activity_at} />
                </Row>
                {issue.closed_at && (
                    <Row label="Closed">
                        <When iso={issue.closed_at} />
                    </Row>
                )}
                {issue.previous_refs.length > 0 && (
                    <Row label="Was" className="items-start">
                        <span className="flex min-w-0 flex-col">
                            {issue.previous_refs.map((ref) => (
                                <span key={ref} className="break-words">
                                    {ref}
                                </span>
                            ))}
                        </span>
                    </Row>
                )}
            </Fields>
        </Block>
    );
}
