import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
    Bot,
    Check,
    CircleAlert,
    Clock,
    EyeOff,
    Hand,
    Inbox,
    Keyboard,
    Link2,
    Lock,
    Radio,
    RefreshCw,
    Search,
    WifiOff,
    X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SupportError, errorText, query, useSupportQuery } from "@/lib/support/api";
import { useMyStatus, useSupportAccess, type SupportAccess } from "@/lib/support/access";
import { resolutionLabel } from "@/lib/support/copy";
import { useSupportStream } from "@/lib/support/events";
import { seconds, clockInline } from "@/lib/support/format";
import { dialogOpen, isTyping, useShortcut } from "@/lib/support/shortcuts";
import { useTopBarItems } from "@/lib/support/crumbs";
import type { LinkApproval, Page as ListPage, SupportStats, TicketSummary } from "@/lib/support/types";
import { Page, PageHeader } from "@/components/page";
import { EmptyState, ErrorNote, NotBuilt, Spinner, Tag } from "@/components/support/shared";
import { ReviewQueue } from "@/components/support/review/ReviewQueue";
import { isAway } from "@/components/support/me/AwayCard";
import { reviewCount, type ReviewsResponse } from "@/components/support/review/types";
import { ReviewSamplingNote } from "@/components/support/review/ReviewQueue";
import { LinkApprovalDetails, useLinkDecision } from "@/components/support/feed/LinkApproval";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
    MAX_CLAIMS,
    canClaim,
    canWhisper,
    claimError,
    claimLost,
    countsTowardCap,
    flatten,
    isAgentWorking,
    isClaimLimit,
    isPaused,
    lastActivity,
    releaseAt,
    spanUntil,
    startOfTodayUtc,
    time,
    useActiveIncidents,
    useAgentLimits,
    useClaim,
    useNow,
    useProjectNames,
    useResolveSolved,
    useTicketList,
    useWhisper,
    waitingSince,
    type ListParams,
    type QueueTicket,
} from "@/components/support/queue/data";
import { QueueFilters } from "@/components/support/queue/Filters";
import { QueueList, QueueTable, type RowContext } from "@/components/support/queue/TicketRows";
import { TAB_LABELS, parseShows, rememberQueueSearch, type AgentShow, type QueueSearch, type QueueTab } from "@/components/support/queue/search";

const OPEN_WORK = "open,pending,on_hold";
const COUNTED: QueueTab[] = ["live", "up_for_grabs", "review", "mine", "escalated", "open", "pending", "on_hold"];
const RELEASE_WARNED = "support.queue.release-warned";

function visibleTabs(access: SupportAccess): QueueTab[] {
    if (access.devOnly) return ["escalated", "watching", "all"];
    const tabs: QueueTab[] = ["live", "up_for_grabs", "review"];
    if (access.manage) tabs.push("mine");
    tabs.push("watching", "escalated", "open", "pending", "on_hold", "resolved", "all");
    return tabs;
}

export function paramsFor(tab: QueueTab, search: QueueSearch): ListParams | null {
    const filters: ListParams = {
        category: search.category,
        project: search.project,
        incident: search.incident,
        assignee: search.assignee,
        tag: search.tag,
        exclude_tags: search.exclude_tags,
        source: search.source,
        language: search.language,
        q: search.q?.trim() || undefined,
    };
    switch (tab) {
        case "review":
            return null;
        case "live":
            return { ownership: "agent", status: OPEN_WORK, ...filters };
        case "up_for_grabs":
            return { ownership: "up_for_grabs", status: OPEN_WORK, ...filters };
        case "mine":
            return { ownership: "mine", status: OPEN_WORK, ...filters };
        case "watching":
            return { watching: "true", ...filters };
        case "escalated":
            return { ownership: "escalated", status: OPEN_WORK, sort: "escalated", ...filters };
        case "open":
        case "pending":
        case "on_hold":
        case "resolved":
            return { status: tab, ownership: search.ownership, ...filters };
        default:
            return { ownership: search.ownership, ...filters };
    }
}

const UP_FOR_GRABS: ListParams = { ownership: "up_for_grabs", status: OPEN_WORK };
const MINE_OPEN: ListParams = { ownership: "mine", status: "open" };

function hideIncidentTickets<T extends TicketSummary>(rows: T[], activeIds: Set<string> | null): T[] {
    return rows.filter((ticket) => !ticket.incident_id || (activeIds !== null && !activeIds.has(ticket.incident_id)));
}

function matchesShows(ticket: TicketSummary, shows: AgentShow[], now: number): boolean {
    if (shows.length === 0) return true;
    return (
        (shows.includes("working") && isAgentWorking(ticket)) ||
        (shows.includes("paused") && isPaused(ticket, now)) ||
        (shows.includes("draft") && !!ticket.draft_ready)
    );
}

