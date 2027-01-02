export type TicketStatus = "open" | "pending" | "on_hold" | "resolved" | "closed";

export type Channel = "discord" | "ingame" | "launcher" | "panel";

export type Ownership = "agent" | "up_for_grabs" | "claimed" | "assigned" | "mine" | "stale" | "escalated";

export type Resolution =
    | "fixed"
    | "answered"
    | "user_error"
    | "third_party_mod"
    | "player_setup"
    | "unsupported"
    | "self_resolved"
    | "duplicate"
    | "known_issue"
    | "bug_filed"
    | "no_reply"
    | "wont_fix"
    | "not_support"
    | "spam";

export type Category =
    | "crash"
    | "bug"
    | "performance"
    | "how_to"
    | "cosmetics_store"
    | "account"
    | "feature_request"
    | "partnership"
    | "appeal"
    | "other";

export type AuthorKind = "contact" | "staff" | "system" | "auto" | "agent";

export type MessageDelivery = "sent" | "held" | "dropped";

export type DraftState = "pending" | "sent" | "superseded";

export type AttachmentKind = "log" | "crash_report" | "screenshot" | "file";

export type AttachmentStorage = "stored" | "discord_ref";

export type RequestKind =
    | "latest_log"
    | "crash_report"
    | "launcher_log"
    | "hs_err"
    | "spark_profile"
    | "screenshot"
    | "mod_list";

export type RequestStatus = "open" | "fulfilled" | "cancelled" | "declined";

export type AgentMode = "off" | "shadow" | "draft" | "send";

export type IssueState = "draft" | "open" | "closed_completed" | "closed_not_planned" | "closed_duplicate";

export type IncidentStatus = "active" | "fixed" | "closed";

export type LinkApprovalStatus = "open" | "approved" | "denied" | "expired" | "cancelled";

export type ReleaseSource = "modrinth" | "github_releases" | "self" | "none" | "oneclient_bundles";

export type RuleMode = "suggest" | "auto_reply";

export type PointerMode = "off" | "shadow" | "send";

export type PointerStatus = "logged" | "pending" | "sent" | "failed" | "deleted";

export type ExampleLabel = "yes" | "no";

export type ExampleSource = "seed" | "not_a_question" | "review";

export type InstallAction = "downloaded" | "installed" | "removed";

export type ReviewSource = "sample" | "flag" | "thumbs_down" | "reopen" | "canary";

export type FlagKind = "wrong" | "tone" | "unsafe";

export type ReviewVerdict = "good" | "wrong" | "harmful";

export type NotifyKind =
    | "new_ticket"
    | "owner_reply"
    | "assigned"
    | "mention"
    | "escalation"
    | "release_warning"
    | "overdue"
    | "delivery_failed"
    | "alert"
    | "test_build_result"
    | "issue_alert"
    | "admin_alert";

export interface Page<T> {
    items: T[];
    next: string | null;
}

export interface TicketPage extends Page<TicketSummary> {
    incident_hidden?: number;
}

export interface TicketSummary {
    id: string;
    number: number;
    subject: string;
    status: TicketStatus;
    category: string | null;
    source: Channel;
    ownership: Ownership;
    assignee_id: number | null;
    assignee_name: string | null;
    contact_id: string;
    contact_name: string | null;
    priority: number;
    tags: string[];
    language: string | null;
    project_ids: string[];
    incident_id: string | null;
    resolution: Resolution | null;
    resolution_detail: string | null;
    suggested_resolution: Resolution | null;
    rating: number | null;
    escalated_at: string | null;
    escalated_to?: { id: number; name: string | null } | null;
    handover_requests?: HandoverRequest[];
    snoozed_until: string | null;
    agent_paused_until: string | null;
    up_for_grabs_since: string | null;
    unreachable: boolean;
    solving: boolean;
    previous_ticket_id: string | null;
    created_at: string;
    updated_at: string;
    first_response_at: string | null;
    resolved_at: string | null;
    closed_at: string | null;
    handoff_reason?: string | null;
    last_activity_at?: string | null;
    last_agent_action?: string | null;
    unread?: boolean;
    owner_away?: boolean;
    owned_at?: string | null;
    owner_last_reply_at?: string | null;
    releases_at?: string | null;
    player_says_solved?: boolean;
    draft_ready?: boolean;
    info_gathering?: boolean;
    contact_avatar?: string | null;
    contact_uuid?: string | null;
    contact_discord?: boolean;
    agent_typing?: boolean;
    snooze_release?: { project_id: string; mod_id?: string | null; version: string } | null;
}

