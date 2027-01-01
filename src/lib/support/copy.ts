import type {
    AgentMode,
    Channel,
    NotifyKind,
    Ownership,
    RequestKind,
    Resolution,
    TicketStatus,
} from "@/lib/support/types";

const ERRORS: Record<string, string> = {
    closed: "This ticket is closed.",
    too_long: "That's over 4,000 characters. Shorten it or split it into two messages.",
    no_issue: "Bug filed needs a filed GitHub issue linked to this ticket first. A draft doesn't count.",
    invalid_language: "That isn't a language code. Use one like en, de or pt-BR.",
    not_ready: "This file is still being copied from Discord. Try again in a moment.",
    gone: "This file is no longer on Discord",
    bot_offline: "Discord is unreachable right now. Try again in a minute.",
    already_linked: "This player's Discord is already linked to a Minecraft account.",
    no_discord: "This contact has no Discord account, so there's nowhere to send the button.",
    issue_filing: "An issue for this ticket is being filed right now. Try again once it's done.",
    unavailable: "The player's account changed while this was saving. Try again.",
    different_contact: "Only tickets from the same player can be merged.",
    draft_stale: "This draft can't be sent anymore. Something newer replaced it, or Frost no longer has the ticket.",
    released: "The fix version can't change, because its release already went out.",
    open_tickets: "Every ticket in this incident has to be resolved or detached before it can close.",
    panel_pending: "The last post hasn't gone up yet.",
    exists: "This reply is already a training example.",
    repo_not_allowed: "That repo isn't on the support allowlist. Add it in Support settings, or set it as a project's repo.",
    github_not_configured: "The GitHub app isn't set up yet, so issues can't be filed.",
    github_unavailable: "GitHub didn't take the issue, so it was saved as a draft.",
    filed_not_recorded: "The issue is on GitHub, but the ticket couldn't be updated. Resolve it by hand.",
    issue_gone: "This issue was deleted or moved out of Polyfrost, so tickets can't link to it.",
    shared_host: "Anyone can post on this site, or it's a link shortener, so it can't be always allowed.",
    not_owner: "Someone else owns this ticket.",
    agent_owner: "Frost owns this ticket. Take it over, reply as helper, or whisper instead.",
    reply_target: "That message can't be replied to anymore. Remove the quote and send again.",
    wrong_kind: "This item is answered from the issue, not with Done.",
    done: "Someone already marked this done.",
    agent_paused: "The agent is paused right now.",
    turn_stale: "Frost's turn ended before this went through.",
    too_big: "That image is over 8 MB.",
    wrong_type: "That file isn't a PNG, JPEG, GIF or WebP image.",
    too_many_images: "A message can have up to 10 images.",
    images_too_big: "The images in one reply can be at most 24 MB together. Send some of them in another reply.",
    image_missing: "An image expired before it was sent, so it's uploading again. Send once it's done.",
};

export function describeError(status: number, code: string | null, body: Record<string, unknown>): string {
    const message = typeof body.message === "string" ? body.message : null;
    if (code === "discord_error" && status === 502) {
        return message ? `Discord refused it: ${message}` : "Discord refused it.";
    }
    if (code === "bad_panel" || code === "bad_channel" || code === "personal_data") {
        return message ?? "That can't be saved as it is.";
    }
    if (code && ERRORS[code]) return ERRORS[code];
    if ((status === 404 || status === 405) && !code) return "The backend doesn't have this yet.";
    if (status === 403) return message ?? "You don't have permission to do that.";
    if (status === 401) return "Your session ended. Sign in again.";
    if (status >= 500) return message ?? "The server had a problem. Try again.";
    return message ?? `That didn't work (${status}).`;
}

export const STATUS_LABELS: Record<TicketStatus, string> = {
    open: "Open",
    pending: "Pending",
    on_hold: "On hold",
    resolved: "Resolved",
    closed: "Closed",
};

export const STATUSES = Object.keys(STATUS_LABELS) as TicketStatus[];

