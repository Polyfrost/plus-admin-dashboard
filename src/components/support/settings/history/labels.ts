import { categoryLabel } from "@/lib/support/copy";

const REASONS: Record<string, string> = {
    auto_downgrade: "Auto-downgrade",
    kill_switch: "Kill switch",
    circuit_breaker: "Circuit breaker",
    always_allow: "Always allow",
    link_site: "Suggested site",
    restore: "Restored",
    reconfirm: "Overflow re-confirmed",
    github_rename: "Repo renamed on GitHub",
    pacing: "Daily pacing",
};

export function reasonLabel(reason: string): string {
    return REASONS[reason] ?? reason.replace(/_/g, " ");
}

const SOURCES: Record<string, string> = {
    takeover: "a takeover",
    handover: "a handover",
    panel: "the panel",
    always_allow: "Always allow",
    link_site: "Suggested sites",
    assign: "an assignment",
};

export function sourceLabel(source: string): string {
    return SOURCES[source] ?? source.replace(/_/g, " ");
}

const KEY_LABELS: Record<string, string> = {
    "support_agent.enabled": "Kill switch",
    "support_agent.mode": "Default mode",
    "support_agent.caps.replies_per_ticket": "Replies per ticket",
    "support_agent.caps.ownership_days": "Agent ownership",
    "support_agent.caps.turns_per_contact_per_day": "Turns per contact",
    "support_agent.caps.turns_per_hour": "Turns in total",
    "support_agent.caps.linked_first_percent": "Linked contacts first",
    "support_agent.budget.turn_input_tokens": "Tokens per turn",
    "support_agent.budget.turn_log_bytes": "Log text per turn",
    "support_agent.budget.ticket_input_tokens": "Tokens per ticket",
    "support_agent.budget.ticket_log_bytes": "Log text per ticket",
    "support_agent.pacing.opus_off_percent": "Opus off at",
    "support_agent.pacing.new_tickets_off_percent": "To staff at",
    "support_agent.pacing.hard_stop_percent": "Hard stop at",
    "support_agent.pacing.weekday_weights": "Weekday weights",
    "support_agent.quiet_window_secs": "Quiet window",
    "support_agent.watchdog_minutes": "Watchdog",
    "support_agent.turn_lock_secs": "Turn lock",
    "support_agent.pause_minutes": "Pause length",
    "support_agent.error_trip": "Circuit breaker",
    "support_agent.persona_test": "Persona test",
    "support_agent.link_allowlist": "Link allowlist",
    "support_agent.shared_hosts": "Shared hosts",
    "support_agent.link_approval_timeout_secs": "Link approval timeout",
    "support_agent.human_keywords": "Asks for a person",
    "support_agent.human_only_keywords": "Human-only keywords",
    "support_agent.human_only_categories": "Human-only categories",
    "support_agent.self_harm_keywords": "Self-harm and threats",
    "support_agent.data_loss_keywords": "Data loss and account security",
    "support_agent.money_patterns": "Money patterns",
    "support_agent.secret_patterns": "Secret patterns",
    "support_agent.screening.jailbreak_list": "Jailbreak list",
    "support_agent.screening.cutoff_flags": "Screening flags before a cutoff",
    "support_agent.screening.cutoff_window_days": "Screening window",
    "support_agent.screening.cutoff_days": "Cutoff length",
    "support_agent.key_pool": "Key pool",
    "support_agent.overflow": "Overflow",
    "support_agent.incident_overflow": "Incident overflow",
    "support.queue.max_per_contact": "Message queue",
    "support.github_repos": "GitHub allowlist",
    "support.feed_all_tickets": "Frost's tickets in the feed",
    "support_kb.fresh_since": "Fresh since",
    "support.panel": "#support panel",
    "support.pointer.mode": "Chat pointer mode",
    "support.pointer.channels": "Chat pointer channels",
    "support.pointer.skip_roles": "Chat pointer skip roles",
    "support.pointer.staff_roles": "Not a question roles",
    "support.pointer.log_bots": "Log-upload bots",
    "support.pointer.cooldown_hours": "Chat pointer cooldown",
};

export function keyLabel(key: string, projectName?: (id: string) => string | undefined): string {
    if (KEY_LABELS[key]) return KEY_LABELS[key];
    const category = /^support_agent\.category_modes\.(.+)$/.exec(key);
    if (category) return `Mode: ${categoryLabel(category[1])}`;
    const project = /^support_agent\.project_modes\.(.+)$/.exec(key);
    if (project) return `Mode: ${projectName?.(project[1]) ?? "a project"}`;
    return key;
}

