import { useState } from "react";
import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { adminRequest } from "@/lib/store-api";
import type { Session } from "@/lib/session";

export type Via = "panel" | "mcp" | "api";
export type Outcome = "ok" | "failed" | "denied";
export type ConfirmedBy = "elicitation" | "code";
export type SignInMode = "read_only" | "full";

export interface AuditTarget {
    kind: string;
    id: string;
    label: string | null;
}

export interface AuditPerson {
    uuid: string;
    username: string | null;
}

export interface AuditEvent {
    id: number;
    actor_uuid: string | null;
    actor_username: string | null;
    api_token_id: number | null;
    api_token_label: string | null;
    via: Via;
    client_name: string | null;
    client_version: string | null;
    tool: string | null;
    operation_id: string | null;
    action: string | null;
    method: string;
    route: string;
    target: unknown;
    targets: AuditTarget[];
    input: unknown;
    status: number;
    outcome: Outcome;
    confirmed_by: ConfirmedBy | null;
    impersonation_id: string | null;
    impersonating: AuditPerson | null;
    created_at: string;
}

export type AccessScope = "impersonation" | "message_history" | "report";

export interface AccessEvent {
    id: number;
    actor_uuid: string | null;
    actor_username: string | null;
    api_token_id: number | null;
    api_token_label: string | null;
    via: Via | null;
    action: string;
    scope: AccessScope;
    targets: AuditTarget[];
    reason: string | null;
    mode: SignInMode | null;
    full_reason: string | null;
    impersonation_id: string | null;
    expires_at: string | null;
    ended_at: string | null;
    ended_by: AuditPerson | null;
    active: boolean;
    outcome: Outcome;
    created_at: string;
}

export type AuditRow = ({ kind: "audit" } & AuditEvent) | ({ kind: "access" } & AccessEvent);

export interface AuditFilters {
    actor?: string;
    via?: Via;
    route?: string;
    target?: string;
    outcome?: Outcome;
    tool?: string;
    from?: string;
    to?: string;
    impersonation?: string;
}

export interface MyAuditFilters {
    client?: string;
    tool?: string;
    outcome?: Outcome;
    from?: string;
    to?: string;
}

interface CursorPage<T> {
    items: T[];
    cursor?: string | null;
}

export const VIAS = [
    { value: "panel", label: "Panel" },
    { value: "mcp", label: "MCP" },
    { value: "api", label: "API" },
] as const;

export const OUTCOMES = [
    { value: "ok", label: "OK" },
    { value: "failed", label: "Failed" },
    { value: "denied", label: "Denied" },
] as const;

export const TOKEN_PREFIX = "token:";
export const SIGN_IN_LENGTH_MS = 60 * 60_000;
const PAGE_SIZE = 50;

export const viaLabel = (via: Via) => VIAS.find((option) => option.value === via)?.label ?? via;

export const isUuidLike = (value: string) => /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(value);

const pad = (value: number) => String(value).padStart(2, "0");

export const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function daysAgo(days: number): string {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return dayKey(date);
}

function startOf(day: string, offsetDays = 0): string | undefined {
    const [year, month, date] = day.split("-").map(Number);
    if (!year || !month || !date) return undefined;
    return new Date(year, month - 1, date + offsetDays).toISOString();
}

export const rangeStart = (from: string | undefined) => (from ? startOf(from) : undefined);
export const rangeEnd = (to: string | undefined) => (to ? startOf(to, 1) : undefined);

function withRange(params: URLSearchParams, from: string | undefined, to: string | undefined) {
    const start = rangeStart(from);
    const end = rangeEnd(to);
    if (start) params.set("from", start);
    if (end) params.set("to", end);
}

export function auditPath(filters: AuditFilters): string {
    const params = new URLSearchParams();
    for (const key of ["actor", "via", "route", "target", "outcome", "tool", "impersonation"] as const) {
        const value = filters[key];
        if (value) params.set(key, value);
    }
    withRange(params, filters.from, filters.to);
    const query = params.toString();
    return `/v1/admin/audit${query && `?${query}`}`;
}

export function myAuditPath(filters: MyAuditFilters): string {
    const params = new URLSearchParams();
    for (const key of ["client", "tool", "outcome"] as const) {
        const value = filters[key];
        if (value) params.set(key, value);
    }
    withRange(params, filters.from, filters.to);
    const query = params.toString();
    return `/v1/admin/audit/mine${query && `?${query}`}`;
}