export const CATEGORY_LABELS: Record<string, string> = {
    crash: "Crash",
    bug: "Bug",
    performance: "Performance",
    how_to: "How do I…",
    cosmetics_store: "Cosmetics and store",
    account: "Account",
    feature_request: "Feature request",
    partnership: "Partnership",
    appeal: "Appeal",
    other: "Other",
};

export const CATEGORIES = Object.keys(CATEGORY_LABELS);

export function categoryLabel(category: string | null | undefined): string {
    if (!category) return "No category";
    return CATEGORY_LABELS[category] ?? category;
}

const CATEGORY_SHORT: Record<string, string> = {
    how_to: "How to",
};

export function categoryShort(category: string | null | undefined): string {
    return (category && CATEGORY_SHORT[category]) || categoryLabel(category);
}

export const RESOLUTION_LABELS: Record<Resolution, string> = {
    fixed: "Fixed",
    answered: "Answered",
    user_error: "User error",
    third_party_mod: "Third-party mod",
    player_setup: "Player setup",
    unsupported: "Unsupported",
    self_resolved: "Self resolved",
    duplicate: "Duplicate",
    known_issue: "Known issue",
    bug_filed: "Bug filed",
    no_reply: "No reply",
    wont_fix: "Won't fix",
    not_support: "Not support",
    spam: "Spam",
};

export const RESOLUTION_HINTS: Record<Resolution, string> = {
    fixed: "We fixed something, or the problem is gone.",
    answered: "A how-to or policy question, answered.",
    user_error: "Settings or use the player could fix. The product works as intended.",
    third_party_mod: "A mod the player added caused it. Name the mod.",
    player_setup: "Java, drivers, antivirus, OS, network or their Microsoft account.",
    unsupported: "Mobile launchers, cracked launchers, cheat clients, other clients.",
    self_resolved: "The player fixed it before we helped.",
    duplicate: "Set by a merge.",
    known_issue: "Set by an incident fix.",
    bug_filed: "Our bug, linked to a filed GitHub issue.",
    no_reply: "The player stopped answering.",
    wont_fix: "Not something we'll change.",
    not_support: "Business requests, suggestions and other non-support asks.",
    spam: "Spam, trolling, empty or accidental tickets.",
};

export const STAFF_RESOLUTIONS: Resolution[] = [
    "fixed",
    "answered",
    "user_error",
    "third_party_mod",
    "player_setup",
    "unsupported",
    "self_resolved",
    "bug_filed",
    "no_reply",
    "wont_fix",
    "not_support",
    "spam",
];

export const RULE_RESOLUTIONS: Resolution[] = STAFF_RESOLUTIONS.filter((value) => value !== "no_reply");

export function resolutionLabel(resolution: Resolution | string | null | undefined): string {
    if (!resolution) return "None";
    return RESOLUTION_LABELS[resolution as Resolution] ?? resolution;
}

export const CHANNEL_LABELS: Record<Channel, string> = {
    discord: "Discord",
    ingame: "In game",
    launcher: "Launcher",
    panel: "Panel",
};

export const SOURCES: Channel[] = ["discord", "ingame", "launcher"];

export const OWNERSHIP_LABELS: Record<Ownership, string> = {
    agent: "Agent",
    up_for_grabs: "Up for grabs",
    claimed: "Claimed",
    assigned: "Assigned",
    mine: "Mine",
    stale: "Stale",
    escalated: "Escalated",
};

export const REQUEST_LABELS: Record<RequestKind, string> = {
    latest_log: "Latest log",
    crash_report: "Crash report",
    launcher_log: "Launcher log",
    hs_err: "hs_err log",
    spark_profile: "Spark profile",
    screenshot: "Screenshot",
    mod_list: "Mod list",
};

export const REQUEST_KINDS = Object.keys(REQUEST_LABELS) as RequestKind[];

export const MODE_LABELS: Record<AgentMode, string> = {
    off: "Off",
    shadow: "Shadow",
    draft: "Draft",
    send: "Send",
};

export const MODE_HINTS: Record<AgentMode, string> = {
    off: "Frost doesn't touch these tickets.",
    shadow: "Frost writes drafts as notes. Nothing reaches the player.",
    draft: "Like shadow, and the feed shows Draft ready so someone checks it.",
    send: "Frost replies to the player.",
};

