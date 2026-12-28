import { useEffect, useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { apiFetch, type Session } from "@/lib/session";
import { SupportError, query, supportRequest, useSupportMutation, useSupportQuery, projectsOf } from "@/lib/support/api";
import type { AgentMode, Incident, KbCoverage, Project, SettingsHistoryRow } from "@/lib/support/types";
import { reviewsOf, type ReviewsResponse } from "@/components/support/review/types";

export interface AgentKey {
    organization: string;
    key_ref: string;
    grant_day: number | null;
    monthly_credit_usd?: number;
}

export interface AgentConfig {
    enabled: boolean;
    mode: AgentMode;
    category_modes: Record<string, AgentMode>;
    project_modes: Record<string, AgentMode>;
    caps: {
        replies_per_ticket: number;
        ownership_days: number;
        turns_per_contact_per_day: number;
        turns_per_hour: number;
        linked_first_percent: number;
    };
    budget: {
        turn_input_tokens: number;
        turn_log_bytes: number;
        ticket_input_tokens: number;
        ticket_log_bytes: number;
    };
    pacing: {
        opus_off_percent: number;
        new_tickets_off_percent: number;
        hard_stop_percent: number;
        weekday_weights: number[];
    };
    quiet_window_secs: number;
    watchdog_minutes: number;
    turn_lock_secs: number;
    pause_minutes: number;
    error_trip: number;
    persona_test: boolean;
    link_allowlist: string[];
    shared_hosts: string[];
    link_approval_timeout_secs: number;
    human_keywords: string[];
    human_only_keywords: string[];
    human_only_categories?: string[];
    self_harm_keywords: string[];
    data_loss_keywords: string[];
    money_patterns: string[];
    secret_patterns: string[];
    screening: {
        jailbreak_list: string[];
        cutoff_flags: number;
        cutoff_window_days: number;
        cutoff_days: number;
    };
    key_pool: AgentKey[];
    overflow: boolean;
}

export type Patch = Record<string, unknown>;

export type PoolState = "in_use" | "empty" | "waiting" | "reserve";

export interface PoolUsage {
    organization: string;
    used_usd: number;
    credit_usd: number;
    next_grant: string | null;
    state: PoolState;
    empty_until: string | null;
}

export interface CategoryQuality {
    thumbs_down: number;
    flags: number;
    reopens: number;
}

export interface AgentStatus {
    turns_this_hour: number;
    spend_today_usd: number;
    budget_today_usd: number;
    pacing_step: number;
    tickets_owned: number;
    waiting_on_support: number;
    other_owned: number;
    at_reply_cap_this_week: number;
    quality: Record<string, CategoryQuality | null>;
    key_pool: PoolUsage[];
    pool_alerts: {
        switched_at: string | null;
        switched_from: string | null;
        switched_to: string | null;
        reserve_at: string | null;
        exhausted_at: string | null;
    };
    legal_check_confirmed: boolean;
}

export interface HistoryPage {
    items: SettingsHistoryRow[];
    next_cursor: number | null;
}

export interface ServerSettings {
    support?: {
        queue?: { max_per_contact?: number };
        feed_all_tickets?: boolean;
        github_repos?: string[];
        escalation?: { next_after_hours?: number };
        escalation_overdue_secs?: number;
        cover_hours_utc?: [number, number];
    };
    support_kb?: { fresh_since?: string | null };
    [section: string]: unknown;
}

export const AGENT_PATH = "/admin/support/agent/settings";

export function useAgentSettings() {
    return useSupportQuery<AgentConfig>(["agent-settings"], AGENT_PATH, { staleTime: 15_000 });
}

export function useProjectModes(enabled = true): Record<string, AgentMode> | null {
    const settings = useSupportQuery<AgentConfig>(["agent-settings"], enabled ? AGENT_PATH : null, { staleTime: 15_000, retry: false });
    return settings.data?.project_modes ?? null;
}

export function withModes<T extends Project>(projects: T[], modes: Record<string, AgentMode> | null): T[] {
    if (!modes) return projects;
    return projects.map((project) => ({ ...project, agent_mode: modes[project.id] ?? project.agent_mode ?? null }));
}

export function useSaveAgent() {
    return useSupportMutation<{ patch: Patch; reason?: string }, AgentConfig>(
        (session, { patch, reason }) =>
            supportRequest<AgentConfig>(session, "PUT", `${AGENT_PATH}${query({ reason: reason?.trim() })}`, patch),
        [["agent-settings"], ["history"], ["link-approvals"]],
    );
}

export function useHistory(key: string | null, enabled = true) {
    return useSupportQuery<HistoryPage>(
        ["history", key ?? "all"],
        `/admin/support/settings/history${query({ key })}`,
        { enabled, staleTime: 30_000 },
    );
}

export function useProjectList() {
    return useSupportQuery<Project[]>(["projects"], "/admin/support/projects", { staleTime: 5 * 60_000, select: projectsOf });
}

export function useCoverage() {
    return useSupportQuery<KbCoverage>(["kb", "coverage"], "/admin/support/kb/coverage", { staleTime: 60_000 });
}

export function useAgentStatus() {
    return useSupportQuery<AgentStatus>(["agent-status"], "/admin/support/agent/status", { staleTime: 15_000 });
}

export function useConfirmLegal() {
    return useSupportMutation<void, unknown>(
        (session) => supportRequest(session, "POST", "/admin/support/agent/legal-check"),
        [["agent-status"]],
    );
}

export function useIncidents() {
    return useSupportQuery<Incident[]>(["incidents", "active"], "/admin/support/incidents", { staleTime: 30_000 });
}

export function useConfirmOverflow() {
    return useSupportMutation<string, unknown>(
        (session, id) => supportRequest(session, "POST", `/admin/support/incidents/${id}/overflow/confirm`),
        [["incidents"]],
    );
}

export function useThumbsDownReviews(enabled: boolean) {
    const reviews = useSupportQuery<ReviewsResponse>(
        ["reviews", "thumbs_down"],
        enabled ? `/admin/support/reviews${query({ source: "thumbs_down" })}` : null,
        { staleTime: 30_000 },
    );
    return { ...reviews, items: reviewsOf(reviews.data) };
}

export function useServerSettings(enabled: boolean) {
    return useSupportQuery<ServerSettings>(["server-settings"], enabled ? "/admin/settings" : null, {
        staleTime: 30_000,
    });
}

export async function patchServerSettings(session: Session, patch: Patch, reason?: string): Promise<ServerSettings> {
    const response = await apiFetch(session, `/v1/admin/settings${query({ reason: reason?.trim() })}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
    });
    const text = await response.text();
    let parsed: unknown = undefined;
    try {
        parsed = text ? JSON.parse(text) : undefined;
    } catch {
        parsed = undefined;
    }
    if (!response.ok) {
        const body = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
        throw new SupportError(response.status, body);
    }
    return (parsed ?? {}) as ServerSettings;
}

export function useSaveServerSettings() {
    return useSupportMutation<{ patch: Patch; reason?: string }, ServerSettings>(
        (session, { patch, reason }) => patchServerSettings(session, patch, reason),
        [["server-settings"], ["history"], ["kb"]],
    );
}

export interface WaitSettings {
    queue: { max_per_contact: number };
    escalation: { next_after_hours: number };
    escalation_overdue_secs: number;
    cover_hours_utc: [number, number];
}

export type WaitSettingsPatch = Partial<WaitSettings>;

export const WAITS_PATH = "/admin/support/settings/waits";

export function useWaitSettings(enabled = true) {
    return useSupportQuery<WaitSettings>(["wait-settings"], enabled ? WAITS_PATH : null, { staleTime: 30_000 });
}

export function useSaveWaitSettings() {
    return useSupportMutation<{ patch: WaitSettingsPatch; reason?: string }, WaitSettings>(
        (session, { patch, reason }) =>
            supportRequest<WaitSettings>(session, "PATCH", `${WAITS_PATH}${query({ reason: reason?.trim() })}`, patch),
        [["wait-settings"], ["server-settings"], ["history"]],
    );
}

export function getPath(source: unknown, path: string): unknown {
    let current: unknown = source;
    for (const part of path.split(".")) {
        if (current === null || typeof current !== "object") return undefined;
        current = (current as Record<string, unknown>)[part];
    }
    return current;
}

export function patchFor(path: string, value: unknown): Patch {
    const parts = path.split(".");
    const root: Patch = {};
    let cursor: Patch = root;
    parts.forEach((part, index) => {
        if (index === parts.length - 1) {
            cursor[part] = value;
        } else {
            const next: Patch = {};
            cursor[part] = next;
            cursor = next;
        }
    });
    return root;
}

export function mergePatches(...patches: Patch[]): Patch {
    const out: Patch = {};
    for (const patch of patches) {
        for (const [key, value] of Object.entries(patch)) {
            const existing = out[key];
            if (
                value &&
                typeof value === "object" &&
                !Array.isArray(value) &&
                existing &&
                typeof existing === "object" &&
                !Array.isArray(existing)
            ) {
                out[key] = mergePatches(existing as Patch, value as Patch);
            } else {
                out[key] = value;
            }
        }
    }
    return out;
}

export function useSettingsSearch(): { tab?: string; key?: string } {
    return useSearch({ strict: false }) as { tab?: string; key?: string };
}

export function useSettingFocus(ready: boolean): string | null {
    const { key } = useSettingsSearch();
    const [found, setFound] = useState<string | null>(null);
    useEffect(() => {
        if (!ready || !key) {
            setFound(null);
            return;
        }
        const parts = key.split(".");
        for (let length = parts.length; length > 0; length -= 1) {
            const candidate = parts.slice(0, length).join(".");
            const element = document.querySelector(`[data-setting="${CSS.escape(candidate)}"]`);
            if (element) {
                element.scrollIntoView({ block: "center", behavior: "smooth" });
                setFound(candidate);
                return;
            }
        }
        setFound(null);
    }, [ready, key]);
    return found;
}

export function sameValue(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}
