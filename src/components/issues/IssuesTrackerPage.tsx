import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { CircleDot, Ellipsis, Github, Keyboard, ListFilter, Lock, Search, X } from "lucide-react";
import { toast } from "sonner";
import { SupportError, errorText, useInvalidateSupport } from "@/lib/support/api";
import { dialogOpen, isTyping, useShortcut } from "@/lib/support/shortcuts";
import {
    canManageIssue,
    pinIssue,
    unpinIssue,
    useGithubLink,
    useIssueAccess,
    useIssueFacets,
    useIssueMutation,
    type IssueFilters,
    type IssueRow,
    type IssueSort,
} from "@/lib/issues-api";
import { Page, PageHeader } from "@/components/page";
import { EmptyState, ErrorNote, NotBuilt, Spinner } from "@/components/support/shared";
import { AdaptiveDialog, PhoneTopAction } from "@/components/support/tools/mobile";
import { useNow } from "@/components/support/queue/data";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { filtersOf, joinList, splitList, type GithubReturn, type IssuesSearch } from "@/components/issues/search";
import { useActiveView, useMyProjects, viewProjects } from "@/components/issues/views/common";
import { issueRef } from "@/components/issues/parts";
import { IssueDrawer } from "@/components/issues/drawer/IssueDrawer";
import { ViewsMenu } from "@/components/issues/views/ViewsMenu";
import { NeedsYouView, ShipNowAction } from "@/components/issues/views/NeedsYouView";
import { DraftsView } from "@/components/issues/views/DraftsView";
import { GithubAccountCard, GithubCard, GithubPausedBanner } from "@/components/issues/github/GithubCard";
import { usePagedIssues } from "@/components/issues/list/usePagedIssues";
import { IssueCards, IssueTable, type RowContext } from "@/components/issues/list/IssueRows";
import { IssueShortcutList } from "@/components/issues/list/IssueShortcuts";
import {
    IssueFilterChips,
    PhoneFilterSheet,
    SortSelect,
    activeFilterCount,
    type FilterChange,
    type FilterValues,
    type IssueState,
    type ListKey,
} from "@/components/issues/list/IssueFilters";

const LIST_KEYS: ListKey[] = ["project", "repo", "band", "severity", "assignee", "source"];

function useDebounced(value: string, delay: number): string {
    const [settled, setSettled] = useState(value);
    useEffect(() => {
        const timer = window.setTimeout(() => setSettled(value), delay);
        return () => window.clearTimeout(timer);
    }, [value, delay]);
    return settled;
}

function viewValues(view: IssueFilters, mine: readonly string[]): FilterValues {
    return {
        project: viewProjects(view, mine),
        repo: view.repo ?? [],
        band: view.band ?? [],
        severity: view.severity ?? [],
        data_loss: !!view.data_loss,
        state: (view.state as IssueState | undefined) ?? "open",
        assignee: view.assignee ?? [],
        source: view.source ?? [],
    };
}

function effectiveValues(search: IssuesSearch, base: FilterValues): FilterValues {
    const list = (key: ListKey): string[] => (search[key] !== undefined ? splitList(search[key]) : base[key]);
    return {
        project: list("project"),
        repo: list("repo"),
        band: list("band"),
        severity: list("severity"),
        data_loss: search.data_loss !== undefined ? search.data_loss === 1 : base.data_loss,
        state: search.state ?? base.state,
        assignee: list("assignee"),
        source: list("source"),
    };
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((value) => b.includes(value));
}

const GITHUB_RETURN_TEXT: Record<GithubReturn, string> = {
    linked: "GitHub account linked. Issues from private repos you can access show up now.",
    failed: "Couldn't link your GitHub account. Try again.",
    expired: "The GitHub link timed out. Try again.",
    taken: "That GitHub account is already linked to another staff account.",
};

function useGithubReturn(search: IssuesSearch, clear: () => void) {
    const invalidate = useInvalidateSupport();
    const result = search.github;
    useEffect(() => {
        if (!result) return;
        if (result === "linked") {
            toast.success(GITHUB_RETURN_TEXT.linked);
            void invalidate("issues");
        } else {
            toast.error(GITHUB_RETURN_TEXT[result]);
        }
        clear();
    }, [result]);
}

