import { useInfiniteQuery, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { useMe, useSession, type Session } from "@/lib/session";
import { Perm, has, hasAny } from "@/lib/permissions";
import { SupportError, query, supportKey, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import type { SettingsHistoryRow } from "@/lib/support/types";

export type Band = "p0" | "p1" | "p2" | "p3";
export type Severity = "game_breaking" | "experience_breaking" | "minor" | "unknown";
export type DataLossKind = "worlds" | "purchases" | "configs";
export type IssueKind = "crash" | "bug" | "other";
export type IssueState = "open" | "closed";
export type PrState = "open" | "draft" | "merged" | "closed";
export type IssueSource = "support" | "external";
export type IssueSort = "score" | "newest" | "last_activity" | "oldest";
export type ValueOrigin = "guess" | "override" | "label" | "template" | "steps_section" | "release_window" | "after_fix" | "none";

export const BANDS: Band[] = ["p0", "p1", "p2", "p3"];
export const SEVERITIES: Severity[] = ["game_breaking", "experience_breaking", "minor", "unknown"];
export const DATA_LOSS_KINDS: DataLossKind[] = ["worlds", "purchases", "configs"];
export const SORTS: IssueSort[] = ["score", "newest", "last_activity", "oldest"];

export interface IssueProject {
    id: string;
    slug: string;
    name: string;
}

export interface Provenance {
    origin: ValueOrigin;
    by_name?: string | null;
    at?: string | null;
    detail?: string | null;
}

export interface LinkedPr {
    number: number;
    repo: string;
    title: string;
    url: string;
    state: PrState;
    author: string | null;
}

export interface IssueRow {
    id: string;
    repo: string;
    number: number;
    url: string;
    title: string;
    summary: string | null;
    state: IssueState;
    project: IssueProject | null;
    source: IssueSource;
    score: number | null;
    band: Band | null;
    computed_band: Band | null;
    manual_band: Band | null;
    manual_by_name?: string | null;
    pinned: boolean;
    pinned_at?: string | null;
    severity: Severity;
    severity_origin: ValueOrigin;
    guess_reason?: string | null;
    data_loss_kinds: DataLossKind[];
    kind: IssueKind;
    players_affected: number;
    tickets_7d: number;
    tickets_prev_7d: number;
    assignees: string[];
    assigned?: boolean;
    pr: Pick<LinkedPr, "number" | "state" | "url"> | null;
    created_at: string;
    last_activity_at: string;
    closed_at?: string | null;
    can_manage?: boolean;
    needs_you?: NeedsYouRef[];
}

export interface NeedsYouRef {
    id: string;
    kind: string;
    support_issue_id?: string | null;
}

export interface IssuePage {
    items: IssueRow[];
    next: string | null;
}

export interface BreakdownEntry {
    signal: string;
    input: string | null;
    points: number;
    raw?: number | null;
    weight?: number | null;
    cap?: number | null;
    capped?: boolean;
    source: string | null;
}

export interface LinkedTicketRef {
    id?: string | null;
    number?: number | null;
    link?: "full" | "redacted" | "none";
}

export interface IssueSupport {
    tickets: LinkedTicketRef[] | null;
    ticket_count: number;
    players_affected: number;
    per_day: { day: string; count: number }[];
    incident: { id: string; title: string } | null;
    fixed_in_version: string | null;
    support_issue_id: string | null;
}

export interface IssueGuess {
    status: "ok" | "failed" | "screened";
    summary: string | null;
    severity: Severity | null;
    data_loss_kinds: DataLossKind[];
    reason: string | null;
    guessed_at: string;
}

export interface IssueDetail extends IssueRow {
    body: string | null;
    labels: string[];
    issue_type: string | null;
    updated_at: string;
    previous_refs: string[];
    severity_note?: string | null;
    severity_provenance?: Provenance | null;
    guess?: IssueGuess | null;
    has_repro: { value: boolean; provenance: Provenance };
    regression: { value: boolean; provenance: Provenance };
    breakdown: BreakdownEntry[];
    support: IssueSupport | null;
    prs: LinkedPr[];
    summary_ai?: boolean;
}

export interface IssueEvent {
    id: number | string;
    kind: string;
    actor_name: string | null;
    via?: string | null;
    client_name?: string | null;
    data: Record<string, unknown> | null;
    note: string | null;
    created_at: string;
}

export interface IssueFilters {
    project?: string[];
    repo?: string[];
    band?: Band[];
    severity?: Severity[];
    data_loss?: boolean;
    state?: IssueState | "all";
    assignee?: string[];
    source?: IssueSource[];
    q?: string;
    needs_you?: boolean;
    drafts?: boolean;
    no_open_pr?: boolean;
    my_projects?: boolean;
}

export interface SavedView {
    slug: string;
    name: string;
    built_in: boolean;
    mine: boolean;
    can_edit: boolean;
    filters: IssueFilters;
    sort: IssueSort;
    needs_you_count?: number | null;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface ViewList {
    items: SavedView[];
}

export interface Facets {
    projects: { slug: string; name: string; count: number; mine?: boolean }[];
    repos: { full_name: string; project_slug: string | null; count: number }[];
    assignees: { login: string; count: number }[];
}

export type ReachSource = "oneclient_active" | "polyplus_active" | number;

export interface IssueSettings {
    version: number;
    weights: {
        severity: Record<Severity, number>;
        data_loss: Record<DataLossKind, number>;
        kind: Record<IssueKind, number>;
        players: { per_doubling: number; cap: number };
        tickets_7d: { each: number; cap: number };
        trend: { each: number; cap: number };
        incident: number;
        reach: { per_decade: number; cap: number };
        repro: number;
        regression: number;
        age: { per_30_days: number; cap: number };
        idle: { days_1: number; points_1: number; days_2: number; points_2: number };
    };
    bands: { p0: number; p1: number; p2: number };
    labels: Record<"crash" | "bug" | "other" | "regression" | "repro", string[]>;
    regression_window_days: number;
    reach: Record<string, ReachSource>;
    ai: { enabled: boolean; model: string; daily_cap: number; debounce_minutes: number; ticket_reguess_hours: number };
    sync: { closed_backfill_days: number; rate_floor: number; reconcile_hour_utc: number };
}

export interface GithubLink {
    linked: boolean;
    login: string | null;
    linked_at?: string | null;
    linking_available?: boolean;
    app_suspended?: boolean;
}

export interface IssueAccess {
    any: boolean;
    view: boolean;
    manage: boolean;
    dev: boolean;
    support: boolean;
    admin: boolean;
    readOnly: boolean;
    canSave: boolean;
    asksOnly: boolean;
}

export function issueAccess(permissions: bigint): IssueAccess {
    const view = has(permissions, Perm.VIEW_ISSUES);
    const manage = has(permissions, Perm.MANAGE_ISSUES);
    const dev = has(permissions, Perm.SUPPORT_DEV);
    const support = has(permissions, Perm.VIEW_SUPPORT);
    const any = hasAny(permissions, Perm.VIEW_ISSUES | Perm.SUPPORT_DEV | Perm.VIEW_SUPPORT);
    return {
        any,
        view,
        manage,
        dev,
        support,
        admin: has(permissions, Perm.ADMINISTRATOR),
        readOnly: any && !view && !dev,
        canSave: view || dev,
        asksOnly: !any && has(permissions, Perm.MANAGE_SUPPORT),
    };
}

export function useIssueAccess(): IssueAccess {
    return issueAccess(useMe().data?.permissions ?? 0n);
}

export function canManageIssue(access: IssueAccess, issue: Pick<IssueRow, "can_manage"> | null | undefined): boolean {
    if (!issue || access.readOnly) return false;
    return issue.can_manage ?? access.manage;
}

const list = (values: readonly string[] | undefined) => (values && values.length ? values.join(",") : undefined);

const override = (values: readonly string[] | undefined) => values?.join(",");

export function filterQuery(filters: IssueFilters & { view?: string; sort?: IssueSort; cursor?: string | null }): string {
    const params: Record<string, string | number | undefined> = {
        view: filters.view,
        project: override(filters.project),
        repo: override(filters.repo),
        band: override(filters.band),
        severity: override(filters.severity),
        data_loss: filters.data_loss === undefined ? undefined : filters.data_loss ? 1 : 0,
        state: filters.state,
        assignee: override(filters.assignee),
        source: override(filters.source),
        q: filters.q,
        sort: filters.sort,
        needs_you: filters.needs_you ? 1 : undefined,
        no_open_pr: filters.no_open_pr ? 1 : undefined,
        cursor: filters.cursor ?? undefined,
    };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined) search.set(key, String(value));
    }
    const text = search.toString();
    return text ? `?${text}` : "";
}

export const issuePath = (id: string, part = "") => `/admin/issues/${id}${part}`;

export function useIssues(filters: IssueFilters & { view?: string; sort?: IssueSort; cursor?: string | null }, enabled = true) {
    return useSupportQuery<IssuePage>(["issues", "list", filters], enabled ? `/admin/issues${filterQuery(filters)}` : null, {
        refetchInterval: 60_000,
        refetchOnWindowFocus: true,
    });
}

export function useNextIssues(project?: string[], limit = 5) {
    return useSupportQuery<IssuePage>(["issues", "next", project ?? null, limit], `/admin/issues/next${query({ project: list(project), limit })}`);
}

export function useIssueFacets(state?: IssueState | "all", enabled = true) {
    return useSupportQuery<Facets>(["issues", "facets", state ?? "open"], enabled ? `/admin/issues/facets${query({ state })}` : null, {
        staleTime: 60_000,
    });
}

export function useIssue(id: string | null) {
    return useSupportQuery<IssueDetail>(["issues", "detail", id], id ? issuePath(id) : null, {
        refetchOnWindowFocus: true,
    });
}

export function useIssueByRef(repo: string | null, number: number | null) {
    return useSupportQuery<IssueDetail>(
        ["issues", "by-ref", repo, number],
        repo && number !== null ? `/admin/issues/by-ref/${repo}/${number}` : null,
        { staleTime: 60_000, retry: false },
    );
}

export function useIssueScore(id: string | null) {
    return useSupportQuery<{ score: number | null; band: Band | null; computed_band: Band | null; breakdown: BreakdownEntry[] }>(
        ["issues", "score", id],
        id ? issuePath(id, "/score") : null,
        { staleTime: 30_000 },
    );
}

interface CursorPage<T> {
    items: T[];
    next_cursor?: number | null;
}

function useCursorPages<T>(parts: unknown[], path: string | null) {
    const session = useSession();
    const pages = useInfiniteQuery<CursorPage<T>, Error, InfiniteData<CursorPage<T>>, QueryKey, number | null>({
        queryKey: supportKey(session.env, ...parts),
        queryFn: ({ pageParam }) =>
            supportRequest<CursorPage<T>>(session, "GET", pageParam === null ? path! : `${path}${path!.includes("?") ? "&" : "?"}cursor=${pageParam}`),
        initialPageParam: null,
        getNextPageParam: (last) => last.next_cursor ?? null,
        enabled: path !== null,
        retry: (count, error) => !(error instanceof SupportError && error.status < 500) && count < 2,
    });
    return { pages, items: pages.data?.pages.flatMap((page) => page.items) ?? [] };
}

export function useIssueEvents(id: string | null) {
    return useCursorPages<IssueEvent>(["issues", "events", id], id ? issuePath(id, "/events") : null);
}

export function useIssueViews(enabled = true) {
    return useSupportQuery<ViewList>(["issues", "views"], enabled ? "/admin/issues/views" : null, { staleTime: 30_000 });
}

export function useIssueSettings(enabled = true) {
    return useSupportQuery<IssueSettings>(["issues", "settings"], enabled ? "/admin/issues/settings" : null);
}

export function useIssueSettingsHistory(key?: string) {
    return useCursorPages<SettingsHistoryRow>(["issues", "settings", "history", key ?? null], `/admin/issues/settings/history${query({ key })}`);
}

export function useGithubLink(enabled = true) {
    return useSupportQuery<GithubLink>(["issues", "github"], enabled ? "/admin/issues/me/github" : null, { staleTime: 60_000 });
}

const INVALIDATE_ISSUE = [["issues", "list"], ["issues", "detail"], ["issues", "score"], ["issues", "by-ref"], ["issues", "events"], ["issues", "next"]];

export function setSeverity(session: Session, id: string, body: { severity: Severity; data_loss_kinds: DataLossKind[]; note?: string }) {
    return supportRequest<unknown>(session, "PUT", issuePath(id, "/severity"), body);
}

export function clearSeverity(session: Session, id: string) {
    return supportRequest<unknown>(session, "DELETE", issuePath(id, "/severity"));
}

export function pinIssue(session: Session, id: string, note?: string) {
    return supportRequest<unknown>(session, "PUT", issuePath(id, "/pin"), note ? { note } : {});
}

export function unpinIssue(session: Session, id: string) {
    return supportRequest<unknown>(session, "DELETE", issuePath(id, "/pin"));
}

export function setPriority(session: Session, id: string, band: Band, note?: string) {
    return supportRequest<unknown>(session, "PUT", issuePath(id, "/priority"), note ? { band, note } : { band });
}

export function clearPriority(session: Session, id: string) {
    return supportRequest<unknown>(session, "DELETE", issuePath(id, "/priority"));
}

export function setRepro(session: Session, id: string, value: boolean) {
    return supportRequest<unknown>(session, "PUT", issuePath(id, "/repro"), { has_repro: value });
}

export function clearRepro(session: Session, id: string) {
    return supportRequest<unknown>(session, "DELETE", issuePath(id, "/repro"));
}

export function setRegression(session: Session, id: string, value: boolean) {
    return supportRequest<unknown>(session, "PUT", issuePath(id, "/regression"), { regression: value });
}

export function clearRegression(session: Session, id: string) {
    return supportRequest<unknown>(session, "DELETE", issuePath(id, "/regression"));
}

export function useIssueMutation<V, T = unknown>(run: (session: Session, input: V) => Promise<T>) {
    return useSupportMutation<V, T>(run, INVALIDATE_ISSUE);
}

export function saveView(session: Session, body: { name: string; filters: IssueFilters; sort: IssueSort }) {
    return supportRequest<SavedView>(session, "POST", "/admin/issues/views", body);
}

export function updateView(session: Session, slug: string, body: { name: string; filters: IssueFilters; sort: IssueSort }) {
    return supportRequest<SavedView>(session, "PUT", `/admin/issues/views/${slug}`, body);
}

export function deleteView(session: Session, slug: string) {
    return supportRequest<unknown>(session, "DELETE", `/admin/issues/views/${slug}`);
}

export function useViewMutation<V, T = unknown>(run: (session: Session, input: V) => Promise<T>) {
    return useSupportMutation<V, T>(run, [["issues", "views"], ["issues", "list"]]);
}

export function putIssueSettings(session: Session, settings: Omit<IssueSettings, "version"> & { version?: number }) {
    return supportRequest<IssueSettings>(session, "PUT", "/admin/issues/settings", settings);
}

export function startGithubLink(session: Session) {
    return supportRequest<{ url: string }>(session, "POST", "/admin/issues/me/github/link");
}

export function unlinkGithub(session: Session) {
    return supportRequest<unknown>(session, "DELETE", "/admin/issues/me/github");
}
