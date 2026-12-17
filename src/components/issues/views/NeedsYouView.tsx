import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { CheckCheck, ChevronDown, CircleCheck, Copy, Eraser, Github, Inbox, Rocket, Siren } from "lucide-react";
import { cn } from "@/lib/utils";
import { projectsOf, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { ago } from "@/lib/support/format";
import type { Project } from "@/lib/support/types";
import { useIssueAccess, type IssueFilters, type IssueRow as TrackerIssue, type IssueSort } from "@/lib/issues-api";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState, ErrorNote, QueryState, Spinner } from "@/components/support/shared";
import { AskRow, CountPill, Panel, PanelHead, type AskTone } from "@/components/support/issues/parts";
import { PhoneRow, PhoneTopAction } from "@/components/support/tools/mobile";
import { useProjects } from "@/components/support/ticket/sidebar/common";
import { ShippedDialog, canShip } from "@/components/support/settings/projects/ShippedDialog";
import { AgeTag, Confirmed, IncidentFix, NEEDS_YOU_TITLES, PhoneIncidentFix, closedText, confirmedRows } from "@/components/support/issues/NeedsYouTab";
import { findProject, ticketCount, useIssues, useNeedsYou, type NeedsYouRow } from "@/components/support/issues/data";
import { BandChip, issueRef } from "@/components/issues/parts";
import { splitList, type IssuesSearch } from "@/components/issues/search";
import { NeedsYouSheet } from "@/components/issues/views/NeedsYouSheet";
import { usePagedIssues } from "@/components/issues/list/usePagedIssues";

const TRACKER_FILTERS: IssueFilters & { view: string; sort: IssueSort } = { view: "needs-you", state: "all", sort: "oldest", needs_you: true };

const KIND_LOOK: Record<NeedsYouRow["kind"], { icon: ReactNode; tone: AskTone; action: string }> = {
    fixed_version: { icon: <CircleCheck />, tone: "green", action: "Confirm version" },
    duplicate_of: { icon: <Copy />, tone: "amber", action: "Pick the issue" },
    github_purge: { icon: <Github />, tone: "muted", action: "Review" },
    scan_data_removal: { icon: <Eraser />, tone: "muted", action: "Review" },
    incident_fix: { icon: <Siren />, tone: "amber", action: "Open incident" },
};

const PHONE_TONES: Record<AskTone, string> = {
    green: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    muted: "bg-muted text-muted-foreground",
};

interface Entry {
    item: NeedsYouRow;
    issue: TrackerIssue | undefined;
    project: Project | undefined;
}

function whenText(item: NeedsYouRow): string {
    if (item.kind === "github_purge" || item.kind === "scan_data_removal") return `From a privacy deletion ${ago(item.asked_at)}`;
    if (item.kind === "duplicate_of") return `Closed as a duplicate ${ago(item.issue?.closed_at ?? item.asked_at)}`;
    return closedText(item);
}

function metaText(entry: Entry): string {
    const count = ticketCount(entry.item.issue);
    const tickets = count !== null && entry.item.kind !== "github_purge" ? `${count} linked ${count === 1 ? "ticket" : "tickets"}` : null;
    return [whenText(entry.item), tickets].filter(Boolean).join(" · ");
}

function Subject({ entry }: { entry: Entry }) {
    if (entry.issue) {
        return (
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <BandChip band={entry.issue.band} pinned={entry.issue.pinned} manual={!!entry.issue.manual_band} />
                <span className="font-medium text-foreground">{issueRef(entry.issue)}</span>
                <span className="min-w-0 break-words text-foreground">{entry.issue.title}</span>
            </span>
        );
    }
    const title = entry.item.issue?.title;
    if (!title) return null;
    return (
        <span className="min-w-0 break-words">
            <span className="text-foreground">{title}</span>
            {entry.project && ` · ${entry.project.name}`}
        </span>
    );
}

function matches(entry: Entry, search: IssuesSearch): boolean {
    const projects = splitList(search.project);
    if (projects.length > 0) {
        const slug = entry.issue?.project?.slug ?? entry.project?.slug;
        if (!slug || !projects.includes(slug)) return false;
    }
    const repos = splitList(search.repo);
    if (repos.length > 0) {
        const repo = entry.issue?.repo ?? entry.item.issue?.repo;
        if (!repo || !repos.includes(repo)) return false;
    }
    const q = search.q?.trim().toLowerCase();
    if (q) {
        const text = [entry.issue ? `${issueRef(entry.issue)} ${entry.issue.title} ${entry.issue.summary ?? ""}` : "", entry.item.issue?.title ?? "", NEEDS_YOU_TITLES[entry.item.kind]]
            .join(" ")
            .toLowerCase();
        if (!text.includes(q)) return false;
    }
    return true;
}

