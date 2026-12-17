import { BANDS, SEVERITIES, SORTS, type Band, type IssueFilters, type IssueSort, type IssueSource, type Severity } from "@/lib/issues-api";

export interface IssuesSearch {
    view?: string;
    project?: string;
    repo?: string;
    band?: string;
    severity?: string;
    data_loss?: 1 | 0;
    state?: "open" | "closed" | "all";
    assignee?: string;
    source?: string;
    q?: string;
    sort?: IssueSort;
    issue?: string;
    act?: "severity" | "priority";
    no_open_pr?: 1;
    github?: GithubReturn;
}

export type GithubReturn = "linked" | "failed" | "expired" | "taken";
const GITHUB_RETURNS: GithubReturn[] = ["linked", "failed", "expired", "taken"];

const STATES = ["open", "closed", "all"] as const;
const SOURCES: IssueSource[] = ["support", "external"];

const text = (value: unknown): string | undefined => {
    if (typeof value === "number") return String(value);
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
};

export function splitList(value: string | undefined): string[] {
    return value ? value.split(",").map((part) => part.trim()).filter(Boolean) : [];
}

export function joinList(values: readonly string[]): string | undefined {
    const unique = [...new Set(values.filter(Boolean))];
    return unique.length ? unique.join(",") : undefined;
}

function pick<T extends string>(value: unknown, allowed: readonly T[]): string | undefined {
    if (value === undefined || value === null) return undefined;
    const kept = splitList(text(value)).filter((part): part is T => (allowed as readonly string[]).includes(part));
    return joinList(kept) ?? "";
}

function listParam(value: unknown): string | undefined {
    if (value === undefined || value === null) return undefined;
    return joinList(splitList(text(value))) ?? "";
}

function listOf(value: string | undefined): string[] | undefined {
    return value === undefined ? undefined : splitList(value);
}

export function parseIssuesSearch(search: Record<string, unknown>): IssuesSearch {
    const out: IssuesSearch = {};
    const view = text(search.view);
    if (view) out.view = view;
    const project = listParam(search.project);
    if (project !== undefined) out.project = project;
    const repo = listParam(search.repo);
    if (repo !== undefined) out.repo = repo;
    const band = pick(search.band, BANDS);
    if (band !== undefined) out.band = band;
    const severity = pick(search.severity, SEVERITIES);
    if (severity !== undefined) out.severity = severity;
    if (search.data_loss === 1 || search.data_loss === "1" || search.data_loss === true) out.data_loss = 1;
    else if (search.data_loss === 0 || search.data_loss === "0" || search.data_loss === false) out.data_loss = 0;
    if (search.no_open_pr === 1 || search.no_open_pr === "1" || search.no_open_pr === true) out.no_open_pr = 1;
    const state = text(search.state);
    if (state && (STATES as readonly string[]).includes(state)) out.state = state as IssuesSearch["state"];
    const assignee = listParam(search.assignee);
    if (assignee !== undefined) out.assignee = assignee;
    const source = pick(search.source, SOURCES);
    if (source !== undefined) out.source = source;
    if (search.q !== undefined && search.q !== null) out.q = text(search.q) ?? "";
    const sort = text(search.sort);
    if (sort && (SORTS as readonly string[]).includes(sort)) out.sort = sort as IssueSort;
    const issue = text(search.issue);
    if (issue) out.issue = issue;
    if (issue && (search.act === "severity" || search.act === "priority")) out.act = search.act;
    const github = text(search.github);
    if (github && (GITHUB_RETURNS as string[]).includes(github)) out.github = github as GithubReturn;
    return out;
}

export function filtersOf(search: IssuesSearch): IssueFilters & { view?: string; sort?: IssueSort } {
    return {
        view: search.view,
        project: listOf(search.project),
        repo: listOf(search.repo),
        band: listOf(search.band) as Band[] | undefined,
        severity: listOf(search.severity) as Severity[] | undefined,
        data_loss: search.data_loss === undefined ? undefined : search.data_loss === 1,
        state: search.state,
        assignee: listOf(search.assignee),
        source: listOf(search.source) as IssueSource[] | undefined,
        q: search.q,
        sort: search.sort,
        no_open_pr: search.no_open_pr === 1 || undefined,
    };
}

const FILTER_KEYS = ["project", "repo", "band", "severity", "data_loss", "state", "assignee", "source", "q", "sort", "no_open_pr"];

export function hasExplicitFilters(search: IssuesSearch): boolean {
    return Object.entries(search).some(([key, value]) => FILTER_KEYS.includes(key) && value !== undefined);
}
