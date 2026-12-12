import { useInfiniteQuery, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import { SupportError, query, supportKey, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import type { SupportAccess } from "@/lib/support/access";
import type { IssueState, Project, TicketStatus } from "@/lib/support/types";
import { maintains } from "@/components/support/test-builds/model";

export const CRASH_TABS = [
    { id: "all", label: "All" },
    { id: "none", label: "No issue yet" },
    { id: "linked", label: "Linked" },
    { id: "ignored", label: "Ignored" },
] as const;

export type CrashTab = (typeof CRASH_TABS)[number]["id"];

export function parseCrashTab(value: unknown): CrashTab | undefined {
    return CRASH_TABS.find((tab) => tab.id === value && tab.id !== "all")?.id;
}

export interface CrashIssue {
    id: string;
    repo: string;
    number: number | null;
    title: string;
    state: IssueState;
    url: string | null;
}

export interface CrashVersions {
    project?: Record<string, number>;
    minecraft?: Record<string, number>;
}

export interface Crash {
    fingerprint: string;
    project_id: string | null;
    exception: string;
    top_frame: string | null;
    frames: string[];
    tickets_7d: number;
    tickets_30d: number;
    players: number;
    versions: CrashVersions | null;
    first_seen_at: string;
    last_seen_at: string;
    issue: CrashIssue | null;
    ignored_at: string | null;
    ignored_by?: { id: number; username: string | null } | null;
    tickets_since_ignored?: number;
    came_back?: boolean;
    newest_ticket_id: string | null;
}

export interface CrashCounts {
    all: number;
    no_issue: number;
    linked: number;
    ignored: number;
}

export interface CrashPage {
    items: Crash[];
    next_cursor: string | null;
    counts?: CrashCounts;
}

export interface CrashTicket {
    id: string;
    number: number;
    subject: string;
    status: TicketStatus;
    contact_id: string;
    contact_name: string | null;
    contact_uuid: string | null;
    created_at: string;
}

export interface CrashDetail {
    item: Crash;
    newest_tickets: CrashTicket[];
}

export function tabCount(counts: CrashCounts | undefined, tab: CrashTab): number | undefined {
    if (!counts) return undefined;
    return tab === "none" ? counts.no_issue : counts[tab];
}

export const RETURN_AFTER = 5;

export function shortHash(fingerprint: string): string {
    return fingerprint.slice(0, 8);
}

export function shortException(exception: string): string {
    return exception.slice(exception.lastIndexOf(".") + 1);
}

export function shortFrame(frame: string | null | undefined): string {
    if (!frame) return "";
    const parts = frame.split(".");
    return parts.length > 2 ? parts.slice(-2).join(".") : frame;
}

export function versionCounts(map: Record<string, number> | undefined): [string, number][] {
    if (!map) return [];
    return Object.entries(map)
        .filter((entry): entry is [string, number] => typeof entry[1] === "number")
        .sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0], undefined, { numeric: true }));
}

export function versionLine(map: Record<string, number> | undefined, limit = 2): string {
    return versionCounts(map)
        .slice(0, limit)
        .map(([version]) => version)
        .join(", ");
}

export function issueRef(issue: Pick<CrashIssue, "repo" | "number">): string {
    const name = issue.repo.slice(issue.repo.indexOf("/") + 1);
    return issue.number ? `${name}#${issue.number}` : name;
}

export function canChange(crash: Crash, access: SupportAccess, projects: Project[] | undefined): boolean {
    if (access.manage) return true;
    if (!access.dev || !crash.project_id) return false;
    return maintains(projects?.find((project) => project.id === crash.project_id), access);
}

export function useCrashes(project: string | null, tab: CrashTab) {
    const session = useSession();
    return useInfiniteQuery<CrashPage, Error, InfiniteData<CrashPage>, QueryKey, string | null>({
        queryKey: supportKey(session.env, "crashes", project ?? "__all", tab),
        queryFn: ({ pageParam }) =>
            supportRequest<CrashPage>(
                session,
                "GET",
                `/admin/support/crashes${query({ project, issue: tab === "all" ? undefined : tab, cursor: pageParam })}`,
            ),
        initialPageParam: null,
        getNextPageParam: (last) => last.next_cursor ?? null,
        enabled: true,
        staleTime: 30_000,
        retry: (count, error) => !(error instanceof SupportError && error.status < 500) && count < 2,
    });
}

export function useCrash(fingerprint: string | null | undefined) {
    return useSupportQuery<CrashDetail>(
        ["crashes", "one", fingerprint ?? null],
        fingerprint ? `/admin/support/crashes/${encodeURIComponent(fingerprint)}` : null,
        { staleTime: 30_000 },
    );
}

export function useNewestTicket() {
    const session = useSession();
    const client = useQueryClient();
    return async (fingerprint: string): Promise<string | null> => {
        const detail = await client.fetchQuery({
            queryKey: supportKey(session.env, "crashes", "one", fingerprint),
            queryFn: () => supportRequest<CrashDetail>(session, "GET", `/admin/support/crashes/${encodeURIComponent(fingerprint)}`),
            staleTime: 30_000,
        });
        return detail.newest_tickets[0]?.id ?? null;
    };
}

export function useLinkCrash() {
    return useSupportMutation<{ fingerprint: string; issueId: string }>(
        (session, input) =>
            supportRequest(session, "POST", `/admin/support/crashes/${encodeURIComponent(input.fingerprint)}/link`, { issue_id: input.issueId }),
        [["crashes"]],
    );
}

export function useIgnoreCrash() {
    return useSupportMutation<{ fingerprint: string; ignore: boolean }>(
        (session, input) =>
            supportRequest(session, input.ignore ? "PUT" : "DELETE", `/admin/support/crashes/${encodeURIComponent(input.fingerprint)}/ignore`),
        [["crashes"]],
    );
}