function sortRows<T extends TicketSummary>(tab: QueueTab, stale: boolean, rows: T[], now: number): T[] {
    const sorted = [...rows];
    if (stale) {
        sorted.sort(
            (a, b) =>
                time(a.owner_last_reply_at ?? a.owned_at ?? a.created_at) - time(b.owner_last_reply_at ?? b.owned_at ?? b.created_at),
        );
        return sorted;
    }
    if (tab === "live") sorted.sort((a, b) => time(lastActivity(b)) - time(lastActivity(a)));
    if (tab === "up_for_grabs") sorted.sort((a, b) => time(waitingSince(a)) - time(waitingSince(b)));
    if (tab === "escalated") sorted.sort((a, b) => time(a.escalated_at) - time(b.escalated_at));
    if (tab === "mine") {
        const key = (ticket: TicketSummary) => {
            const at = releaseAt(ticket, now);
            if (at) return time(at);
            const rank = ticket.status === "pending" ? 3 : ticket.status === "on_hold" ? 2 : 1;
            return Number.MAX_SAFE_INTEGER - rank;
        };
        sorted.sort((a, b) => key(a) - key(b));
    }
    return sorted;
}

function asList<T>(data: T[] | ListPage<T> | undefined): T[] {
    if (!data) return [];
    return Array.isArray(data) ? data : data.items;
}

function useDebounced(value: string, delay: number): string {
    const [settled, setSettled] = useState(value);
    useEffect(() => {
        const timer = window.setTimeout(() => setSettled(value), delay);
        return () => window.clearTimeout(timer);
    }, [value, delay]);
    return settled;
}

function countText(rows: number, more: boolean): string {
    return more ? `${rows}+` : String(rows);
}

function useTabCounts(staff: boolean, manage: boolean, activeIds: Set<string> | null) {
    const live = useTicketList(paramsFor("live", {})!, staff);
    const upForGrabs = useTicketList(UP_FOR_GRABS, staff);
    const mine = useTicketList(paramsFor("mine", {})!, staff && manage);
    const escalated = useTicketList(paramsFor("escalated", {})!, staff);
    const open = useTicketList(paramsFor("open", {})!, staff);
    const pending = useTicketList(paramsFor("pending", {})!, staff);
    const onHold = useTicketList(paramsFor("on_hold", {})!, staff);
    const reviews = useSupportQuery<ReviewsResponse>(["reviews", "open", "__all"], `/admin/support/reviews${query({ status: "open" })}`, {
        staleTime: 15_000,
        enabled: staff,
    });
    const lists = { live, mine, escalated, open, pending, on_hold: onHold };
    const counts: Partial<Record<QueueTab, string>> = {};
    for (const [tab, list] of Object.entries(lists)) {
        if (list.data) counts[tab as QueueTab] = countText(flatten(list.data).length, !!list.hasNextPage);
    }
    if (upForGrabs.data) counts.up_for_grabs = countText(hideIncidentTickets(flatten(upForGrabs.data), activeIds).length, !!upForGrabs.hasNextPage);
    if (reviews.data) counts.review = String(reviewCount(reviews.data));
    return { counts, liveRows: live.data ? flatten(live.data) : null };
}