export interface WaitEstimate {
    hours: number | null;
    median_minutes: number | null;
    sample: number;
    min_sample: number;
    hour_utc: number | null;
    cover_hours_utc: [number, number];
    in_cover: boolean;
    line: string | null;
    computed_at: string | null;
}

export type DataExportStatus = "running" | "ready" | "failed" | "expired";

export interface DataExport {
    id: string;
    contact_id: string;
    requested_by: number | null;
    requested_by_name?: string | null;
    reason: string;
    status: DataExportStatus;
    size_bytes: number | null;
    created_at: string;
    ready_at: string | null;
    expires_at: string | null;
    downloaded_at: string | null;
    downloaded_by?: { id: number; username: string | null } | null;
    failure_reason?: string | null;
    url: string | null;
    url_expires_at: string | null;
}

export interface StaffContact {
    id: string;
    display_name: string;
    discord_user_id: string | null;
    linked: boolean;
    blocked_until: string | null;
    block_reason: string | null;
    created_at: string;
    discord_username?: string | null;
    guild_joined_at?: string | null;
}

export interface LinkedUser {
    id: number;
    uuid: string;
    username: string | null;
    created_at: string;
    first_login_at: string | null;
    blacklisted: boolean;
}

export type Reaction = "thumbs_up" | "heart";

export interface StaffMessage {
    id: number;
    ticket_id: string;
    author_kind: AuthorKind;
    author_user_id: number | null;
    author_name: string | null;
    author_account_name?: string | null;
    channel: Channel;
    content: string;
    /** The messages it went out as on Discord, when it was split by line. */
    lines?: string[];
    internal: boolean;
    to_agent: boolean;
    macro_id: string | null;
    delivery: MessageDelivery;
    draft_state: DraftState | null;
    draft_actions: DraftActions | null;
    awaiting_choice: boolean;
    reply_to_id?: number | null;
    reaction?: Reaction | null;
    on_discord: boolean;
    attachment_ids: string[];
    created_at: string;
    queued_at: string | null;
    edited_at: string | null;
    deleted_at: string | null;
    maintainer?: boolean;
    flagged?: FlagKind | null;
    merged_into_id?: string | null;
}

export interface DraftUpdateFields {
    category?: string;
    project_ids?: string[];
    tags?: string[];
    language?: string;
    priority?: number;
    status?: TicketStatus;
    resolution?: Resolution;
    resolution_detail?: string;
    snoozed_until?: string;
    snooze_release?: { project_id: string; mod_id?: string | null; version: string };
}

export type DraftAction =
    | { kind: "update"; fields?: DraftUpdateFields }
    | { kind: "requests"; kinds?: RequestKind[] }
    | { kind: "release_watch"; project_id: string; mod_id?: string | null; version: string; message?: string | null }
    | { kind: "release_watch_remove"; watch_id: string }
    | { kind: "issue_linked"; issue_id: string }
    | { kind: "escalate"; question?: string }
    | { kind: "incident"; incident_id: string };

export interface DraftActions {
    turn_id?: string;
    actions?: DraftAction[];
}

export interface DraftSent {
    message_id: number;
    actions_applied: number;
    delivery: "sent" | "held";
    approval_ids?: string[];
}

export interface LogNotes {
    notes: { line: number; reason: string }[];
    partial: boolean;
    created_at: string;
}

