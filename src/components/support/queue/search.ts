import { SOURCES } from "@/lib/support/copy";
import type { Channel } from "@/lib/support/types";

export type QueueTab =
    | "live"
    | "up_for_grabs"
    | "review"
    | "mine"
    | "watching"
    | "escalated"
    | "open"
    | "pending"
    | "on_hold"
    | "resolved"
    | "all";

export const QUEUE_TABS: QueueTab[] = [
    "live",
    "up_for_grabs",
    "review",
    "mine",
    "watching",
    "escalated",
    "open",
    "pending",
    "on_hold",
    "resolved",
    "all",
];

export const TAB_LABELS: Record<QueueTab, string> = {
    live: "Live",
    up_for_grabs: "Up for grabs",
    review: "Review",
    mine: "Mine",
    watching: "Watching",
    escalated: "Escalated",
    open: "Open",
    pending: "Pending",
    on_hold: "On hold",
    resolved: "Resolved",
    all: "All",
};

export type OwnershipFilter = "agent" | "up_for_grabs" | "claimed" | "assigned" | "stale";

export const OWNERSHIP_FILTERS: OwnershipFilter[] = ["agent", "up_for_grabs", "claimed", "assigned", "stale"];

export const OWNERSHIP_LABELS: Record<OwnershipFilter, string> = {
    agent: "Frost",
    up_for_grabs: "Up for grabs",
    claimed: "Claimed",
    assigned: "Assigned",
    stale: "Stale",
};

export type AgentShow = "working" | "paused" | "draft";

export const AGENT_SHOWS: AgentShow[] = ["working", "paused", "draft"];

export const AGENT_SHOW_LABELS: Record<AgentShow, string> = {
    working: "Agent working",
    paused: "Paused",
    draft: "Draft ready",
};

export interface QueueSearch {
    tab?: QueueTab;
    category?: string;
    project?: string;
    incident?: string;
    assignee?: number;
    tag?: string;
    exclude_tags?: string;
    source?: Channel;
    language?: string;
    q?: string;
    shows?: string;
    ownership?: OwnershipFilter;
}

function text(value: unknown): string | undefined {
    if (typeof value === "number") return String(value);
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
}

export function validateQueueSearch(search: Record<string, unknown>): QueueSearch {
    const assignee = Number(search.assignee);
    const source = text(search.source);
    const legacyStale = search.tab === "stale";
    const ownership = legacyStale ? "stale" : OWNERSHIP_FILTERS.find((value) => value === search.ownership);
    return {
        tab: legacyStale ? "open" : QUEUE_TABS.find((tab) => tab === search.tab),
        category: text(search.category),
        project: text(search.project),
        incident: text(search.incident),
        assignee: Number.isInteger(assignee) && assignee > 0 ? assignee : undefined,
        tag: text(search.tag),
        exclude_tags: text(search.exclude_tags),
        source: SOURCES.find((value) => value === source),
        language: text(search.language),
        q: typeof search.q === "string" && search.q.trim() ? search.q : undefined,
        shows: text(search.shows),
        ownership,
    };
}

export function toggleListed(raw: string | undefined, value: string): string | undefined {
    const list = parseList(raw);
    const next = list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
    return next.join(",") || undefined;
}

export function parseList(raw: string | undefined): string[] {
    return (raw ?? "").split(",").map((item) => item.trim()).filter(Boolean);
}

export function parseShows(raw: string | undefined): AgentShow[] {
    if (!raw) return [];
    return raw.split(",").filter((value): value is AgentShow => AGENT_SHOWS.includes(value as AgentShow));
}

let last: QueueSearch = {};

export function rememberQueueSearch(search: QueueSearch) {
    last = search;
}

export function lastQueueSearch(): QueueSearch {
    return last;
}