export function QueuePage() {
    const access = useSupportAccess();
    const search = useSearch({ from: "/support/tickets/" });
    useEffect(() => rememberQueueSearch(search), [search]);
    const navigate = useNavigate();
    const now = useNow();
    const stream = useSupportStream();
    const tabs = visibleTabs(access);
    const defaultTab: QueueTab = access.devOnly ? "escalated" : "up_for_grabs";
    const tab: QueueTab = search.tab && tabs.includes(search.tab) ? search.tab : defaultTab;
    const staff = !access.devOnly;
    const ownershipTab = tab === "open" || tab === "pending" || tab === "on_hold" || tab === "resolved" || tab === "all";
    const stale = ownershipTab && search.ownership === "stale";

    const update = (patch: Partial<QueueSearch>) =>
        void navigate({ to: "/support/tickets", search: { ...search, ...patch }, replace: true });

    const [text, setText] = useState(search.q ?? "");
    const [phoneSearch, setPhoneSearch] = useState(false);
    const settled = useDebounced(text, 300);
    const pushed = useRef(search.q ?? "");
    useEffect(() => {
        const next = settled.trim() ? settled : "";
        if (next === (search.q ?? "")) return;
        pushed.current = next;
        update({ q: next || undefined });
    }, [settled]);
    useEffect(() => {
        if ((search.q ?? "") === pushed.current) return;
        pushed.current = search.q ?? "";
        setText(search.q ?? "");
    }, [search.q]);
    const phoneSearchBox = useRef<HTMLDivElement>(null);
    const [searchOpens, setSearchOpens] = useState(0);
    useEffect(() => {
        const open = () => {
            setPhoneSearch(true);
            setSearchOpens((count) => count + 1);
        };
        window.addEventListener("support:queue-search", open);
        return () => window.removeEventListener("support:queue-search", open);
    }, []);
    useEffect(() => {
        if (searchOpens > 0) phoneSearchBox.current?.querySelector("input")?.focus();
    }, [searchOpens]);

    const params = paramsFor(tab, search);
    const list = useTicketList(params ?? {}, params !== null);
    const listError: unknown = list.error;
    const mineOpen = useTicketList(MINE_OPEN, access.manage);
    const { hasNextPage: mineMore, isFetchingNextPage: mineFetching, isFetchNextPageError: mineFailed, fetchNextPage: mineNext } = mineOpen;
    useEffect(() => {
        if (mineMore && !mineFetching && !mineFailed) void mineNext();
    }, [mineMore, mineFetching, mineFailed, mineNext]);
    const { names: projectNames } = useProjectNames();
    const incidents = useActiveIncidents(staff);
    const statsFrom = useMemo(() => startOfTodayUtc(), []);
    const stats = useSupportQuery<SupportStats>(["stats", "today", statsFrom], `/admin/support/stats${query({ from: statsFrom })}`, {
        enabled: access.view,
        staleTime: 60_000,
    });
    const approvals = useSupportQuery<LinkApproval[] | ListPage<LinkApproval>>(
        ["link-approvals", "open"],
        "/admin/support/link-approvals?status=open",
        { enabled: tab === "live" && staff },
    );
    const limits = useAgentLimits(tab === "live" && staff);

    const activeIds = useMemo(
        () => (incidents.incidents ? new Set(incidents.incidents.map((incident) => incident.id)) : null),
        [incidents.incidents],
    );
    const hiddenCount = tab === "up_for_grabs" ? (list.data?.pages[0]?.incident_hidden ?? null) : null;
    const shows = parseShows(search.shows);
    const { counts, liveRows } = useTabCounts(staff, access.manage, activeIds);

    const [lost, setLost] = useState<Map<string, { ticket: QueueTicket; by: string | null }>>(new Map());
    useEffect(() => setLost(new Map()), [tab]);

    const allRows = useMemo(() => flatten(list.data) as QueueTicket[], [list.data]);
    const rows = useMemo(() => {
        let result = allRows;
        if (tab === "up_for_grabs") result = hideIncidentTickets(result, activeIds);
        if (tab === "live") result = result.filter((ticket) => matchesShows(ticket, shows, now));
        const extra = [...lost.values()].map((entry) => entry.ticket).filter((ticket) => !result.some((row) => row.id === ticket.id));
        return sortRows(tab, stale, result.concat(extra), now);
    }, [allRows, tab, stale, activeIds, search.shows, now, lost]);

    const statusQuery = useMyStatus();
    const myStatus = statusQuery.data;
    const refetchStatus = statusQuery.refetch;
    const away = access.manage && isAway(myStatus);
    const maxClaims = myStatus?.max_claims ?? MAX_CLAIMS;
    const counted = useMemo(
        () => (mineOpen.data ? flatten(mineOpen.data).filter((ticket) => countsTowardCap(ticket, now)).length : null),
        [mineOpen.data, now],
    );
    useEffect(() => {
        if (mineOpen.dataUpdatedAt > 0) void refetchStatus();
    }, [mineOpen.dataUpdatedAt, refetchStatus]);
    const claims = myStatus?.claims ?? counted;
    const atCap = claims !== null && claims >= maxClaims;

    useReleaseWarning(mineOpen.data && (!mineMore || mineFailed) ? (flatten(mineOpen.data) as QueueTicket[]) : null, now, access);

    const claim = useClaim();
    const resolve = useResolveSolved();
    const [resolving, setResolving] = useState<TicketSummary | null>(null);
    const [whispering, setWhispering] = useState<TicketSummary | null>(null);

    const open = (ticket: TicketSummary) =>
        void navigate({ to: "/support/tickets/$ticketId", params: { ticketId: ticket.id } });

    const onClaim = (ticket: TicketSummary) => {
        if (atCap) {
            capToast(claims ?? maxClaims, maxClaims);
            return;
        }
        claim.mutate(ticket.id, {
            onSuccess: () => toast.success(`You claimed #${ticket.number}.`),
            onError: (error) => {
                const taken = claimLost(error);
                if (taken) {
                    setLost((current) => new Map(current).set(ticket.id, { ticket: ticket as QueueTicket, by: taken.by }));
                    toast(`${taken.by ?? "Someone else"} claimed #${ticket.number} a moment ago`, {
                        description: "It's off your list. Open it to reply as a helper.",
                        icon: <CircleAlert className="size-4 text-destructive" />,
                    });
                    return;
                }
                if (isClaimLimit(error)) {
                    capToast(maxClaims, maxClaims);
                    return;
                }
                toast.error(claimError(error));
            },
        });
    };

    const openApprovals = asList(approvals.data).filter((approval) => approval.status === "open");
    const context: RowContext = {
        tab,
        stale,
        now,
        access,
        projectNames,
        atCap,
        claimingId: claim.isPending ? (claim.variables ?? null) : null,
        lost: new Map([...lost].map(([id, entry]) => [id, entry.by])),
        linkTickets: new Set(openApprovals.map((approval) => approval.ticket_id)),
        away,
        onClaim,
        onResolve: setResolving,
        onOpen: open,
        onWhisper: setWhispering,
    };

    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [reviewDetail, setReviewDetail] = useState(false);
    const selectedIndex = rows.findIndex((ticket) => ticket.id === selectedId);
    const selected = selectedIndex >= 0 ? rows[selectedIndex] : null;
    const listing = tab !== "review";

    const move = (step: number) => {
        if (rows.length === 0) return;
        const next = selectedIndex < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, selectedIndex + step));
        setSelectedId(rows[next].id);
    };
    useShortcut("j", () => move(1), { enabled: listing });
    useShortcut("k", () => move(-1), { enabled: listing });
    useShortcut(
        "c",
        () => {
            if (selected && canClaim(selected)) onClaim(selected);
        },
        { enabled: listing && access.manage && !!selected },
    );
    useShortcut(
        "w",
        () => {
            if (selected && canWhisper(selected)) setWhispering(selected);
        },
        { enabled: listing && access.manage && !!selected },
    );
    useEffect(() => {
        if (!listing || !selected) return;
        const listener = (event: KeyboardEvent) => {
            if (event.key !== "Enter" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
            if (isTyping(event.target) || dialogOpen()) return;
            if (event.target instanceof HTMLElement && event.target.closest("button, a, [role=menuitem], [role=option]")) return;
            event.preventDefault();
            open(selected);
        };
        window.addEventListener("keydown", listener);
        return () => window.removeEventListener("keydown", listener);
    }, [listing, selected]);
    useEffect(() => {
        if (!selectedId) return;
        const nodes = document.querySelectorAll<HTMLElement>(`[data-ticket="${CSS.escape(selectedId)}"]`);
        for (const node of nodes) {
            if (node.offsetParent !== null) node.scrollIntoView({ block: "nearest" });
        }
    }, [selectedId]);

    const wasRetrying = useRef(false);
    useEffect(() => {
        if (stream.state === "retrying") wasRetrying.current = true;
        if (stream.state === "open" && wasRetrying.current) {
            wasRetrying.current = false;
            void list.refetch();
        }
    }, [stream.state]);

    const offline = stream.state === "retrying";
    const tabHref = (id: QueueTab): QueueSearch => ({
        ...search,
        tab: id,
        shows: id === "live" ? search.shows : undefined,
        ownership: id === "open" || id === "pending" || id === "on_hold" || id === "resolved" || id === "all" ? search.ownership : undefined,
    });
    const showSearch = listing && (phoneSearch || !!search.q);
    useTopBarItems(tab === "mine" ? null : { status: false });
    const updated = list.dataUpdatedAt > 0 ? `Last updated ${clockInline(new Date(list.dataUpdatedAt).toISOString())}` : null;

    const searchBox = (
        <InputGroup className="h-8 rounded-lg md:w-[360px]">
            <InputGroupAddon>
                <Search />
            </InputGroupAddon>
            <InputGroupInput
                type="search"
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        setText("");
                        setPhoneSearch(false);
                        event.currentTarget.blur();
                    }
                }}
                placeholder="Search #number, subject, player, UUID or Discord ID"
                aria-label="Search tickets"
            />
            {text && (
                <InputGroupAddon align="inline-end">
                    <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => setText("")}>
                        <X />
                    </InputGroupButton>
                </InputGroupAddon>
            )}
        </InputGroup>
    );

    return (
        <Page className="max-w-none gap-0 p-0 md:gap-4 md:p-6">
            <StreamBanner />
            <div className="hidden md:block">
                <PageHeader
                    title="Support"
                    description={
                        access.devOnly
                            ? "Tickets escalated to your projects and tickets linked to their issues."
                            : "Tickets from Discord, in-game and the launcher. The list updates live."
                    }
                    actions={<HeaderStats access={access} stats={stats.data} claims={claims} maxClaims={maxClaims} atCap={atCap} />}
                />
            </div>
            {tab === "live" && staff && (
                <LiveApprovals query={approvals} items={openApprovals} rows={allRows} now={now} admin={access.admin} manage={access.manage} />
            )}
            {tab === "mine" && atCap && (
                <WarnAlert
                    icon={<Hand />}
                    title={`You hold ${claims} of ${maxClaims} tickets that are waiting on you`}
                    description="Reply to some or release one to claim more. Replying to an up-for-grabs ticket still works and claims it."
                    action={
                        <Button variant="outline" size="sm" asChild>
                            <Link to="/support/tickets" search={tabHref("up_for_grabs")}>
                                Open Up for grabs
                            </Link>
                        </Button>
                    }
                />
            )}
            {showSearch && (
                <div ref={phoneSearchBox} className="border-b px-3 py-3 md:hidden">
                    {searchBox}
                </div>
            )}
            <div className={cn("flex items-center gap-3 max-md:border-b max-md:px-3 max-md:py-2.5", tab === "review" && reviewDetail && "max-md:hidden")}>
                <QueueTabs tabs={tabs} tab={tab} counts={counts} href={tabHref} hot={access.manage} />
                {listing && <div className="ml-auto hidden md:block">{searchBox}</div>}
                {tab === "review" && <div className="ml-auto hidden md:block"><ReviewSamplingNote /></div>}
            </div>
            {tab === "escalated" && <p className="text-xs text-muted-foreground max-md:px-3 max-md:pt-2.5">Open escalations, oldest first.</p>}
            {tab === "review" ? (
                <div className={cn(!reviewDetail && "max-md:p-3")}>
                    <ReviewQueue onDetail={setReviewDetail} />
                </div>
            ) : (
                <>
                    <QueueFilters
                        tab={tab}
                        search={search}
                        onChange={update}
                        rows={allRows}
                        access={access}
                        aside={
                            <FilterAside
                                tab={tab}
                                stale={stale}
                                hiddenCount={hiddenCount}
                                liveCount={counts.live ?? null}
                                turns={limits.data?.turns_this_hour ?? null}
                                turnsCap={limits.data?.caps?.turns_per_hour ?? null}
                            />
                        }
                    />
                    {list.isPending ? (
                        <LoadingRows />
                    ) : list.error ? (
                        <div className="max-md:p-3">
                            <ListError error={list.error} />
                        </div>
                    ) : (
                        <>
                            {rows.length === 0 ? (
                                <EmptyQueue
                                    tab={tab}
                                    stale={stale}
                                    q={search.q}
                                    liveCount={liveRows ? liveRows.length : null}
                                    onSearchAll={() => update({ tab: "all", ownership: undefined })}
                                />
                            ) : (
                                <>
                                    <QueueTable
                                        rows={rows}
                                        context={context}
                                        selectedId={selectedId}
                                        dim={offline}
                                        footer={offline && updated ? <p className="border-t px-4 py-2 text-xs text-muted-foreground">{updated}</p> : null}
                                    />
                                    <QueueList rows={rows} context={context} selectedId={selectedId} dim={offline} />
                                    {offline && updated && <p className="px-3 py-2 text-xs text-muted-foreground md:hidden">{updated}</p>}
                                </>
                            )}
                            {list.hasNextPage && (
                                <div className="flex justify-center max-md:p-3">
                                    <Button variant="outline" size="sm" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                                        {list.isFetchingNextPage && <Spinner />}
                                        Load more
                                    </Button>
                                </div>
                            )}
                            {list.isFetchNextPageError && <ErrorNote error={listError} />}
                        </>
                    )}
                    {!access.manage && staff && (
                        <p className="sticky bottom-0 flex items-center gap-1.5 bg-background text-xs text-muted-foreground max-md:px-3 max-md:py-2 md:-mt-1 md:-mb-6 md:pt-1 md:pb-6">
                            <Lock className="size-3 shrink-0" />
                            Read only. Claiming needs Manage support.
                        </p>
                    )}
                </>
            )}
            <AlertDialog open={resolving !== null} onOpenChange={(value) => !value && setResolving(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Resolve #{resolving?.number}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            The player says it's solved. This resolves the ticket as{" "}
                            {resolutionLabel(resolving?.suggested_resolution ?? "fixed")}.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (!resolving) return;
                                const ticket = resolving;
                                resolve.mutate(
                                    { id: ticket.id, resolution: ticket.suggested_resolution ?? "fixed" },
                                    {
                                        onSuccess: () => toast.success(`#${ticket.number} is resolved.`),
                                        onError: (error) => toast.error(errorText(error)),
                                    },
                                );
                            }}
                        >
                            Resolve
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <WhisperDialog ticket={whispering} onClose={() => setWhispering(null)} />
        </Page>
    );
}