export interface StaffAttachment {
    id: string;
    message_id: number;
    kind: AttachmentKind;
    storage: AttachmentStorage;
    file_name: string;
    content_type: string;
    size_bytes: number;
    redacted: boolean;
    download_only?: boolean;
    ready: boolean;
    gone_at: string | null;
    created_at: string;
}

export interface TicketEvent {
    id: number;
    kind: string;
    actor_user_id: number | null;
    actor_name: string | null;
    data: Record<string, unknown>;
    created_at: string;
}

export interface ClientInfo {
    source?: "game" | "launcher";
    mc_version?: string;
    loader?: string;
    polyplus_version?: string;
    os?: string;
    arch?: string;
    java?: string;
    renderer?: "vulkan" | "opengl" | string;
    gpu_vendor?: string;
    gpu_model?: string;
    allocated_ram_mb?: number;
    system_ram_mb?: number;
    launcher?: string;
    instance_type?: string;
    mod_list_hash?: string;
    polyfrost_mods?: { id: string; version: string }[];
    third_party_mod_count?: number;
    [key: string]: unknown;
}

export interface LogException {
    type: string;
    message: string | null;
    at?: string | null;
}

export type LogKind = "game_log" | "crash_report" | "hs_err" | "launcher_log";

export interface LogMod {
    id: string;
    version?: string;
}

/** How the log's mods differ from the OneClient modpack for that version and loader. */
export interface PackDiff {
    added: LogMod[];
    missing: { id: string; name?: string }[];
    changed: { id: string; version: string; pack_file: string }[];
}

export interface LogSummary {
    kind?: LogKind | null;
    message_id?: number | null;
    attachment_id?: string | null;
    file_name?: string | null;
    minecraft_version?: string | null;
    loader?: string | null;
    loader_version?: string | null;
    java?: string | null;
    os?: string | null;
    renderer?: string | null;
    gpu?: string | null;
    launcher?: string | null;
    mods?: { polyfrost?: LogMod[]; bundled?: LogMod[]; player_added?: LogMod[] } | null;
    pack_diff?: PackDiff | null;
    suspected_mod?: string | null;
    suspected?: { id: string; name?: string | null; version?: string | null } | null;
    signatures?: string[] | null;
    exception?: LogException | null;
    fingerprint?: string | null;
    parsed_at?: string | null;
}

export interface SupportRequest {
    id: string;
    ticket_id: string;
    kind: RequestKind;
    status: RequestStatus;
    requested_by: number | null;
    requested_by_name?: string | null;
    agent: boolean;
    attachment_id: string | null;
    spark_url: string | null;
    created_at: string;
    fulfilled_at: string | null;
}

export interface ReleaseWatch {
    id: string;
    ticket_id: string;
    project_id: string;
    mod_id: string | null;
    version: string;
    message: string | null;
    source: "staff" | "agent" | "test_build" | "issue";
    test_build_id: string | null;
    fired_at: string | null;
}

export interface LinkedIssue {
    id: string;
    project_id: string | null;
    repo: string;
    number: number | null;
    url: string | null;
    title: string;
    state: IssueState;
    pr_url: string | null;
    pr_state: string | null;
    gone_at: string | null;
    gone_reason: "deleted" | "transferred_out" | null;
    fixed_in_version?: string | null;
}

export interface HandoverRequest {
    id: number;
    requester_id: number;
    requester_name: string | null;
    created_at: string;
}

export interface LinkApproval {
    id: string;
    ticket_id: string;
    ticket_number?: number;
    message_id: number;
    url: string;
    host: string;
    link_text?: string | null;
    text_names_other_site?: boolean;
    shared_host?: boolean;
    held_reply?: string | null;
    reason?: string | null;
    suggest_site?: boolean;
    status: LinkApprovalStatus;
    decided_by: number | null;
    always_allow: boolean;
    created_at: string;
    expires_at: string;
    decided_at: string | null;
}

export type TestBuildReport = "fixed" | "still_broken";

export type TestBuildOutcome = "fixed" | "still_broken" | "new_problem";