export function IssuesTrackerPage() {
    const search = useSearch({ from: "/issues/" });
    const navigate = useNavigate();
    const access = useIssueAccess();
    const now = useNow();
    const tracker = !access.asksOnly;
    const github = useGithubLink(tracker);
    const active = useActiveView(search, tracker);
    const view = search.view ? active.view : undefined;
    const viewFilters: IssueFilters = view?.filters ?? {};
    const shown: IssuesSearch = tracker || search.view === "drafts" ? search : { view: "needs-you", issue: search.issue, act: search.act, github: search.github };
    const special = shown.view === "needs-you" || shown.view === "drafts";
    const state: IssueState = search.state ?? (viewFilters.state as IssueState | undefined) ?? "open";
    const facets = useIssueFacets(state, tracker);
    const myProjects = useMyProjects(facets.data);
    const mine = useMemo(() => myProjects.map((project) => project.slug), [myProjects]);
    const base = viewValues(viewFilters, mine);
    const values = effectiveValues(search, base);
    const viewSort: IssueSort = view?.sort ?? "score";
    const sort: IssueSort = search.sort ?? viewSort;
    const viewQ = viewFilters.q ?? "";
    const q = search.q ?? viewQ;

    const go = (next: IssuesSearch, replace = true) => void navigate({ to: "/issues", search: next, replace });
    const update = (patch: Partial<IssuesSearch>) => go({ ...search, ...patch });
    const setSort = (value: IssueSort) => update({ sort: value === viewSort ? undefined : value });
    useGithubReturn(search, () => update({ github: undefined }));

    const overrides = (patch: Partial<FilterValues>): Partial<IssuesSearch> => {
        const out: Partial<IssuesSearch> = {};
        for (const key of LIST_KEYS) {
            const next = patch[key];
            if (next === undefined) continue;
            out[key] = sameList(next, base[key]) ? undefined : (joinList(next) ?? "");
        }
        if (patch.data_loss !== undefined) out.data_loss = patch.data_loss === base.data_loss ? undefined : patch.data_loss ? 1 : 0;
        if (patch.state !== undefined) out.state = patch.state === base.state ? undefined : patch.state;
        return out;
    };
    const apply = (patch: Partial<FilterValues>) => update(overrides(patch));
    const clearFilters = (withSearch: boolean) =>
        update({
            ...overrides({ project: [], repo: [], band: [], severity: [], data_loss: false, state: "open", assignee: [], source: [] }),
            ...(withSearch ? { q: viewQ ? "" : undefined } : {}),
        });

    const change: FilterChange = {
        list: (key, list) => apply({ [key]: list }),
        patch: apply,
        dataLoss: (on) => apply({ data_loss: on }),
        state: (value) => apply({ state: value ?? "open" }),
        clearAll: () => clearFilters(false),
    };

    const [text, setText] = useState(q);
    const settled = useDebounced(text, 300);
    const pushed = useRef(q);
    useEffect(() => {
        const next = settled.trim();
        if (next === q) return;
        pushed.current = next;
        update({ q: next === viewQ ? undefined : next });
    }, [settled]);
    useEffect(() => {
        if (q === pushed.current) return;
        pushed.current = q;
        setText(q);
    }, [q]);

    const [phoneSearch, setPhoneSearch] = useState(false);
    const [phoneFilters, setPhoneFilters] = useState(false);
    const [account, setAccount] = useState(false);
    const desktopInput = useRef<HTMLInputElement>(null);
    const phoneInput = useRef<HTMLInputElement>(null);
    const [searchOpens, setSearchOpens] = useState(0);
    useEffect(() => {
        if (searchOpens > 0) phoneInput.current?.focus();
    }, [searchOpens]);
    const focusSearch = () => {
        if (window.matchMedia("(max-width: 767px)").matches) {
            setPhoneSearch(true);
            setSearchOpens((count) => count + 1);
        } else {
            desktopInput.current?.focus();
        }
    };

    const filters = useMemo(() => filtersOf(search), [search]);
    const list = usePagedIssues(filters, !special);
    const rows = list.rows;

    const [selectedId, setSelectedId] = useState<string | null>(null);
    useEffect(() => {
        if (search.issue) setSelectedId(search.issue);
    }, [search.issue]);
    const selectedIndex = rows.findIndex((issue) => issue.id === selectedId);
    const selected = selectedIndex >= 0 ? rows[selectedIndex] : null;
    const listing = !special;
    const canManageSelected = canManageIssue(access, selected);

    const open = (issue: IssueRow) => {
        setSelectedId(issue.id);
        go({ ...search, issue: issue.id, act: undefined }, false);
    };
    const close = () => go({ ...search, issue: undefined, act: undefined });

    const pin = useIssueMutation((s, input: { id: string; pin: boolean }) => (input.pin ? pinIssue(s, input.id) : unpinIssue(s, input.id)));

    const move = (step: number) => {
        if (rows.length === 0) return;
        const next = selectedIndex < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, selectedIndex + step));
        setSelectedId(rows[next].id);
    };
    useShortcut("j", () => move(1), { enabled: listing });
    useShortcut("k", () => move(-1), { enabled: listing });
    useShortcut("/", focusSearch, { enabled: listing });
    useShortcut(
        "o",
        () => {
            if (selected) window.open(selected.url, "_blank", "noopener,noreferrer");
        },
        { enabled: listing && !!selected },
    );
    useShortcut(
        "p",
        () => {
            if (!selected) return;
            const ref = issueRef(selected);
            const pinning = !selected.pinned;
            pin.mutate(
                { id: selected.id, pin: pinning },
                {
                    onSuccess: () => toast.success(pinning ? `Pinned ${ref}.` : `Unpinned ${ref}.`),
                    onError: (error) => toast.error(error instanceof SupportError && error.notBuilt ? "The backend doesn't have this yet." : errorText(error)),
                },
            );
        },
        { enabled: listing && canManageSelected && !pin.isPending },
    );
    useShortcut("s", () => selected && go({ ...search, issue: selected.id, act: "severity" }, false), { enabled: listing && canManageSelected });
    useShortcut("m", () => selected && go({ ...search, issue: selected.id, act: "priority" }, false), { enabled: listing && canManageSelected });
    useShortcut("Escape", close, { enabled: !!search.issue });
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
    }, [listing, selected, search]);
    useEffect(() => {
        if (!selectedId) return;
        const nodes = document.querySelectorAll<HTMLElement>(`[data-issue="${CSS.escape(selectedId)}"]`);
        for (const node of nodes) {
            if (node.offsetParent !== null) node.scrollIntoView({ block: "nearest" });
        }
    }, [selectedId]);

    const context: RowContext = { now, next: search.view === "next", onOpen: open };
    const filterCount = activeFilterCount(values);
    const linked = !!github.data?.linked;
    const showPhoneSearch = listing && (phoneSearch || !!q);

    const searchBox = (ref: RefObject<HTMLInputElement | null>) => (
        <InputGroup className="h-8 rounded-lg md:w-[360px]">
            <InputGroupAddon>
                <Search />
            </InputGroupAddon>
            <InputGroupInput
                ref={ref}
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
                placeholder="Search titles, text, labels or #123"
                aria-label="Search issues"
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
            {tracker && <GithubPausedBanner />}
            <IssueShortcutList canManage={!access.readOnly && (access.manage || access.dev)} />
            {listing && (
                <PhoneTopAction>
                    <Button variant="ghost" size="icon-sm" aria-label="Search issues" onClick={focusSearch}>
                        <Search />
                    </Button>
                    <MoreMenu onAccount={() => setAccount(true)} variant="ghost" />
                </PhoneTopAction>
            )}
            {shown.view === "needs-you" && <ShipNowAction phone />}
            <div className="hidden md:block">
                <PageHeader
                    title="Issues"
                    description="GitHub issues from every Polyfrost repo you can see, most urgent first."
                    actions={
                        <>
                            {shown.view === "needs-you" && <ShipNowAction />}
                            <Button
                                variant="outline"
                                size="icon-sm"
                                aria-label="Keyboard shortcuts"
                                title="Keyboard shortcuts"
                                onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "?" }))}
                            >
                                <Keyboard />
                            </Button>
                            {tracker && <MoreMenu onAccount={() => setAccount(true)} variant="outline" />}
                        </>
                    }
                />
            </div>
            {tracker && <GithubCard />}
            {showPhoneSearch && <div className="border-b px-3 py-3 md:hidden">{searchBox(phoneInput)}</div>}
            <div className="flex items-center gap-3 max-md:border-b max-md:px-3 max-md:py-2.5">
                <div className="min-w-0">
                    <ViewsMenu search={shown} />
                </div>
                {listing && <div className="ml-auto hidden md:block">{searchBox(desktopInput)}</div>}
                {listing && (
                    <Button variant="outline" size="sm" className="ml-auto h-7 shrink-0 gap-1.5 text-[13px] md:hidden" onClick={() => setPhoneFilters(true)}>
                        <ListFilter className="size-3.5" />
                        Filters
                        {filterCount > 0 && <span className="rounded-full bg-primary px-1.5 text-xs leading-4 text-primary-foreground tabular-nums">{filterCount}</span>}
                    </Button>
                )}
            </div>
            {shown.view === "needs-you" ? (
                <NeedsYouView search={shown} />
            ) : shown.view === "drafts" ? (
                <DraftsView search={search} />
            ) : (
                <>
                    <IssueFilterChips
                        values={values}
                        change={change}
                        facets={facets}
                        mine={myProjects}
                        linked={linked}
                        aside={<SortSelect value={sort} onChange={setSort} />}
                    />
                    <PhoneFilterSheet
                        open={phoneFilters}
                        onOpenChange={setPhoneFilters}
                        values={values}
                        change={change}
                        facets={facets}
                        mine={myProjects}
                        linked={linked}
                        sort={sort}
                        onSort={setSort}
                    />
                    {list.isPending ? (
                        <LoadingRows />
                    ) : list.error ? (
                        <div className="max-md:p-3">
                            <ListError error={list.error} />
                        </div>
                    ) : rows.length === 0 ? (
                        <EmptyList q={q} filters={filterCount > 0} state={values.state} onClear={() => clearFilters(true)} />
                    ) : (
                        <>
                            <IssueTable rows={rows} context={context} selectedId={selectedId} openId={search.issue ?? null} />
                            <IssueCards rows={rows} context={context} selectedId={selectedId} />
                            {(list.hasNextPage || list.isFetchingNextPage) && (
                                <div className="flex justify-center max-md:p-3">
                                    <Button variant="outline" size="sm" disabled={list.isFetchingNextPage} onClick={list.fetchNextPage}>
                                        {list.isFetchingNextPage && <Spinner />}
                                        Load more
                                    </Button>
                                </div>
                            )}
                            {list.nextPageError && (
                                <div className="flex flex-wrap items-center gap-2 max-md:px-3">
                                    <ErrorNote error={list.nextPageError} />
                                    <Button variant="outline" size="sm" disabled={list.isRetryingNextPage} onClick={list.retryNextPage}>
                                        {list.isRetryingNextPage && <Spinner />}
                                        Try again
                                    </Button>
                                </div>
                            )}
                        </>
                    )}
                    {(access.readOnly || (!access.manage && !access.dev)) && (
                        <p className="sticky bottom-0 flex items-center gap-1.5 bg-background text-xs text-muted-foreground max-md:px-3 max-md:py-2 md:-mt-1 md:-mb-6 md:pt-1 md:pb-6">
                            <Lock className="size-3 shrink-0" />
                            {access.readOnly ? "Read only. You can open issues and views but not change them." : "Read only. Pinning and changing severity or priority need Manage issues."}
                        </p>
                    )}
                </>
            )}
            {search.issue && <IssueDrawer id={search.issue} act={search.act} onClose={close} />}
            <AdaptiveDialog open={account} onOpenChange={setAccount} title="GitHub account" description="Linking lets you see issues in private repos you can already open on GitHub." width={440}>
                <GithubAccountCard />
            </AdaptiveDialog>
        </Page>
    );
}