export const HANDOFF_REASONS: Record<string, string> = {
    asked_for_person: "Asked for a person",
    human_only: "Human-only work",
    data_loss: "Data loss or account security",
    reopened_twice: "Reopened twice",
    repeat_tickets: "Third ticket on the same thing this week",
    cap: "Ownership or daily turn cap",
    budget: "Hit the token budget",
    agent_error: "Agent error",
    agent_timeout: "Agent didn't answer in time",
    agent_paused: "Paused or out of budget",
    pacing: "Close to today's Frost budget",
    pool_exhausted: "No Frost credit left",
    hourly_cap: "Hourly turn cap",
    guardrail: "Guardrail hold",
    screened: "Screened",
    not_sure: "Not sure",
    going_nowhere: "Wasn't getting anywhere",
    two_fixes_failed: "Two fixes didn't work",
    upset: "Player is upset with support",
    not_this_incident: "Not this incident",
    agent_off: "Agent off for this category",
    self_harm: "Self-harm or threats",
    human: "Asked for a person",
};

export function lower(value: string): string {
    return value ? value.slice(0, 1).toLowerCase() + value.slice(1) : value;
}

export function handoffLabel(reason: string | null | undefined): string {
    if (!reason) return "";
    return HANDOFF_REASONS[reason] ?? reason.replace(/_/g, " ");
}

export const ALERT_LABELS: Record<string, string> = {
    bot_service_disconnected: "The support bot service is disconnected",
    bot_gateway_disconnected: "A support bot is disconnected",
    agent_cap_paused: "Frost paused",
    agent_kill_switch: "The kill switch is on",
    agent_watchdog: "Frost missed a reply",
    agent_circuit_breaker: "The circuit breaker turned Frost off",
    agent_auto_downgrade: "A category dropped to draft",
    agent_pacing_step: "Daily pacing stepped up",
    agent_key_switch: "The key pool moved to the next organization",
    key_pool_overflow: "The key pool reached the overflow organization",
    agent_pool_exhausted: "The key pool is empty",
    incident_overflow_reconfirm: "Incident overflow needs re-confirming",
    release_checks_failing: "Release checks are failing",
    incident_candidate: "Possible incident",
    kb_gap: "Frost couldn't find an answer in the KB",
    delivery_failed: "A Discord reply couldn't be delivered",
    not_me_unlink: "A player pressed Not me and unlinked Discord",
    fixed_version_unanswered: "Fixed in which version? has waited 14 days",
    audit_runs_failing: "The daily audit failed twice in a row",
    github_failing: "GitHub filing failed three times in a row",
    escalation_unreachable: "No maintainer can be notified about an escalation",
    escalation_overdue: "An escalation has waited 72 h",
    incident_fix_unreached: "An incident fix hasn't reached some players after 14 days",
    github_app_suspended: "The GitHub app was suspended",
    safety_threat: "A player may be in danger",
    admin_alert: "Admin alert",
};

export function alertLabel(kind: string): string {
    return ALERT_LABELS[kind] ?? kind.replace(/_/g, " ");
}

export const NOTIFY_LABELS: Record<NotifyKind, string> = {
    new_ticket: "New tickets",
    owner_reply: "Replies on my tickets",
    assigned: "Assigned to me",
    mention: "Mentions",
    escalation: "Escalations",
    release_warning: "Release warnings",
    overdue: "Overdue",
    delivery_failed: "Couldn't deliver",
    alert: "Alerts",
    test_build_result: "Test build answers",
    issue_alert: "Issue alerts",
    admin_alert: "Admin alerts",
};

export const LANGUAGES: Record<string, string> = {
    en: "English",
    de: "German",
    es: "Spanish",
    fr: "French",
    pl: "Polish",
    pt: "Portuguese",
    tr: "Turkish",
    ru: "Russian",
};

export function languageLabel(code: string | null | undefined): string {
    if (!code) return "Unknown";
    if (LANGUAGES[code]) return LANGUAGES[code];
    return /^[a-z]{2,3}$/.test(code) ? (new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code) : code;
}

export function slotLabel(slot: number): string {
    return `Polyfrost Support ${slot}`;
}