export interface TestBuildAnswer {
    contact_id: string;
    contact_name: string | null;
    outcome: TestBuildOutcome;
    previous_outcome?: TestBuildOutcome | null;
    channel: Channel;
    updated_at: string;
}

export type TestBuildAskChannel = "discord" | "launcher" | "game";

export interface TestBuildResults {
    fixed: number;
    still_broken: number;
    new_problem: number;
    no_answer: number;
}

export interface TestBuildLastWord {
    name: string | null;
    at: string;
    text: string;
}

export interface TestBuildBatchIssue {
    id: string;
    repo: string;
    number: number;
}

export interface TestBuild {
    id: string;
    ticket_id: string;
    ticket_number?: number | null;
    ticket_numbers?: number[];
    batch_id?: string | null;
    batch_tickets?: number | null;
    batch_issue?: TestBuildBatchIssue | null;
    contact_name?: string | null;
    contact_uuid?: string | null;
    report?: TestBuildReport | null;
    last_word?: TestBuildLastWord | null;
    project_id: string;
    project_name?: string | null;
    label: string;
    file_name: string;
    sha256: string;
    size_bytes: number;
    uploaded_by: number | null;
    uploaded_by_name?: string | null;
    target_version: string | null;
    target_set_at?: string | null;
    mod_id: string | null;
    bad: boolean;
    bad_reason: string | null;
    released_at: string | null;
    created_at: string;
    expires_at: string;
    sent_at?: string | null;
    ask_channel?: TestBuildAskChannel | null;
    asks_at?: string | null;
    asked_at?: string | null;
    installs?: TestBuildInstall[];
    answers?: TestBuildAnswer[];
    results?: TestBuildResults;
}

export interface TestBuildInstall {
    contact_id: string;
    contact_name: string | null;
    instance_id: string | null;
    instance_name?: string | null;
    action: InstallAction;
    reason: string | null;
    updated_at: string;
}

export interface TicketDetail extends TicketSummary {
    view: "full" | "maintainer";
    can_manage: boolean;
    can_note: boolean;
    client_info: ClientInfo | null;
    log_summary: LogSummary | null;
    agent_notes: string | null;
    persona: string | null;
    ai_disclosed: boolean;
    contact: StaffContact | null;
    user: LinkedUser | null;
    messages: StaffMessage[];
    attachments: StaffAttachment[];
    events: TicketEvent[];
    requests?: SupportRequest[];
    release_watches?: ReleaseWatch[];
    issues?: LinkedIssue[];
    test_builds?: TestBuild[];
    link_approvals?: LinkApproval[];
    watching?: boolean;
    info_gathering_since?: string | null;
    solve_check?: { choice: "fixed" | "self_resolved"; asked_at: string | null } | null;
    owner_last_reply_at?: string | null;
    owned_at?: string | null;
    releases_at?: string | null;
    agent_cutoff_until?: string | null;
    snooze_release?: { project_id: string; mod_id?: string | null; version: string } | null;
    agent_typing?: boolean;
    escalation_note?: string | null;
}

export interface TicketQuery {
    status?: string;
    ownership?: Ownership;
    assignee?: number;
    category?: string;
    project?: string;
    incident?: string;
    tag?: string;
    exclude_tags?: string;
    watching?: "true";
    source?: Channel;
    language?: string;
    q?: string;
    sort?: "escalated";
    cursor?: string;
}

export interface TicketUpdate {
    subject?: string;
    status?: TicketStatus;
    resolution?: Resolution;
    resolution_detail?: string;
    suggested_resolution?: Resolution | null;
    category?: string;
    project_ids?: string[];
    assignee_id?: number | null;
    priority?: number;
    tags?: string[];
    language?: string | null;
    snoozed_until?: string | null;
    snooze_release?: { project_id: string; mod_id?: string | null; version: string } | null;
}

export interface PostMessage {
    content: string;
    internal?: boolean;
    to_agent?: boolean;
    macro_id?: string;
    as_helper?: boolean;
    triage?: boolean;
    image_ids?: string[];
    reply_to_id?: number;
}

