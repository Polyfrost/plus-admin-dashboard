import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import {
    SupportError,
    errorText,
    query,
    supportKey,
    supportRequest,
    ticketPath,
    useSupportMutation,
    useSupportQuery,
    projectsOf,
} from "@/lib/support/api";
import { DAY, HOUR, MINUTE } from "@/lib/support/format";
import type { Incident, Page, Project, Resolution, StaffMember, TicketPage, TicketQuery, TicketSummary } from "@/lib/support/types";

export type QueueTicket = TicketSummary & {
    handoff_detail?: string | null;
    agent_replies?: number | null;
    agent_paused_by?: number | null;
    agent_paused_by_name?: string | null;
    assigned_by_name?: string | null;
};

export type { StaffMember } from "@/lib/support/types";

export interface AgentLimits {
    caps?: { turns_per_hour?: number };
    turns_this_hour?: number | null;
}

export type ListParams = Partial<Record<keyof TicketQuery, string | number>>;

export const MAX_CLAIMS = 10;

const CLAIM_TIMEOUT = 36 * HOUR;

export function useTicketList(params: ListParams, enabled = true) {
    const session = useSession();
    return useInfiniteQuery<TicketPage, Error, InfiniteData<TicketPage>, QueryKey, string | null>({
        queryKey: supportKey(session.env, "tickets", params),
        queryFn: ({ pageParam }) =>
            supportRequest<TicketPage>(
                session,
                "GET",
                `/admin/support/tickets${query({ ...params, cursor: pageParam ?? undefined })}`,
            ),
        initialPageParam: null,
        getNextPageParam: (last) => last.next ?? null,
        enabled,
        retry: (count, error) => !(error instanceof SupportError && error.status < 500) && count < 2,
    });
}

export function useAllTickets(params: ListParams, enabled = true, staleTime = 0) {
    const session = useSession();
    return useQuery<TicketSummary[], Error, TicketSummary[], QueryKey>({
        queryKey: supportKey(session.env, "tickets", { ...params, pages: "all" }),
        queryFn: async () => {
            const rows: TicketSummary[] = [];
            const seen = new Set<string>();
            let cursor: string | undefined;
            do {
                const page = await supportRequest<Page<TicketSummary>>(
                    session,
                    "GET",
                    `/admin/support/tickets${query({ ...params, cursor })}`,
                );
                for (const ticket of page.items) {
                    if (seen.has(ticket.id)) continue;
                    seen.add(ticket.id);
                    rows.push(ticket);
                }
                cursor = page.next ?? undefined;
            } while (cursor);
            return rows;
        },
        enabled,
        staleTime,
        retry: (count, error) => !(error instanceof SupportError && error.status < 500) && count < 2,
    });
}

export function flatten(data: InfiniteData<Page<TicketSummary>> | undefined): TicketSummary[] {
    if (!data) return [];
    const seen = new Set<string>();
    const rows: TicketSummary[] = [];
    for (const page of data.pages) {
        for (const ticket of page.items) {
            if (seen.has(ticket.id)) continue;
            seen.add(ticket.id);
            rows.push(ticket);
        }
    }
    return rows;
}

export function useProjects() {
    return useSupportQuery<Project[]>(["projects"], "/admin/support/projects", { staleTime: 5 * 60_000, select: projectsOf });
}

export function useProjectNames() {
    const projects = useProjects();
    const names = useMemo(() => {
        const map = new Map<string, string>();
        for (const project of Array.isArray(projects.data) ? projects.data : []) map.set(project.id, project.name);
        return map;
    }, [projects.data]);
    return { projects, names };
}

export function useActiveIncidents(enabled = true) {
    const result = useSupportQuery<Incident[] | Page<Incident>>(
        ["incidents", "active"],
        "/admin/support/incidents?status=active",
        { staleTime: 60_000, enabled },
    );
    const incidents = useMemo(() => {
        const data = result.data;
        if (!data) return null;
        return Array.isArray(data) ? data : data.items;
    }, [result.data]);
    return { query: result, incidents };
}

export function useClaim() {
    return useSupportMutation<string>(
        (session, id) => supportRequest(session, "POST", ticketPath(id, "/claim")),
        [["tickets"], ["feed"]],
    );
}

export function claimError(error: unknown): string {
    if (error instanceof SupportError && !error.notBuilt) {
        if (error.status === 409) return "Someone else took this ticket first.";
        if (error.status === 429) return "You're at your claim limit. Release a ticket first.";
    }
    return errorText(error);
}

export interface ClaimLost {
    by: string | null;
}

export function claimLost(error: unknown): ClaimLost | null {
    if (!(error instanceof SupportError) || error.notBuilt || error.status !== 409) return null;
    const name = error.body.owner_name ?? error.body.assignee_name;
    return { by: typeof name === "string" && name ? name : null };
}

export function isClaimLimit(error: unknown): boolean {
    return error instanceof SupportError && !error.notBuilt && error.status === 429;
}

export function useTicketAction(method: "POST" | "PUT" | "DELETE", part: string) {
    return useSupportMutation<string>((session, id) => supportRequest(session, method, ticketPath(id, part)), [["tickets"], ["feed"], ["ticket"]]);
}