function MoreMenu({ onAccount, variant }: { onAccount: () => void; variant: "outline" | "ghost" }) {
    return (
        <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
                <Button variant={variant} size="icon-sm" aria-label="More" className="aria-expanded:bg-muted">
                    <Ellipsis />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[200px]">
                <DropdownMenuItem onSelect={onAccount}>
                    <Github className="text-muted-foreground" />
                    GitHub account
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function ListError({ error }: { error: unknown }) {
    if (error instanceof SupportError && error.notBuilt) return <NotBuilt what="Issues" />;
    return <ErrorNote error={error} />;
}

function LoadingRows() {
    return (
        <div role="status" aria-label="Loading issues" className="md:overflow-hidden md:rounded-xl md:border md:bg-card">
            {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="flex h-[52px] items-center gap-2.5 border-b px-3.5 last:border-b-0 md:px-4">
                    <Skeleton className="h-5 w-9 rounded-md" />
                    <Skeleton className="h-3.5 w-8 rounded-md" />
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

function EmptyList({ q, filters, state, onClear }: { q: string; filters: boolean; state: IssueState; onClear: () => void }) {
    const searched = !!q.trim();
    const filtered = filters || searched;
    const clear = filtered ? (
        <Button variant="outline" size="sm" onClick={onClear}>
            {searched && filters ? "Clear search and filters" : searched ? "Clear search" : "Clear filters"}
        </Button>
    ) : undefined;
    if (searched) {
        return (
            <EmptyState
                icon={<Search />}
                title={`No issues match "${q.trim()}"`}
                description="Search looks at titles, descriptions, labels and summaries. Type #123 or repo#123 to find one issue."
                action={clear}
            />
        );
    }
    if (filtered) return <EmptyState icon={<CircleDot />} title="No issues match these filters" description="Try fewer filters or another view." action={clear} />;
    return (
        <EmptyState
            icon={<CircleDot />}
            title={state === "closed" ? "No closed issues" : "No open issues"}
            description="Issues show here once they sync from GitHub."
        />
    );
}