export interface MyLanguages {
    languages: string[];
}

export interface MessageTranslation {
    message_id: number;
    source_language: string;
    content: string;
}

export interface TicketTranslations {
    translations: MessageTranslation[];
    pending: boolean;
}

export interface PostedMessage {
    message: StaffMessage;
    attachments?: StaffAttachment[];
    claimed: boolean;
}

export interface PublicName {
    account_name: string;
    public_name: string | null;
    shown_name: string;
}

export interface UploadedImage {
    id: string;
    file_name: string;
    content_type: string;
    size_bytes: number;
    expires_at: string;
}

export interface Merged {
    merged: TicketSummary;
    into: TicketSummary;
}

export interface ContactBlock {
    contact_id: string;
    blocked_until: string | null;
    block_reason: string | null;
    indefinite: boolean;
    resolved_ticket_ids: string[];
}

export interface IssueFields {
    title: string;
    summary: string;
    steps: string[];
    expected: string;
    actual: string;
    versions: string;
    logs?: string | null;
    log_attachment_id?: string | null;
    problem_areas?: string | null;
}

export interface Issue {
    id: string;
    project_id: string | null;
    repo: string;
    number: number | null;
    url: string | null;
    title: string;
    state: IssueState;
    draft_reason: "mode" | "cap" | "github_error" | null;
    fields: IssueFields;
    created_at: string;
    filed_at: string | null;
    closed_at?: string | null;
    duplicate_of?: string | null;
    fixed_in_version?: string | null;
    fixed_mod_id?: string | null;
    pr_url?: string | null;
    pr_state?: string | null;
    gone_at?: string | null;
    gone_reason?: "deleted" | "transferred_out" | null;
    ticket_count?: number;
    ticket_ids?: string[];
    ticket_numbers?: number[];
}

export interface NeedsYouItem {
    id: string;
    kind: "fixed_version" | "duplicate_of" | "github_purge" | "scan_data_removal" | "incident_fix";
    issue_id: string | null;
    ticket_id: string | null;
    project_id: string | null;
    incident_id: string | null;
    asked_at: string;
    reasked_at?: string | null;
    data?: { discord_user_id?: string; minecraft_name?: string } | null;
    issue?: Issue | null;
    suggested_version?: string | null;
}

export interface MacroActions {
    status?: TicketStatus;
    resolution?: Resolution;
    resolution_detail?: string;
    tags?: string[];
    requests?: RequestKind[];
}

export interface MacroImage {
    id: string;
    file_name: string;
    content_type: string;
    size_bytes: number;
}

export interface Macro {
    id: string;
    name: string;
    body: string;
    category: string | null;
    actions: MacroActions;
    triage: boolean;
    kb_url: string | null;
    owner_id: number | null;
    reviewed_at: string | null;
    stale: boolean;
    created_by: number | null;
    updated_at: string;
    uses: number;
    resolves?: boolean;
    resolves_as?: Resolution | null;
    images?: MacroImage[];
}

export interface NewMacro {
    name: string;
    body: string;
    category?: string | null;
    actions?: MacroActions;
    triage?: boolean;
    kb_url?: string | null;
    owner_id?: number | null;
}

export interface MacroUpdate extends Partial<NewMacro> {
    reviewed?: boolean;
}

export interface RuleMatch {
    categories?: string[];
    keywords?: string[];
    log_signatures?: string[];
    log_mods?: string[];
    first_message_only: boolean;
}

export interface RuleSet {
    priority?: number;
    tags?: string[];
    project_ids?: string[];
    requests?: RequestKind[];
    resolution?: Resolution;
    resolution_detail?: string;
}

export interface Rule {
    id: string;
    name: string;
    enabled: boolean;
    match: RuleMatch;
    set: RuleSet | null;
    macro_id: string | null;
    mode: RuleMode;
    hits: number;
    accepted: number;
    low_accept_rate: boolean;
    resolves?: boolean;
    resolves_as?: Resolution | null;
    updated_at: string;
}