function TrackerError({ tracker, className }: { tracker: ReturnType<typeof usePagedIssues>; className?: string }) {
    const first = !!tracker.error;
    const error = tracker.error ?? tracker.nextPageError;
    if (!error) return null;
    const busy = first ? tracker.isRefetching : tracker.isRetryingNextPage;
    return (
        <div className={cn("flex flex-col gap-1.5", className)}>
            <p className="text-xs text-muted-foreground">Some issues didn't load, so their asks show without the issue.</p>
            <div className="flex flex-wrap items-center gap-2">
                <ErrorNote error={error} />
                <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                        if (first) void tracker.refetch();
                        else tracker.retryNextPage();
                    }}
                >
                    {busy && <Spinner />}
                    Try again
                </Button>
            </div>
        </div>
    );
}

function ShipButton({ projects, phone, onPick }: { projects: Project[]; phone?: boolean; onPick: (project: Project) => void }) {
    const button = phone ? (
        <Button variant="ghost" size="icon-sm" aria-label="Shipped now" onClick={projects.length === 1 ? () => onPick(projects[0]) : undefined}>
            <Rocket />
        </Button>
    ) : (
        <Button variant="outline" size="sm" onClick={projects.length === 1 ? () => onPick(projects[0]) : undefined}>
            <Rocket />
            Shipped now
            {projects.length > 1 && <ChevronDown />}
        </Button>
    );
    if (projects.length === 1) return button;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                {projects.map((project) => (
                    <DropdownMenuItem key={project.id} onSelect={() => onPick(project)}>
                        {project.name}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export function ShipNowAction({ phone }: { phone?: boolean }) {
    const access = useSupportAccess();
    const projects = useProjects();
    const shippable = ((projects.data ?? []) as Project[]).filter((item) => canShip(item, access));
    const [shipping, setShipping] = useState<Project | null>(null);
    if (shippable.length === 0) return null;
    const action = (
        <>
            <ShipButton projects={shippable} phone={phone} onPick={setShipping} />
            <ShippedDialog project={shipping} onClose={() => setShipping(null)} />
        </>
    );
    return phone ? <PhoneTopAction>{action}</PhoneTopAction> : action;
}

export function NeedsYouView({ search }: { search: IssuesSearch }) {
    const support = useSupportAccess();
    const issues = useIssueAccess();
    const navigate = useNavigate();
    const mobile = useIsMobile();
    const canAsk = support.view || support.dev || support.admin;
    const needsYou = useNeedsYou(canAsk);
    const tracker = usePagedIssues(TRACKER_FILTERS, canAsk && issues.any);
    const confirmed = useIssues({ state: "closed_completed" }, canAsk && !mobile);
    const confirmedEmpty = !!confirmed.data && !confirmed.error && confirmedRows(confirmed.data).length === 0;
    useEffect(() => {
        if (tracker.nextCursor) tracker.fetchNextPage();
    }, [tracker.nextCursor]);
    const projects = useSupportQuery<Project[]>(["projects"], canAsk ? "/admin/support/projects" : null, {
        staleTime: 5 * 60_000,
        select: projectsOf,
    });
    const [openId, setOpenId] = useState<string | null>(null);

    const entries = useMemo(() => {
        const byItem = new Map<string, TrackerIssue>();
        for (const row of tracker.rows) {
            for (const ref of row.needs_you ?? []) byItem.set(ref.id, row);
        }
        return [...(needsYou.data ?? [])]
            .sort((a, b) => a.asked_at.localeCompare(b.asked_at))
            .map((item) => ({
                item,
                issue: byItem.get(item.id),
                project: findProject(projects.data, item.project_id ?? item.issue?.project_id),
            }));
    }, [needsYou.data, tracker.rows, projects.data]);

    const shown = entries.filter((entry) => matches(entry, search));
    const picked = entries.find((entry) => entry.item.id === openId) ?? null;
    const openIssue = (id: string) => {
        setOpenId(null);
        void navigate({ to: "/issues", search: (prev) => ({ ...prev, issue: id, act: undefined }) });
    };
    const filtered = shown.length < entries.length;

    const noAsks = !canAsk || (!!needsYou.data && !needsYou.error && entries.length === 0);
    const nothing = (
        <EmptyState
            icon={<CheckCheck />}
            title="Nothing needs you"
            description={
                canAsk
                    ? "When an issue in your projects closes, you confirm the fixed version here."
                    : "This view lists asks for project maintainers and admins, like confirming the version a fix shipped in."
            }
        />
    );
    if (noAsks && (mobile || !canAsk || confirmedEmpty)) return nothing;

    const sheet = picked && (
        <NeedsYouSheet
            key={picked.item.id}
            item={picked.item}
            issue={picked.issue}
            project={picked.project}
            admin={support.admin}
            onClose={() => setOpenId(null)}
            onOpenIssue={openIssue}
        />
    );

    const empty = filtered ? "Nothing here matches the filters." : "Nothing needs you.";

    if (mobile) {
        return (
            <>
                <TrackerError tracker={tracker} className="px-3 py-2" />
                <QueryState query={needsYou} what="Needs you" isEmpty={shown.length === 0} empty={empty}>
                    <ul className="flex flex-col">
                        {shown.map((entry) => {
                            if (entry.item.kind === "incident_fix") return <PhoneIncidentFix key={entry.item.id} item={entry.item} />;
                            const look = KIND_LOOK[entry.item.kind];
                            return (
                                <PhoneRow
                                    key={entry.item.id}
                                    onClick={() => setOpenId(entry.item.id)}
                                    lead={<span className={cn("grid size-6 shrink-0 place-items-center rounded-md [&>svg]:size-3.5", PHONE_TONES[look.tone])}>{look.icon}</span>}
                                >
                                    <span className="flex flex-wrap items-center gap-1.5 font-medium">
                                        {NEEDS_YOU_TITLES[entry.item.kind]}
                                        <AgeTag item={entry.item} />
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        <Subject entry={entry} />
                                    </span>
                                    <span className="text-xs text-muted-foreground">{metaText(entry)}</span>
                                </PhoneRow>
                            );
                        })}
                    </ul>
                </QueryState>
                {sheet}
            </>
        );
    }

    return (
        <div className={cn("grid items-start gap-4", !confirmedEmpty && "xl:grid-cols-[minmax(0,1fr)_460px]")}>
            {noAsks ? (
                nothing
            ) : (
                <Panel>
                    <PanelHead icon={<Inbox />} title="Waiting on you" right={needsYou.data ? <CountPill count={entries.length} /> : undefined} />
                    <p className="mt-1 text-xs text-muted-foreground">
                        {filtered ? `${shown.length} of ${entries.length} match the filters. ` : ""}
                        Linked tickets hear nothing until these are answered.
                    </p>
                    <TrackerError tracker={tracker} className="mt-2" />
                    <div className="-mx-4 mt-2 -mb-4">
                        <QueryState query={needsYou} what="Needs you" isEmpty={shown.length === 0} empty={empty}>
                            <ul className="flex flex-col">
                                {shown.map((entry) => {
                                    if (entry.item.kind === "incident_fix") return <IncidentFix key={entry.item.id} item={entry.item} />;
                                    const look = KIND_LOOK[entry.item.kind];
                                    return (
                                        <AskRow
                                            key={entry.item.id}
                                            icon={look.icon}
                                            tone={entry.item.reasked_at && look.tone === "green" ? "amber" : look.tone}
                                            onOpen={() => setOpenId(entry.item.id)}
                                            title={
                                                <>
                                                    {NEEDS_YOU_TITLES[entry.item.kind]}
                                                    <AgeTag item={entry.item} />
                                                </>
                                            }
                                            meta={
                                                <span className="flex flex-col gap-0.5">
                                                    <Subject entry={entry} />
                                                    <span>{metaText(entry)}</span>
                                                </span>
                                            }
                                            actions={
                                                <>
                                                    {entry.issue && (
                                                        <Button size="sm" variant="ghost" onClick={() => openIssue(entry.issue!.id)}>
                                                            Open issue
                                                        </Button>
                                                    )}
                                                    <Button size="sm" variant="outline" onClick={() => setOpenId(entry.item.id)}>
                                                        {look.action}
                                                    </Button>
                                                </>
                                            }
                                        />
                                    );
                                })}
                            </ul>
                        </QueryState>
                    </div>
                    {sheet}
                </Panel>
            )}
            {!confirmedEmpty && <Confirmed issues={confirmed} />}
        </div>
    );
}
