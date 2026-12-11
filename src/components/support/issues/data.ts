import { keepPreviousData } from "@tanstack/react-query";
import { CircleCheck, CircleDot, CircleSlash, Copy, FileText } from "lucide-react";
import { SupportError, query, useSupportQuery } from "@/lib/support/api";
import type { AgentMode, Issue, IssueFields, IssueState, NeedsYouItem, Project } from "@/lib/support/types";

export const ISSUE_TABS = [
    { id: "issues", label: "Issues" },
    { id: "needs-you", label: "Needs you" },
] as const;

export type IssuesTab = (typeof ISSUE_TABS)[number]["id"];

export type IssuesView = IssuesTab | "drafts" | "open";

export function parseIssuesTab(value: unknown): IssuesView | undefined {
    if (value === "drafts" || value === "open") return value;
    return ISSUE_TABS.find((tab) => tab.id === value)?.id;
}

export type IssueSort = "tickets" | "newest";

export interface SimilarIssue {
    issue_id: string;
    number: number;
    title: string;
    state: IssueState;
    ticket_count: number;
    note: string | null;
}

export interface Delivery {
    released: boolean;
    told: number;
    total: number;
    note: string | null;
    done_at: string | null;
}

export type IssueRow = Issue & {
    contact_names?: string[];
    possible_duplicate?: SimilarIssue | null;
    similar?: SimilarIssue[];
    delivery?: Delivery | null;
    draft_mode?: Extract<AgentMode, "shadow" | "draft"> | null;
    filed_by?: "agent" | "staff" | null;
};

export type NeedsYouRow = NeedsYouItem & {
    issue?: IssueRow | null;
    suggested_released_at?: string | null;
};

export function atCap(project: Project | undefined): boolean {
    if (!project) return false;
    const cap = project.daily_cap ?? null;
    return cap !== null && cap > 0 && (project.filed_today ?? 0) >= cap;
}