export interface NewRule {
    name: string;
    enabled?: boolean;
    match: RuleMatch;
    set?: RuleSet | null;
    macro_id?: string | null;
    mode?: RuleMode;
}

export type RuleTestOutcome = "matched" | "other_macro" | "missed";

export interface RuleTestResult {
    checked: number;
    with_log: number | null;
    matched: number;
    staff_sent: number | null;
    missed: number | null;
    tickets: {
        id: string;
        number: number;
        subject: string;
        category: string | null;
        created_at: string;
        outcome?: RuleTestOutcome;
        staff_macro_name?: string;
    }[];
    logs_read: number;
    logs_skipped: number;
    logs_unread: number;
    inconclusive: number;
    slow_logs: number;
    slowest_log_ms: number | null;
    slowest_ticket_number: number | null;
    timed_out: boolean;
}

export interface Suggestion {
    rule_id: string;
    rule_name: string;
    macro_id: string;
    macro_name: string;
    content: string;
    images?: MacroImage[];
    resolves?: boolean;
    resolves_as?: Resolution | null;
    suggested_at: string;
}

export interface SupportStats {
    from: string;
    to: string;
    open_count: number;
    created: number;
    first_reply_secs: { median: number | null; p90: number | null };
    resolution_median_secs: number | null;
    by_category: { category: string | null; count: number }[];
    by_project: { project_id: string; name: string | null; count: number }[];
    by_resolution: { resolution: string; count: number }[];
    rules: { id: string; name: string; enabled: boolean; hits: number; accepted: number }[];
    agent?: AgentStats | null;
}

export interface AgentStats {
    resolved_share: number | null;
    handoffs_by_reason: { reason: string; count: number }[];
    first_reply_secs: { median: number | null; p90: number | null };
    reopen_rate: number | null;
    thumbs_down_rate: number | null;
    flag_rate: number | null;
    cost_per_day: { day: string; cost_usd: number }[];
    cost_per_resolved: number | null;
    kb_gaps: number;
    by_persona?: { persona: string; arm: string; tickets: number; human_requests: number; thumbs_down: number }[];
    by_model?: { model: string; prompt_version: string; turns: number; cost_usd: number }[];
    reconciliation?: SpendReconciliation | null;
}

export interface SpendReconciliation {
    reported_usd: number;
    pulled_usd: number;
    organizations: {
        organization: string;
        reported_usd: number;
        pulled_usd: number;
        differs: boolean;
        refreshed_at: string | null;
        pulled_at: string | null;
        error: string | null;
    }[];
    days: {
        day: string;
        organization: string;
        reported_usd: number;
        pulled_usd: number;
        complete: boolean;
        differs: boolean;
    }[];
}

export interface KbArticle {
    id: string;
    path: string;
    title: string;
    category: string | null;
    keywords: string[];
    url: string | null;
    last_commit_at: string | null;
    confirmed_by: number | null;
    confirmed_at: string | null;
    fresh: boolean;
}

export interface KbArticles {
    fresh_since: string | null;
    articles: KbArticle[];
}

export interface KbCoverage {
    fresh_since: string | null;
    categories: {
        category: string;
        covered: number;
        total: number;
        topics: {
            macro_id: string;
            name: string;
            kb_url: string | null;
            article_id: string | null;
            article_title: string | null;
            fresh: boolean;
        }[];
    }[];
}

export interface Project {
    id: string;
    slug: string;
    name: string;
    github_repo: string | null;
    release_source: ReleaseSource;
    release_ref: string | null;
    in_oneclient_bundles: boolean;
    mod_ids: string[];
    keywords: string[];
    maintainer_ids: number[];
    maintainer_names?: string[];
    maintainers?: ProjectMaintainer[];
    archived: boolean;
    open_issues?: number;
    filed_today?: number;
    daily_cap?: number;
    agent_mode?: AgentMode | null;
    release_check_failures?: number;
    last_release?: string | null;
}