export const SAFETY_PREFIXES = [
    "support_agent.link_allowlist",
    "support_agent.shared_hosts",
    "support_agent.human_keywords",
    "support_agent.human_only_keywords",
    "support_agent.human_only_categories",
    "support_agent.self_harm_keywords",
    "support_agent.data_loss_keywords",
    "support_agent.money_patterns",
    "support_agent.secret_patterns",
    "support_agent.screening",
    "support_agent.key_pool",
    "support_agent.overflow",
];

export function isSafetyKey(key: string): boolean {
    return SAFETY_PREFIXES.some((prefix) => key === prefix || key.startsWith(`${prefix}.`));
}

const FILTER_KEYS: { value: string; prefix?: boolean }[] = [
    { value: "support_agent.enabled" },
    { value: "support_agent.mode" },
    { value: "support_agent.category_modes", prefix: true },
    { value: "support_agent.project_modes", prefix: true },
    { value: "support_agent.caps", prefix: true },
    { value: "support_agent.budget", prefix: true },
    { value: "support_agent.pacing", prefix: true },
    { value: "support_agent.link_allowlist" },
    { value: "support_agent.shared_hosts" },
    { value: "support_agent.human_only_keywords" },
    { value: "support_agent.human_only_categories" },
    { value: "support_agent.self_harm_keywords" },
    { value: "support_agent.data_loss_keywords" },
    { value: "support_agent.money_patterns" },
    { value: "support_agent.secret_patterns" },
    { value: "support_agent.screening", prefix: true },
    { value: "support_agent.key_pool" },
    { value: "support_agent.overflow" },
    { value: "support_agent.incident_overflow" },
    { value: "support_agent", prefix: true },
    { value: "support_kb", prefix: true },
    { value: "support.pointer", prefix: true },
    { value: "support.panel" },
    { value: "support", prefix: true },
];

const SHOWN_KEYS: Record<string, string> = {
    "support_agent.enabled": "support_agent.mode (all)",
    "support_agent.mode": "support_agent.mode (default)",
    "support_agent.category_modes": "support_agent.mode",
};

export function shownKey(key: string): string {
    if (SHOWN_KEYS[key]) return SHOWN_KEYS[key];
    const category = /^support_agent\.category_modes\.(.+)$/.exec(key);
    if (category) return `support_agent.mode.${category[1]}`;
    return key;
}

export const KEY_FILTERS: { value: string; label: string }[] = FILTER_KEYS.map((entry) => ({
    value: entry.value,
    label: entry.prefix ? `${shownKey(entry.value)}.*` : shownKey(entry.value),
}));

const LIST_LANGUAGE = { code: "en", name: "English" };
const LOCALIZED_LISTS = new Set(["support_agent.human_only_keywords"]);

export function listLanguage(key: string): string | null {
    return LOCALIZED_LISTS.has(key) ? LIST_LANGUAGE.name : null;
}

export function diffKey(key: string): string {
    return LOCALIZED_LISTS.has(key) ? `${shownKey(key)}.${LIST_LANGUAGE.code}` : shownKey(key);
}

const LIST_EFFECTS: Record<string, { noun: string; text: (items: string, past: boolean) => string }> = {
    "support_agent.human_only_keywords": {
        noun: "word",
        text: (items, past) => `${items} requests ${past ? "didn't" : "don't"} go straight to a person`,
    },
    "support_agent.self_harm_keywords": {
        noun: "word",
        text: (items, past) => `messages with ${items} ${past ? "didn't" : "don't"} raise priority or alert admins`,
    },
    "support_agent.data_loss_keywords": {
        noun: "word",
        text: (items, past) => `messages with ${items} ${past ? "didn't" : "don't"} raise priority`,
    },
    "support_agent.human_keywords": {
        noun: "word",
        text: (items, past) => `players who write ${items} ${past ? "didn't" : "don't"} go straight to staff`,
    },
    "support_agent.link_allowlist": {
        noun: "host",
        text: (items, past) => `links to ${items} ${past ? "waited" : "wait"} for a staff member`,
    },
    "support_agent.shared_hosts": {
        noun: "host",
        text: (items, past) => `Always allow ${past ? "was" : "is"} offered for links to ${items}`,
    },
    "support_agent.money_patterns": {
        noun: "pattern",
        text: (items, past) => `Frost's replies ${past ? "weren't" : "aren't"} held for ${items}`,
    },
    "support_agent.secret_patterns": {
        noun: "pattern",
        text: (items, past) => `Frost's replies ${past ? "weren't" : "aren't"} checked for ${items}`,
    },
};

export function listEffect(key: string): { noun: string; text: (items: string, past: boolean) => string } | null {
    return LIST_EFFECTS[key] ?? null;
}