export function shortDay(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function relDay(iso: string | null | undefined, now = Date.now()): string {
    if (!iso) return "";
    const date = new Date(iso);
    const today = new Date(now);
    const yesterday = new Date(now - 86_400_000);
    if (date.toDateString() === today.toDateString()) return "today";
    if (date.toDateString() === yesterday.toDateString()) return "yesterday";
    return `on ${shortDay(iso)}`;
}

export type FieldKey = keyof IssueFields;

export interface FieldError {
    field: FieldKey;
    message: string;
}

export interface DuplicateTarget {
    repo: string;
    number: number;
}

export interface IssueUpdate {
    fields?: IssueFields;
    fixed_in_version?: string;
    mod_id?: string | null;
    duplicate_of?: DuplicateTarget;
}

export interface ShippedBody {
    version?: string;
    mod_id?: string;
}

export interface Unrecorded {
    issueId: string | null;
    number: number | null;
    url: string | null;
}

export const PERSONAL = "This may hold personal data, like a player name, an ID or a server address. Remove it and try again.";

export const FIELD_LABELS: Record<FieldKey, string> = {
    title: "Title",
    summary: "Summary",
    steps: "Steps to reproduce",
    expected: "Expected",
    actual: "Actual",
    versions: "Affected versions",
    logs: "Logs",
    log_attachment_id: "Log",
    problem_areas: "Likely problem areas",
};

export const ISSUE_STATES: Record<IssueState, { label: string; tone: "info" | "success" | "muted" | "warn"; icon: typeof CircleDot }> = {
    draft: { label: "Draft", tone: "warn", icon: FileText },
    open: { label: "Open", tone: "success", icon: CircleDot },
    closed_completed: { label: "Closed as completed", tone: "info", icon: CircleCheck },
    closed_not_planned: { label: "Closed as not planned", tone: "muted", icon: CircleSlash },
    closed_duplicate: { label: "Closed as duplicate", tone: "muted", icon: Copy },
};

export function personalDataError(error: unknown): FieldError | null {
    if (!(error instanceof SupportError) || error.code !== "personal_data") return null;
    const raw = typeof error.body.field === "string" ? error.body.field : null;
    if (!raw || !(raw in FIELD_LABELS)) return null;
    const reason = typeof error.body.reason === "string" && error.body.reason ? error.body.reason : PERSONAL;
    return { field: raw as FieldKey, message: reason };
}

export function unrecorded(error: unknown): Unrecorded | null {
    if (!(error instanceof SupportError) || error.code !== "filed_not_recorded") return null;
    return {
        issueId: typeof error.body.issue_id === "string" ? error.body.issue_id : null,
        number: typeof error.body.number === "number" ? error.body.number : null,
        url: typeof error.body.url === "string" ? error.body.url : null,
    };
}

export function issueName(issue: Pick<Issue, "repo" | "number">): string {
    return issue.number ? `${issue.repo} #${issue.number}` : issue.repo;
}

export function prNumber(url: string | null | undefined): string | null {
    const match = url?.match(/\/pull\/(\d+)/);
    return match ? `#${match[1]}` : null;
}

export function linkedTickets(issue: Issue): { id: string; number: number | null }[] {
    const ids = issue.ticket_ids ?? [];
    const numbers = issue.ticket_numbers ?? [];
    return ids.map((id, index) => ({ id, number: numbers[index] ?? null }));
}

export function ticketCount(issue: Issue | null | undefined): number | null {
    if (!issue) return null;
    if (typeof issue.ticket_count === "number") return issue.ticket_count;
    if (issue.ticket_ids) return issue.ticket_ids.length;
    return null;
}

export function findProject(projects: Project[] | undefined, id: string | null | undefined): Project | undefined {
    if (!id) return undefined;
    return projects?.find((project) => project.id === id);
}

export interface GithubHealth {
    ok: boolean;
    last_success_at: string | null;
}

function readGithub(value: unknown): GithubHealth | null {
    if (!value || typeof value !== "object") return null;
    const raw = (value as { github?: unknown }).github;
    if (!raw || typeof raw !== "object") return null;
    const { ok, last_success_at } = raw as { ok?: unknown; last_success_at?: unknown };
    if (typeof ok !== "boolean") return null;
    return { ok, last_success_at: typeof last_success_at === "string" ? last_success_at : null };
}

function githubIn(data: unknown): GithubHealth[] {
    const found = [readGithub(data), ...(Array.isArray(data) ? data.map(readGithub) : [])];
    return found.filter((health): health is GithubHealth => health !== null);
}

function rowsOf<T>(data: unknown): T[] {
    if (Array.isArray(data)) return data as T[];
    const items = data && typeof data === "object" ? (data as { items?: unknown }).items : undefined;
    return Array.isArray(items) ? (items as T[]) : [];
}

const DRAFT_PARAMS: { state?: IssueState; project?: string } = { state: "draft", project: undefined };

export function useIssues(params: { state?: IssueState; project?: string; q?: string }, enabled = true) {
    return useSupportQuery<IssueRow[]>(["issues", params], enabled ? `/admin/support/issues${query(params)}` : null, {
        staleTime: 30_000,
        placeholderData: params.q ? keepPreviousData : undefined,
        select: (data) => rowsOf<IssueRow>(data),
    });
}

export function useGithubDown(enabled = true): GithubHealth | null {
    const issues = useSupportQuery<unknown>(["issues", DRAFT_PARAMS], enabled ? `/admin/support/issues${query(DRAFT_PARAMS)}` : null, {
        staleTime: 30_000,
        select: githubIn,
    });
    const projects = useSupportQuery<unknown>(["projects"], enabled ? "/admin/support/projects" : null, {
        staleTime: 5 * 60_000,
        select: githubIn,
    });
    const down = [...((issues.data as GithubHealth[] | undefined) ?? []), ...((projects.data as GithubHealth[] | undefined) ?? [])].filter(
        (health) => !health.ok,
    );
    if (down.length === 0) return null;
    const times = down.map((health) => health.last_success_at).filter((at): at is string => !!at);
    const last = times.length ? times.reduce((latest, at) => (new Date(at).getTime() > new Date(latest).getTime() ? at : latest)) : null;
    return { ok: false, last_success_at: last };
}

export function useNeedsYou(enabled = true) {
    return useSupportQuery<NeedsYouRow[]>(["needs-you"], enabled ? "/admin/support/needs-you" : null, {
        staleTime: 30_000,
    });
}

export const ISSUE_INVALIDATE: unknown[][] = [["issues"], ["needs-you"], ["tickets"], ["feed"]];