export interface ProjectMaintainer {
    id: number;
    name: string | null;
    outside: boolean;
    away_until?: string | null;
}

export type NewProject = Omit<
    Project,
    "id" | "maintainer_names" | "maintainers" | "open_issues" | "filed_today" | "daily_cap" | "release_check_failures" | "last_release"
>;

export interface Incident {
    id: string;
    title: string;
    project_id: string | null;
    status: IncidentStatus;
    show_banner: boolean;
    outage: boolean;
    status_url: string | null;
    public_message: string;
    fix_message: string | null;
    match: RuleMatch;
    github_issue_url: string | null;
    fixed_in_version: string | null;
    fixed_mod_id: string | null;
    created_by: number | null;
    created_by_name?: string | null;
    created_at: string;
    fixed_at: string | null;
    ticket_count?: number;
    unresolved_count?: number;
    unread_count?: number;
    hourly?: number[];
    overflow_until?: string | null;
    tickets?: TicketSummary[];
}

export interface NewIncident {
    title: string;
    project_id?: string | null;
    show_banner?: boolean;
    outage?: boolean;
    status_url?: string | null;
    public_message: string;
    match?: RuleMatch;
    github_issue_url?: string | null;
    ticket_ids?: string[];
}

export interface NotifyPrefs {
    new_ticket: { enabled: boolean; projects: string[] };
    owner_reply: boolean;
    assigned: boolean;
    mention: boolean;
    escalation: boolean;
    release_warning: boolean;
    overdue: boolean;
    delivery_failed: boolean;
    alert: boolean;
    test_build_result: boolean;
    issue_alert: boolean;
    admin_alert: boolean;
}

export interface StaffStatus {
    user_id: number;
    max_claims: number;
    claims: number;
    away_until: string | null;
    away_note: string | null;
    notify: NotifyPrefs;
    push: { configured: boolean; public_key: string | null; subscriptions: number };
}

export interface StaffMember {
    id: number;
    name: string;
    uuid: string;
    permissions: number;
    away: boolean;
    away_until: string | null;
    away_note: string | null;
    claims: number;
}

export interface FeedFlag {
    kind: FlagKind | null;
    by_id: number | null;
    by_name: string | null;
    retracted: boolean;
}

export interface FeedAsked {
    id: number;
    name: string | null;
}

export type FeedReason = "up_for_grabs" | "handed_off" | "escalated" | "flagged" | "agent_paused" | "draft_ready" | "link_approval";

export interface FeedOverdue {
    hours: number;
    label: string;
}

export interface FeedTicket {
    summary: TicketSummary;
    reasons: FeedReason[];
    waiting_since: string | null;
    overdue: FeedOverdue | null;
    link_approval_id: string | null;
    draft_message_id: number | null;
    flag: FeedFlag | null;
    asked: FeedAsked | null;
    entered_at: string;
    at: string;
}

export interface FeedAlert {
    id: string;
    kind: string;
    data: Record<string, unknown>;
    created_at: string;
    resolved_at: string | null;
}

export type FeedItem = { kind: "ticket"; ticket: FeedTicket } | { kind: "alert"; alert: FeedAlert };

export interface Feed {
    items: FeedItem[];
}

export interface AgentSettings {
    enabled: boolean;
    mode: AgentMode;
    categories: Record<string, AgentMode>;
    projects: Record<string, AgentMode>;
    caps: {
        replies_per_ticket: number;
        ownership_days: number;
        turns_per_contact_per_day: number;
        turns_per_hour: number;
    };
    budgets: {
        turn_tokens: number;
        turn_log_bytes: number;
        ticket_tokens: number;
        ticket_log_bytes: number;
    };
    pause_minutes: number;
    link_approval_timeout_minutes: number;
    queue_max_per_contact: number;
    watchdog_minutes: number;
    error_trip: number;
    pacing: { step1: number; step2: number; step3: number };
    link_allowlist: string[];
    shared_hosts: string[];
    human_only_keywords: string[];
    money_patterns: string[];
    secret_patterns: string[];
    screening: {
        jailbreak_list: string[];
        cutoff_flags: number;
        cutoff_window_days: number;
        cutoff_days: number;
    };
    key_pool: { organization: string; key_ref: string; grant_day: number; empty_until?: string | null }[];
    overflow: boolean;
    persona_test: boolean;
    pacing_step?: number;
    spend_today_usd?: number;
    budget_today_usd?: number;
}

