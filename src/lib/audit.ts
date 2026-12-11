import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { adminRequest } from "@/lib/store-api";
import type { Session } from "@/lib/session";
import type { PlayerRef } from "@/lib/players-api";

export type Via = "panel" | "mcp" | "api";
export type Outcome = "ok" | "failed" | "denied";
export type ConfirmedBy = "elicitation" | "code";
export type SignInMode = "read_only" | "full";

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
    operation_id?: string | null;
    action?: string | null;
    method: string;
    route: string;
    target: unknown;
    input: unknown;
    status: number;
    created_at: string;
    confirmed_by?: ConfirmedBy | null;
    impersonation_id?: string | null;
}

export interface SignInEntry {
    id: number;
    staff: string | null;
    api_token: string | null;
    target: string | null;
    scope: string;
    reason: string | null;
    impersonation_id?: string | null;
    mode?: SignInMode | null;
    full_reason?: string | null;
    ended_at?: string | null;
    at: string;
}

export interface SignInSession {
    id: string;
    staff: PlayerRef | null;
    target: PlayerRef | null;
    mode: SignInMode;
    reason: string;
    full_reason: string | null;
    via: "panel" | "mcp";
    started_at: string;
    expires_at: string;
    ended_at: string | null;
    ended_by: PlayerRef | null;
    active: boolean;
}

export interface AuditFilters {
    actor?: string;
    via?: Via;
    route?: string;
    target?: string;
    outcome?: Outcome;
    tool?: string;
    from?: string;
    to?: string;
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

export function outcomeOf(status: number): Outcome {
    if (status === 401 || status === 403) return "denied";
    if (status >= 400) return "failed";
    return "ok";
}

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
    for (const key of ["actor", "via", "route", "target", "outcome", "tool"] as const) {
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

export function signInPath(filters: AuditFilters): string | null {
    if (filters.via || filters.route || filters.outcome || filters.tool) return null;
    if (filters.actor && !isUuidLike(filters.actor)) return null;
    if (filters.target && !isUuidLike(filters.target)) return null;
    const params = new URLSearchParams({ scope: "impersonation" });
    if (filters.actor) params.set("staff", filters.actor);
    if (filters.target) params.set("target", filters.target);
    return `/v1/admin/staff-access?${params}`;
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

export function useSignInSessions(session: Session, enabled: boolean) {
    return useQuery({
        queryKey: ["impersonations", session.env, "all"],
        queryFn: () => adminRequest(session, "GET", "/v1/admin/impersonations") as Promise<SignInSession[]>,
        enabled,
        retry: false,
        staleTime: 30_000,
    });
}

export type LogRow =
    | { kind: "event"; key: string; at: string; event: AuditEvent }
    | { kind: "signin"; key: string; at: string; entry: SignInEntry; session: SignInSession | undefined };

const time = (iso: string) => new Date(iso).getTime();

export function useAuditRows(session: Session, path: string, signIns: string | null, range: { from?: string; to?: string } = {}) {
    const events = useCursorPages<AuditEvent>(session, ["audit"], path);
    const access = useCursorPages<SignInEntry>(session, ["staff-access"], signIns);
    const sessions = useSignInSessions(session, signIns !== null);
    const byId = new Map((sessions.data ?? []).map((row) => [row.id, row]));
    const start = rangeStart(range.from);
    const end = rangeEnd(range.to);

    const eventItems = events.data?.pages.flatMap((page) => page.items) ?? [];
    const accessOk = signIns !== null && !access.error;
    const accessItems = accessOk
        ? (access.data?.pages.flatMap((page) => page.items) ?? []).filter(
              (entry) => (!start || time(entry.at) >= time(start)) && (!end || time(entry.at) < time(end)),
          )
        : [];

    const sources: { more: boolean; oldest: string | undefined }[] = [
        { more: !!events.hasNextPage, oldest: eventItems.at(-1)?.created_at },
    ];
    if (accessOk) {
        const raw = access.data?.pages.flatMap((page) => page.items) ?? [];
        sources.push({ more: !!access.hasNextPage, oldest: raw.at(-1)?.at });
    }
    const cutoff = Math.max(...sources.filter((source) => source.more && source.oldest).map((source) => time(source.oldest!)), -Infinity);

    const rows: LogRow[] = [
        ...eventItems.map((event): LogRow => ({ kind: "event", key: `e${event.id}`, at: event.created_at, event })),
        ...accessItems.map(
            (entry): LogRow => ({
                kind: "signin",
                key: `s${entry.id}`,
                at: entry.at,
                entry,
                session: entry.impersonation_id ? byId.get(entry.impersonation_id) : undefined,
            }),
        ),
    ]
        .filter((row) => time(row.at) >= cutoff)
        .sort((a, b) => time(b.at) - time(a.at));

    const signInTargets = new Map<string, string>();
    for (const row of sessions.data ?? []) if (row.target) signInTargets.set(row.id, row.target.uuid);
    for (const entry of accessItems) if (entry.impersonation_id && entry.target) signInTargets.set(entry.impersonation_id, entry.target);

    const hasMore = !!events.hasNextPage || (accessOk && !!access.hasNextPage);
    return {
        rows,
        events: eventItems,
        signInTargets,
        isPending: events.isPending || (signIns !== null && access.isPending),
        error: events.error,
        hasMore,
        loadingMore: events.isFetchingNextPage || access.isFetchingNextPage,
        loadMore: () => {
            if (events.hasNextPage) void events.fetchNextPage();
            if (accessOk && access.hasNextPage) void access.fetchNextPage();
        },
        retry: () => {
            void events.refetch();
            if (signIns !== null) void access.refetch();
        },
        retrying: events.isFetching && !events.isFetchingNextPage,
    };
}

export function targetIds(target: unknown): [string, string][] {
    if (!target || typeof target !== "object") return [];
    const out: [string, string][] = [];
    for (const [key, value] of Object.entries(target as Record<string, unknown>)) {
        const values = Array.isArray(value) ? value : [value];
        for (const item of values) {
            if (typeof item === "string" || typeof item === "number") out.push([key, String(item)]);
        }
    }
    return out;
}

const NOUNS: Record<string, string> = {
    cosmetic_id: "Cosmetic",
    cosmetic_ids: "Cosmetic",
    bundle_id: "Bundle",
    bundle_ids: "Bundle",
    grant_id: "Grant",
    role_id: "Role",
    ticket_id: "Ticket",
};

export function nounFor(key: string, route: string): string {
    if (NOUNS[key]) return NOUNS[key];
    const parts = route.split("/").filter(Boolean);
    const index = parts.indexOf(`{${key}}`);
    const before = index > 0 ? parts[index - 1] : undefined;
    if (before && !before.startsWith("{")) {
        const word = before.replace(/-/g, " ").replace(/ies$/, "y").replace(/s$/, "");
        return word.charAt(0).toUpperCase() + word.slice(1);
    }
    return key.replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

export function actionLabel(event: AuditEvent): string {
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
        default:
            what = `${who} made a change that needs a look.`;
    }
    if (text("via") === "mcp") return `${what} Sent through ${text("client_name") ?? "an MCP client"}.`;
    return what;
}