function ListError({ error }: { error: unknown }) {
    if (error instanceof SupportError && error.notBuilt) return <NotBuilt what="Tickets" />;
    return <ErrorNote error={error} />;
}

function capToast(claims: number, max: number) {
    toast(`You're at ${Math.max(claims, max)} of ${max} claims`, {
        description: "Reply to or release one of yours first. You can still reply here without claiming.",
        icon: <Hand className="size-4 text-amber-700 dark:text-amber-400" />,
    });
}

function readWarned(): Set<string> {
    try {
        return new Set(JSON.parse(window.sessionStorage.getItem(RELEASE_WARNED) ?? "[]") as string[]);
    } catch {
        return new Set();
    }
}

function writeWarned(ids: Set<string>) {
    try {
        window.sessionStorage.setItem(RELEASE_WARNED, JSON.stringify([...ids]));
    } catch {
        return;
    }
}

function useReleaseWarning(rows: QueueTicket[] | null, now: number, access: SupportAccess) {
    const navigate = useNavigate();
    useEffect(() => {
        if (!rows || !access.manage) return;
        const warned = readWarned();
        const due = rows
            .map((ticket) => ({ ticket, at: releaseAt(ticket, now) }))
            .filter((entry): entry is { ticket: QueueTicket; at: string } => !!entry.at)
            .map((entry) => ({ ...entry, key: `${entry.ticket.id}:${entry.at}`, left: new Date(entry.at).getTime() - now }))
            .filter((entry) => !warned.has(entry.key) && entry.left > 0 && entry.left <= 6 * 60 * 60_000)
            .sort((a, b) => a.left - b.left);
        if (due.length === 0) return;
        for (const entry of due) warned.add(entry.key);
        writeWarned(warned);
        const icon = <Clock className="size-4 text-amber-700 dark:text-amber-400" />;
        const button = (label: string, go: () => void) => (
            <Button
                variant="outline"
                size="sm"
                className="ml-auto shrink-0 self-center"
                onClick={() => {
                    toast.dismiss(id);
                    go();
                }}
            >
                {label}
            </Button>
        );
        let id: string | number;
        if (due.length === 1) {
            const { ticket, at } = due[0];
            id = toast(`#${ticket.number} goes back to Up for grabs in ${spanUntil(at, now)}`, {
                description: `${ticket.contact_name ?? "The player"} is waiting on you. Reply to keep the ticket.`,
                icon,
                duration: 15_000,
                action: button("Open", () => void navigate({ to: "/support/tickets/$ticketId", params: { ticketId: ticket.id } })),
            });
            return;
        }
        const numbers = due.map((entry) => `#${entry.ticket.number}`);
        const listed = numbers.length > 4 ? `${numbers.slice(0, 4).join(", ")} and ${numbers.length - 4} more` : numbers.join(", ");
        id = toast(`${due.length} of your tickets go back to Up for grabs soon`, {
            description: `${listed}. The first one goes in ${spanUntil(due[0].at, now)}. Reply to keep them.`,
            icon,
            duration: 15_000,
            action: button("Open Mine", () => void navigate({ to: "/support/tickets", search: { tab: "mine" } })),
        });
    }, [rows, now, access.manage]);
}