export interface SettingsHistoryRow {
    id: number;
    key: string;
    before: unknown;
    after: unknown;
    actor_user_id: number | null;
    actor_name: string | null;
    data: { reason?: string; ticket_id?: string; via?: string; client?: string } | null;
    created_at: string;
}

export interface Review {
    id: string;
    ticket_id: string;
    number: number | null;
    subject?: string | null;
    category?: string | null;
    message_id: number | null;
    message_content?: string | null;
    source: ReviewSource;
    flag_kind: FlagKind | null;
    note: string | null;
    created_by: number | null;
    created_by_name?: string | null;
    verdict: ReviewVerdict | null;
    fix_note: string | null;
    reviewed_by: number | null;
    reviewed_by_name?: string | null;
    created_at: string;
    reviewed_at: string | null;
    regression_case_id?: string | null;
}

export interface KbGapRow {
    id: string;
    ticket_id: string | null;
    number: number | null;
    question: string | null;
    created_at: string;
    topic?: string | null;
}

export interface KbGap {
    topic: string;
    count: number;
    questions: { ticket_id: string | null; number: number | null; question: string; created_at: string }[];
}

export interface IncidentCandidate {
    id: string;
    summary: string | null;
    ticket_ids: string[];
    numbers: number[];
    created_at: string;
    resolved_at?: string | null;
}

export interface ReleaseNote {
    id: string;
    project_id: string;
    version: string;
    released_at: string;
    body: string | null;
    source_url: string | null;
    fetched_at: string;
}

export interface DiscordServer {
    channels: { id: string; name: string; kind: string; parent_id: string | null; everyone_can_view: boolean }[];
    roles: { id: string; name: string }[];
}

export interface SupportPanel {
    channel_id: string | null;
    message_id: string | null;
    message_url?: string | null;
    title: string;
    fields: { name: string; value: string }[];
    footer: string;
    emoji: string | null;
    posted_at: string | null;
    posted_by: number | null;
}

export interface PointerSettings {
    mode: PointerMode;
    channels: { kind: "channel" | "category"; id: string }[];
    skip_roles: string[];
    staff_roles: string[];
    log_bots: string[];
    cooldown_hours: number;
}

export interface PointerReply {
    id: string;
    channel_id: string;
    message_id: string;
    author_name: string | null;
    content: string | null;
    replied_to_content: string | null;
    replied_to_author_name: string | null;
    reply_to_author: boolean;
    score: number;
    mode: "shadow" | "send";
    status: PointerStatus;
    open_pressed_at: string | null;
    not_a_question_at: string | null;
    not_a_question_by: "author" | "staff" | null;
    example_id: string | null;
    created_at: string;
}

export interface PointerReplies {
    items: PointerReply[];
    next: string | null;
    counts: { replies: number; open_pressed: number; not_a_question: number; shadow?: number; failed?: number };
}

export interface PointerExample {
    id: string;
    label: ExampleLabel;
    text: string;
    replied_to_text: string | null;
    reply_to_author: boolean;
    source: ExampleSource;
    created_by: number | null;
    created_at: string;
}

export interface StaffEventMessage {
    ticket_id: string;
    number: number;
    message_id: number;
    author_kind: AuthorKind;
    author_user_id: number | null;
    internal: boolean;
    to_agent: boolean;
    edited: boolean;
    deleted: boolean;
    created_at: string;
}

export interface StaffUser {
    id: number;
    name: string;
    uuid?: string;
    away_until?: string | null;
}