export function useCursorPages<T>(session: Session, key: readonly unknown[], path: string | null) {
    return useInfiniteQuery({
        queryKey: [...key, session.env, path],
        queryFn: ({ pageParam }) =>
            adminRequest(
                session,
                "GET",
                `${path}${path!.includes("?") ? "&" : "?"}limit=${PAGE_SIZE}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
            ) as Promise<CursorPage<T>>,
        initialPageParam: "",
        getNextPageParam: (last) => last.cursor ?? undefined,
        enabled: path !== null,
        retry: false,
    });
}

export function useAuditRows(session: Session, path: string | null) {
    const list = useCursorPages<AuditRow>(session, ["audit"], path);
    return {
        rows: list.data?.pages.flatMap((page) => page.items) ?? [],
        isPending: path !== null && list.isPending,
        error: list.error,
        hasMore: !!list.hasNextPage,
        loadingMore: list.isFetchingNextPage,
        loadMore: () => void list.fetchNextPage(),
        retry: () => void list.refetch(),
        retrying: list.isFetching && !list.isFetchingNextPage,
    };
}

export function useAuditEvent(session: Session, id: number | undefined) {
    return useQuery({
        queryKey: ["audit", "event", session.env, id],
        queryFn: async () => ({ ...((await adminRequest(session, "GET", `/v1/admin/audit/events/${id}`)) as AuditEvent), kind: "audit" as const }),
        enabled: id !== undefined,
        retry: false,
        staleTime: 60_000,
    });
}

export function useMergedAuditRows(session: Session, paths: string[]) {
    const [cursors, setCursors] = useState<Record<string, string[]>>({});
    const requests = paths.flatMap((path) => ["", ...(cursors[path] ?? [])].map((cursor) => ({ path, cursor })));
    const results = useQueries({
        queries: requests.map(({ path, cursor }) => ({
            queryKey: ["audit", "merged", session.env, path, cursor],
            queryFn: () =>
                adminRequest(session, "GET", `${path}${path.includes("?") ? "&" : "?"}limit=${PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`) as Promise<
                    CursorPage<AuditRow>
                >,
            enabled: true,
            retry: false,
        })),
    });
    const loaded = new Map<string, AuditRow>();
    const next = new Map<string, string>();
    let cutoff = -Infinity;
    for (const path of paths) {
        const mine = requests.map((request, index) => ({ request, result: results[index] })).filter(({ request }) => request.path === path);
        const last = mine[mine.length - 1]?.result.data;
        const items = mine.flatMap(({ result }) => result.data?.items ?? []);
        for (const item of items) loaded.set(rowKey(item), item);
        const waiting = mine.length > 1 && !last;
        if (last?.cursor || waiting) {
            if (last?.cursor) next.set(path, last.cursor);
            const oldest = items.reduce((min, item) => Math.min(min, new Date(item.created_at).getTime()), Infinity);
            if (oldest !== Infinity) cutoff = Math.max(cutoff, oldest);
        }
    }
    const rows = [...loaded.values()]
        .filter((row) => new Date(row.created_at).getTime() >= cutoff)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const firsts = results.filter((_, index) => requests[index].cursor === "");
    const fetchingMore = results.some((result, index) => requests[index].cursor !== "" && result.isFetching);
    return {
        rows,
        isPending: firsts.some((result) => result.isPending),
        error: results.find((result) => result.error)?.error ?? null,
        hasMore: next.size > 0,
        loadingMore: fetchingMore,
        loadMore: () => {
            if (fetchingMore) return;
            setCursors((current) => {
                const updated = { ...current };
                for (const [path, cursor] of next) updated[path] = [...(current[path] ?? []), cursor];
                return updated;
            });
        },
        retry: () => results.forEach((result) => result.error && void result.refetch()),
        retrying: results.some((result, index) => requests[index].cursor === "" && result.isFetching),
    };
}

export const rowKey = (row: AuditRow) => `${row.kind}${row.id}`;

export const PLAYER_KIND = "player";

const KIND_NOUNS: Record<string, string> = { api_token: "Token", token: "Token" };

const OAUTH_NOUNS: Record<string, string> = { grant: "MCP client", request: "MCP client request" };

export function targetText(target: AuditTarget, route?: string): string {
    if (target.label) return target.label;
    if (route?.includes("/oauth/") && OAUTH_NOUNS[target.kind]) return OAUTH_NOUNS[target.kind];
    if (target.kind === "ticket" || target.kind === "report") return `#${target.id}`;
    const noun = KIND_NOUNS[target.kind] ?? target.kind.replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
    return `${noun} ${target.id}`;
}

export function typedTarget(kind: string, id: string | number): string {
    return `${kind}:${id}`;
}

export function actionLabel(event: Pick<AuditEvent, "action" | "tool" | "method" | "route">): string {
    return event.action ?? event.tool ?? `${event.method} ${event.route}`;
}

export function clientLabel(event: AuditEvent): string {
    if (event.client_name) return event.client_name;
    if (event.via === "api") return "API";
    if (event.via === "mcp") return "MCP";
    return "Panel";
}

export function shortTime(iso: string) {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function dayLabel(iso: string) {
    const date = new Date(iso);
    if (date.toDateString() === new Date().toDateString()) return "Today";
    return date.toLocaleDateString([], { month: "short", day: "numeric", ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
}

export function adminAlertText(data: Record<string, unknown>): string {
    const text = (key: string) => (typeof data[key] === "string" && data[key] ? (data[key] as string) : undefined);
    const count = (key: string) => (typeof data[key] === "number" ? (data[key] as number) : 0);
    const who = text("actor_name") ?? (data.api_token_id != null ? "An API token" : "Someone");
    const player = text("player_name") ?? "a player";
    const role = text("role");
    let what: string;
    switch (text("action")) {
        case "impersonation": {
            const mode = text("mode") === "full" ? " with changes allowed" : text("mode") === "read_only" ? " to look only" : "";
            const reason = text("reason");
            what = `${who} signed in as ${player}${mode}.${reason ? ` Reason: ${reason}` : ""}`;
            break;
        }
        case "role_given":
            what = `${who} gave ${player} the ${role ?? "a"} role.`;
            break;
        case "role_powered": {
            const members = count("members");
            what = `${who} gave the ${role ?? "a"} role admin-level permissions. It has ${members} ${members === 1 ? "member" : "members"}.`;
            break;
        }
        case "api_token":
            what = `${who} created an API token with wide permissions${text("label") ? `: ${text("label")}` : ""}.`;
            break;
        case "settings":
            what = `${who} changed server settings.`;
            break;
        case "bulk_revoke":
            what = `${who} removed ${count("grants")} cosmetics from ${count("players")} players.`;
            break;
        case "full_access":
            what = `${who} gave ${text("client") ?? "an MCP client"} full access again.`;
            break;
        default:
            what = `${who} made a change that needs a look.`;
    }
    if (text("via") === "mcp") return `${what} Sent through ${text("client_name") ?? "an MCP client"}.`;
    return what;
}