function QueueTabs({
    tabs,
    tab,
    counts,
    href,
    hot: claimable,
}: {
    tabs: QueueTab[];
    tab: QueueTab;
    counts: Partial<Record<QueueTab, string>>;
    href: (id: QueueTab) => QueueSearch;
    hot: boolean;
}) {
    return (
        <nav aria-label="Queues" className="-my-1 min-w-0 overflow-x-auto py-1 max-md:-mx-3 max-md:px-3">
            <div className="hidden h-8 w-max items-center rounded-lg bg-muted p-[3px] text-muted-foreground md:inline-flex">
                {tabs.map((id) => {
                    const on = id === tab;
                    const count = COUNTED.includes(id) ? (counts[id] ?? null) : null;
                    const hot = claimable && id === "up_for_grabs" && count !== null && count !== "0";
                    return (
                        <Link
                            key={id}
                            to="/support/tickets"
                            search={href(id)}
                            replace
                            aria-current={on ? "page" : undefined}
                            className={cn(
                                "inline-flex h-full shrink-0 items-center gap-1.5 rounded-md border border-transparent px-2.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                                on ? "bg-background text-foreground shadow-sm dark:border-input dark:bg-input/30 dark:shadow-none" : "hover:text-foreground",
                            )}
                        >
                            {TAB_LABELS[id]}
                            {count !== null && (
                                <span
                                    className={cn(
                                        "text-xs tabular-nums",
                                        hot ? "rounded-full bg-primary px-1.5 leading-4 text-primary-foreground" : on ? "text-foreground" : "text-muted-foreground",
                                    )}
                                >
                                    {count}
                                </span>
                            )}
                        </Link>
                    );
                })}
            </div>
            <div className="flex w-max gap-1.5 md:hidden">
                {tabs.map((id) => {
                    const on = id === tab;
                    const count = COUNTED.includes(id) ? (counts[id] ?? null) : null;
                    return (
                        <Link
                            key={id}
                            to="/support/tickets"
                            search={href(id)}
                            replace
                            aria-current={on ? "page" : undefined}
                            className={cn(
                                "inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[13px] font-medium whitespace-nowrap",
                                on ? "border-transparent bg-primary text-primary-foreground" : "border-border text-foreground",
                            )}
                        >
                            {TAB_LABELS[id]}
                            {count !== null && <span className="tabular-nums opacity-70">{count}</span>}
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}

function HeaderStats({
    access,
    stats,
    claims,
    maxClaims,
    atCap,
}: {
    access: SupportAccess;
    stats: SupportStats | undefined;
    claims: number | null;
    maxClaims: number;
    atCap: boolean;
}) {
    const median = stats?.first_reply_secs.median;
    return (
        <>
            {stats && (
                <Tag tone="outline" icon={<Clock />} title="Median time to the first reply on tickets opened today">
                    {median === null || median === undefined ? "No first replies today" : `First reply ${seconds(median)} today`}
                </Tag>
            )}
            {access.manage && claims !== null && (
                <Tag
                    icon={<Hand />}
                    tone={atCap ? "amber" : "gray"}
                    title="Open tickets you claimed. Pending, on hold, snoozed and escalated tickets don't count."
                >
                    {claims} of {maxClaims} claims
                </Tag>
            )}
            <Button
                variant="outline"
                size="icon-sm"
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts"
                onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "?" }))}
            >
                <Keyboard />
            </Button>
        </>
    );
}

function StreamBanner() {
    const stream = useSupportStream();
    const retrying = stream.state === "retrying";
    const now = useNow(1000, retrying);
    if (!retrying) return null;
    const left = stream.retryAt ? Math.max(0, Math.ceil((stream.retryAt - now) / 1000)) : 0;
    return (
        <div
            role="status"
            className="flex items-center gap-2 border-b bg-destructive/12 px-4 py-2 text-[13px] text-destructive md:-mx-6 md:-mt-6"
        >
            <WifiOff className="size-4 shrink-0" />
            <span className="min-w-0 text-foreground">
                Live updates stopped. {left > 0 ? `Reconnecting in ${left} s.` : "Reconnecting."} The list may be out of date.
            </span>
            <Button variant="outline" size="xs" className="ml-auto shrink-0 text-destructive" onClick={stream.retryNow}>
                <RefreshCw />
                Retry now
            </Button>
        </div>
    );
}

function WarnAlert({ icon, title, description, action }: { icon: ReactNode; title: ReactNode; description: ReactNode; action?: ReactNode }) {
    return (
        <div className="grid grid-cols-[auto_1fr_auto] items-start gap-x-2 rounded-lg border border-amber-500/35 bg-[color-mix(in_oklab,var(--color-amber-500)_8%,var(--card))] px-2.5 py-2 text-sm max-md:m-3">
            <span className="mt-0.5 text-amber-700 dark:text-amber-400 [&_svg]:size-4">{icon}</span>
            <div className="min-w-0 font-medium">{title}</div>
            <div className="row-span-2 flex flex-wrap items-center gap-1.5 self-center max-md:col-start-2 max-md:row-span-1 max-md:row-start-3 max-md:mt-2">{action}</div>
            <div className="col-start-2 text-[13px] text-muted-foreground">{description}</div>
        </div>
    );
}

function leftText(expires: string, now: number): string {
    const secs = Math.max(0, Math.floor((new Date(expires).getTime() - now) / 1000));
    return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}

function LiveApprovals({
    query: approvals,
    items,
    rows,
    now,
    admin,
    manage,
}: {
    query: { error: unknown; isPending: boolean };
    items: LinkApproval[];
    rows: TicketSummary[];
    now: number;
    admin: boolean;
    manage: boolean;
}) {
    const tick = useNow(1000, items.length > 0);
    const decide = useLinkDecision();
    if (approvals.error instanceof SupportError && approvals.error.notBuilt) return <NotBuilt what="Link approvals" />;
    if (approvals.error) return <ErrorNote error={approvals.error} />;
    if (items.length === 0) return null;
    const run = (approval: LinkApproval, decision: "approve" | "deny" | "always_allow") =>
        decide.mutate(
            { id: approval.id, decision },
            {
                onSuccess: () =>
                    toast.success(decision === "deny" ? "Denied. The reply is rewritten, or goes out without the link." : "Approved. Frost sends the reply with the link."),
                onError: (error) => toast.error(errorText(error)),
            },
        );
    return (
        <div className="flex flex-col gap-2">
            {items.map((approval) => {
                const ticket = rows.find((row) => row.id === approval.ticket_id);
                const number = approval.ticket_number ?? ticket?.number;
                const player = ticket?.contact_name ? `${ticket.contact_name}'s` : "the player's";
                const busy = decide.isPending && decide.variables?.id === approval.id;
                return (
                    <WarnAlert
                        key={approval.id}
                        icon={<Link2 />}
                        title={
                            <>
                                {number !== undefined && <>#{number} · </>}Frost wants to send a link:{" "}
                                <span className="font-mono text-[13px] font-normal break-all">{approval.url.replace(/^https?:\/\//, "")}</span>
                            </>
                        }
                        description={
                            <>
                                It's not on the allowlist, so Frost holds {player} reply. {leftText(approval.expires_at, Math.max(now, tick))} left. With
                                no answer, the reply is rewritten, or goes out without the link.
                                <LinkApprovalDetails approval={approval} className="mt-1.5" />
                            </>
                        }
                        action={
                            manage ? (
                                <>
                                    <Button variant="outline" size="sm" disabled={busy} onClick={() => run(approval, "deny")}>
                                        Deny
                                    </Button>
                                    {!approval.shared_host && (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={!admin || busy}
                                            title={admin ? undefined : "Admins only"}
                                            onClick={() => run(approval, "always_allow")}
                                        >
                                            <Lock />
                                            Always allow this site
                                        </Button>
                                    )}
                                    <Button size="sm" disabled={busy} onClick={() => run(approval, "approve")}>
                                        {busy ? <Spinner className="size-3.5" /> : <Check />}
                                        Approve
                                    </Button>
                                </>
                            ) : (
                                <span className="text-xs text-muted-foreground">Approving links needs Manage support.</span>
                            )
                        }
                    />
                );
            })}
        </div>
    );
}

function FilterAside({
    tab,
    stale,
    hiddenCount,
    liveCount,
    turns,
    turnsCap,
}: {
    tab: QueueTab;
    stale: boolean;
    hiddenCount: number | null;
    liveCount: string | null;
    turns: number | null;
    turnsCap: number | null;
}) {
    if (stale) return "Assigned tickets never auto-release. Owners away stay here until reassigned.";
    if (tab === "up_for_grabs" && hiddenCount !== null && hiddenCount > 0) {
        return (
            <>
                <EyeOff />
                {hiddenCount === 1 ? "1 ticket in an active incident is hidden" : `${hiddenCount} tickets in active incidents are hidden`}
            </>
        );
    }
    if (tab === "live" && liveCount !== null) {
        return (
            <>
                <Bot />
                Frost: {liveCount} {liveCount === "1" ? "ticket" : "tickets"}
                {turns !== null && turnsCap !== null ? ` · ${turns} turns this hour of ${turnsCap}` : ""}
            </>
        );
    }
    if (tab === "mine") return "Pending, on hold, snoozed and escalated tickets don't count toward the cap";
    return null;
}

function LoadingRows() {
    return (
        <div role="status" aria-label="Loading tickets" className="md:overflow-hidden md:rounded-xl md:border md:bg-card">
            {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="flex h-[52px] items-center gap-2.5 border-b px-3.5 last:border-b-0 md:px-4">
                    <Skeleton className="h-3.5 w-11 rounded-md" />
                    <Skeleton className="size-5 rounded-md" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <Skeleton className="h-3 w-[70%] rounded-md" />
                        <Skeleton className="h-2.5 w-[45%] rounded-md" />
                    </div>
                    <Skeleton className="h-6 w-14 rounded-md" />
                </div>
            ))}
        </div>
    );
}

function EmptyQueue({
    tab,
    stale,
    q,
    liveCount,
    onSearchAll,
}: {
    tab: QueueTab;
    stale: boolean;
    q: string | undefined;
    liveCount: number | null;
    onSearchAll: () => void;
}) {
    if (q?.trim()) {
        return (
            <EmptyState
                icon={<Search />}
                title={`No tickets in ${TAB_LABELS[tab]} match "${q.trim()}"`}
                description="Search looks at numbers, player names, UUIDs, Discord IDs and subjects. It doesn't search message text."
                action={
                    tab !== "all" || stale ? (
                        <Button variant="outline" size="sm" onClick={onSearchAll}>
                            Search all tickets
                        </Button>
                    ) : undefined
                }
            />
        );
    }
    if (tab === "up_for_grabs") {
        return (
            <EmptyState
                icon={<Inbox />}
                title="Nothing up for grabs"
                description={
                    liveCount
                        ? `Frost is handling ${liveCount} ${liveCount === 1 ? "ticket" : "tickets"}. You can watch them in Live.`
                        : "Frost is handling the rest. You can watch them in Live."
                }
                action={
                    <Button variant="outline" size="sm" asChild>
                        <Link to="/support/tickets" search={{ tab: "live" }}>
                            <Radio />
                            Open Live
                        </Link>
                    </Button>
                }
            />
        );
    }
    if (stale) return <EmptyState icon={<Inbox />} title="Nothing is stale" description="Every assigned ticket has a recent owner reply." />;
    const text: Partial<Record<QueueTab, [string, string]>> = {
        live: ["Frost has no tickets right now", "New tickets show here while Frost works on them."],
        mine: ["You don't hold any tickets", "Claim one from Up for grabs to start."],
        watching: ["You aren't watching any tickets", "Press Watch on a ticket to keep it in this list."],
        escalated: ["No open escalations", "Tickets waiting on a developer show here."],
    };
    const [title, description] = text[tab] ?? ["No tickets here", ""];
    return <EmptyState icon={<Inbox />} title={title} description={description || undefined} />;
}

function WhisperDialog({ ticket, onClose }: { ticket: TicketSummary | null; onClose: () => void }) {
    const [content, setContent] = useState("");
    const whisper = useWhisper();
    useEffect(() => setContent(""), [ticket?.id]);
    const send = () => {
        if (!ticket || !content.trim()) return;
        whisper.mutate(
            { id: ticket.id, content: content.trim() },
            {
                onSuccess: () => {
                    toast.success(
                        ticket.ownership === "agent"
                            ? `Whisper sent. Frost starts a turn on #${ticket.number}.`
                            : `Whisper sent. Frost answers in an internal note on #${ticket.number}.`,
                    );
                    onClose();
                },
                onError: (error) => toast.error(errorText(error)),
            },
        );
    };
    return (
        <Dialog open={ticket !== null} onOpenChange={(value) => !value && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Whisper to Frost on #{ticket?.number}</DialogTitle>
                    <DialogDescription>
                        {ticket && ticket.ownership !== "agent"
                            ? "Frost answers in an internal note. The player sees nothing."
                            : "Only staff and Frost see it. It starts a turn right away."}
                    </DialogDescription>
                </DialogHeader>
                <Textarea
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key !== "Enter" || event.shiftKey || event.altKey) return;
                        event.preventDefault();
                        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                        send();
                    }}
                    placeholder={ticket && ticket.ownership !== "agent" ? "Ask Frost about this ticket." : "Tell Frost what to do next."}
                    className="min-h-24"
                    autoFocus
                />
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button variant="secondary" disabled={!content.trim() || whisper.isPending} onClick={send}>
                        {whisper.isPending && <Spinner />}
                        Whisper
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