export function useWhisper() {
    return useSupportMutation<{ id: string; content: string }>(
        (session, input) =>
            supportRequest(session, "POST", ticketPath(input.id, "/messages"), { content: input.content, internal: true, to_agent: true }),
        [["tickets"], ["ticket"]],
    );
}

export function useAssign() {
    return useSupportMutation<{ id: string; assignee: number }>(
        (session, input) => supportRequest(session, "PUT", ticketPath(input.id), { assignee_id: input.assignee }),
        [["tickets"], ["feed"], ["ticket"], ["staff"]],
    );
}

export function useStaff(enabled: boolean) {
    return useSupportQuery<{ items: StaffMember[] }>(["staff"], "/admin/support/staff", { staleTime: 60_000, enabled });
}

export function useAgentLimits(enabled: boolean) {
    return useSupportQuery<AgentLimits>(["agent-settings"], "/admin/support/agent/settings", { staleTime: 15_000, enabled });
}

export function span(ms: number): string {
    if (ms < MINUTE) return "now";
    if (ms < HOUR) return `${Math.floor(ms / MINUTE)} m`;
    if (ms < 2 * DAY) {
        const hours = Math.floor(ms / HOUR);
        const minutes = Math.floor((ms % HOUR) / MINUTE);
        return minutes && hours < 10 ? `${hours} h ${minutes} m` : `${hours} h`;
    }
    return `${Math.floor(ms / DAY)} d`;
}

function coarse(ms: number, round: (value: number) => number = Math.floor): string {
    if (ms < HOUR) return `${round(ms / MINUTE)} m`;
    if (ms < 2 * DAY) return `${round(ms / HOUR)} h`;
    return `${round(ms / DAY)} d`;
}

export function spanAgo(iso: string | null | undefined, now: number): string {
    if (!iso) return "never";
    const ms = Math.max(0, now - new Date(iso).getTime());
    return ms < MINUTE ? "now" : `${coarse(ms)} ago`;
}

export function spanUntil(iso: string | null | undefined, now: number): string {
    if (!iso) return "";
    const ms = new Date(iso).getTime() - now;
    return ms < MINUTE ? "now" : coarse(ms, Math.ceil);
}

export function useResolveSolved() {
    return useSupportMutation<{ id: string; resolution: Resolution }>(
        (session, input) =>
            supportRequest(session, "PUT", ticketPath(input.id), { status: "resolved", resolution: input.resolution }),
        [["tickets"], ["feed"]],
    );
}

export function useNow(interval = 60_000, enabled = true): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!enabled) return;
        setNow(Date.now());
        const timer = window.setInterval(() => setNow(Date.now()), interval);
        return () => window.clearInterval(timer);
    }, [interval, enabled]);
    return now;
}

export function startOfTodayUtc(): string {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

function future(iso: string | null | undefined, now: number): boolean {
    return !!iso && new Date(iso).getTime() > now;
}

export function isDiscordOnly(ticket: TicketSummary): boolean {
    if (ticket.contact_discord !== undefined) return ticket.contact_discord;
    return ticket.source === "discord" && !ticket.contact_uuid;
}

export function isPaused(ticket: TicketSummary, now: number): boolean {
    return ticket.ownership === "agent" && future(ticket.agent_paused_until, now);
}

export function isSnoozed(ticket: TicketSummary, now: number): boolean {
    return future(ticket.snoozed_until, now);
}

export function isAgentWorking(ticket: TicketSummary): boolean {
    return ticket.ownership === "agent" && !!ticket.agent_typing;
}

export function isHandedOff(ticket: TicketSummary): boolean {
    return !!ticket.handoff_reason || !!ticket.draft_ready;
}

export function canClaim(ticket: TicketSummary): boolean {
    return ticket.ownership === "up_for_grabs" && ticket.status !== "closed" && ticket.status !== "resolved";
}

/** Frost answers a whisper on a ticket it doesn't own in an internal note, until the ticket closes. */
export function canWhisper(ticket: TicketSummary): boolean {
    return ticket.ownership === "agent" || ticket.status !== "closed";
}

export function canResolveSolved(ticket: TicketSummary): boolean {
    return !!ticket.player_says_solved && ticket.status !== "resolved" && ticket.status !== "closed";
}

export function waitingSince(ticket: TicketSummary): string | null {
    if (ticket.ownership === "up_for_grabs") return ticket.up_for_grabs_since ?? ticket.created_at;
    if (ticket.status === "open") return ticket.last_activity_at ?? ticket.updated_at;
    return null;
}

export function lastActivity(ticket: TicketSummary): string {
    return ticket.last_activity_at ?? ticket.updated_at;
}

export function releaseAt(ticket: TicketSummary, now: number): string | null {
    if (ticket.releases_at) return ticket.releases_at;
    if (ticket.ownership !== "claimed" || ticket.status !== "open") return null;
    if (ticket.escalated_at || isSnoozed(ticket, now)) return null;
    const start = ticket.owner_last_reply_at ?? ticket.owned_at;
    if (!start) return null;
    return new Date(new Date(start).getTime() + CLAIM_TIMEOUT).toISOString();
}

export function countsTowardCap(ticket: TicketSummary, now: number): boolean {
    return ticket.ownership === "claimed" && ticket.status === "open" && !ticket.escalated_at && !isSnoozed(ticket, now);
}

export function time(iso: string | null | undefined): number {
    return iso ? new Date(iso).getTime() : 0;
}
