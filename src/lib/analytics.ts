/**
 * Types and helpers for the `/v1/analytics/*` endpoints, mirroring the schemas
 * in the Poly+ API (v1) OpenAPI document.
 */

import { apiFetch } from "@/lib/session";

const ANALYTICS_PREFIX = "/v1/analytics";

/* ------------------------------------------------------------------ types */

export interface AnalyticsPeriod {
    start?: string | null;
    end?: string | null;
}

export interface OwnedItemsDistribution {
    "0": number;
    "1": number;
    "2_5": number;
    "6_10": number;
    "11_plus": number;
}

export interface OwnedItemsPerUser {
    total_owned_items: number;
    average_per_user: number;
    users_with_any: number;
    items_acquired: number;
    distribution: OwnedItemsDistribution;
}

export interface Playtime {
    total_seconds: number;
    average_seconds_per_user: number;
    last_30d_seconds: number;
    total_sessions: number;
}

export interface LinkedAccountTotals {
    /** Links held at the end of the period. */
    total_links: number;
    /** Users holding at least one link at the end of the period. */
    linked_users: number;
}

export interface OverviewResponse {
    period: AnalyticsPeriod;
    total_users: number;
    new_users: number;
    monthly_active_users: number;
    owned_items_per_user: OwnedItemsPerUser;
    playtime: Playtime;
    /** Absent on deployments older than linked account analytics. */
    linked_accounts?: LinkedAccountTotals | null;
}

export interface DailyPoint {
    day: string;
    dau: number;
    wau: number;
    mau: number;
    /** Distinct players who logged in, whether or not they played. */
    logins: number;
    new_users: number;
    returning_users: number;
    total_users: number;
    playtime_seconds: number;
    sessions: number;
    cosmetics_acquired: number;
    cosmetics_acquired_paid: number;
    cosmetics_acquired_free: number;
    cosmetics_acquired_granted: number;
    /** Sales counts: null without View revenue. */
    transactions_completed: number | null;
    /** Sales made that day that were later refunded in full. */
    transactions_refunded: number | null;
    transactions_partially_refunded: number | null;
    transactions_charged_back: number | null;
    gift_transactions: number | null;
    friend_requests_sent: number;
    friend_requests_accepted: number;
    friendships_created: number;
    blocks_created: number;
    messages_sent: number;
    game_sessions_created: number;
    session_invites_sent: number;
    session_invites_accepted: number;
    tracked_link_hits: number;
}

export interface DailyResponse {
    start: string;
    end: string;
    /** Last day the rollup job treats as final; later rows still move. */
    computed_through?: string | null;
    days: DailyPoint[];
}

export interface RetentionPoint {
    day_offset: number;
    retained: number;
    /** `retained / cohort_size`, in 0.0..=1.0. */
    rate: number;
}

export interface RetentionCohort {
    cohort_day: string;
    cohort_size: number;
    offsets: RetentionPoint[];
}

export interface RetentionResponse {
    start: string;
    end: string;
    cohorts: RetentionCohort[];
}

export interface HeatmapCell {
    /** ISO weekday, 1 = Monday. */
    dow: number;
    /** UTC hour, 0-23. */
    hour_of_day: number;
    playtime_seconds: number;
    /** Summed across the weeks in the period, so not a distinct player count. */
    active_players: number;
    sessions_started: number;
    peak_concurrent: number;
}

export interface ActivityPoint {
    hour_start: string;
    playtime_seconds: number;
    active_players: number;
    sessions_started: number;
    peak_concurrent: number;
}

export interface ActivityResponse {
    start: string;
    end: string;
    /** Populated when `shape=heatmap`. */
    heatmap?: HeatmapCell[] | null;
    /** Populated when `shape=series`. */
    series?: ActivityPoint[] | null;
    /** The busiest bucket by active players, if there was any activity. */
    busiest?: HeatmapCell | null;
}

export interface SessionLengthBucket {
    min_seconds: number;
    /** Absent on the final, open-ended bucket. */
    max_seconds?: number | null;
    sessions: number;
}

export interface SessionPercentiles {
    p50_seconds?: number | null;
    p90_seconds?: number | null;
    p99_seconds?: number | null;
}

export interface PeakConcurrent {
    players: number;
    hour_start: string;
}

export interface SessionsResponse {
    start: string;
    end: string;
    sessions: number;
    percentiles: SessionPercentiles;
    distribution: SessionLengthBucket[];
    peak_concurrent?: PeakConcurrent | null;
}

export type CatalogSort = "views" | "acquisitions" | "conversion";

export interface CatalogEntry {
    cosmetic_id: number;
    name?: string | null;
    views: number;
    acquisitions: number;
    /** Purchases that charged money, priced from the line that delivered it. */
    acquisitions_paid: number;
    /** Purchases whose line came to zero. */
    acquisitions_free: number;
    acquisitions_granted: number;
    /** A line's total shared evenly between the cosmetics it delivered. */
    revenue_minor?: number | null;
    /** Acquisitions taken back because the buyer asked for their money. */
    refunded?: number | null;
    /** Acquisitions taken back because the buyer disputed the payment. */
    charged_back?: number | null;
    /** `acquisitions / views`, absent when the cosmetic was never viewed. */
    conversion?: number | null;
    /** From the most recent weekly snapshot at or before `end`. */
    owners?: number | null;
    equipped?: number | null;
    /** `equipped / owners`: how many owners actually wear it. */
    shelf_rate?: number | null;
}

export interface CatalogResponse {
    start: string;
    end: string;
    cosmetics: CatalogEntry[];
}

export interface MonetizationDay {
    day: string;
    gross_revenue_minor: number;
    refund_amount_minor: number;
    chargeback_amount_minor: number;
    discount_amount_minor: number;
    transactions_completed: number;
    transactions_refunded: number;
    transactions_partially_refunded: number;
    transactions_charged_back: number;
    paying_users: number;
    gift_transactions: number;
}

export interface MonetizationResponse {
    start: string;
    end: string;
    gross_revenue_minor: number;
    refund_amount_minor: number;
    chargeback_amount_minor: number;
    /**
     * Gross booked in the period minus refunds and chargebacks processed in
     * it. Both are booked on the day they were processed, not the day of the
     * original sale.
     */
    net_revenue_minor: number;
    discount_amount_minor: number;
    /** Sales made in the period, including ones refunded later. */
    transactions_completed: number;
    /** Sales made in the period that have since been refunded in full. */
    transactions_refunded: number;
    /** Refunded in part only, so some of their cosmetics are still owned. */
    transactions_partially_refunded: number;
    /** Disputed with the buyer's bank. */
    transactions_charged_back: number;
    gift_transactions: number;
    /** Distinct payers per day, summed. Not distinct across the period. */
    paying_user_days: number;
    days: MonetizationDay[];
}

export interface ClientBreakdown {
    /** Empty when the client did not report this field. */
    value: string;
    /** Summed across days, so a player active on several days counts once per day. */
    player_days: number;
}

export interface ClientsResponse {
    start: string;
    end: string;
    client_versions: ClientBreakdown[];
    minecraft_versions: ClientBreakdown[];
    loaders: ClientBreakdown[];
    operating_systems: ClientBreakdown[];
    /** ISO 3166-1 alpha-2 codes. Absent on deployments older than geo logging. */
    countries?: ClientBreakdown[] | null;
}

export interface ModUsage {
    mod_id: string;
    players: number;
}

export interface ModsResponse {
    start: string;
    end: string;
    /** Players whose latest mod report falls in the period. */
    reporting_players: number;
    mods: ModUsage[];
}

export interface PerfDay {
    day: string;
    minecraft_version: string;
    players: number;
    median_fps: number;
    low1_fps: number;
    low01_fps: number;
}

export interface PerfDailyResponse {
    start: string;
    end: string;
    all_versions: string;
    releases: { client_version: string; day: string }[];
    days: PerfDay[];
}

export interface PerfRegression {
    minecraft_version: string;
    loader: string;
    mod_id: string;
    kind: "update" | "added" | "removed";
    bundle: string[];
    adjusted_ratio: number | null;
    from_version: string;
    to_version: string;
    metric: string;
    pairs: number;
    ratio: number;
    solo_pairs: number;
    solo_ratio: number | null;
    detected_at: string;
    updated_at: string;
}

export interface PerfResponse {
    regressions: PerfRegression[];
}

export interface PerfAfkResponse {
    reports: number;
    totals: Record<string, number>;
}

export interface PerfProfile {
    id: string;
    created_at: string;
    client_version: string;
    minecraft_version: string;
    loader: string;
    pack_hash: string;
    seconds: number;
    size_bytes: number;
}

export interface ProviderLinks {
    provider: string;
    /** Held at the end of the period. */
    links: number;
    new_links: number;
}

export interface LinkDay {
    day: string;
    new_links: number;
    /** Held at the end of the day. */
    total_links: number;
}

export interface LinkedAccountsResponse extends LinkedAccountTotals {
    start: string;
    end: string;
    new_links: number;
    providers: ProviderLinks[];
    /** One entry per day of the period, gaps included. */
    days: LinkDay[];
}

export interface HealthResponse {
    rolled_up_days: number;
    finalized_through?: string | null;
    last_run_at?: string | null;
    last_run_ms?: number | null;
    last_error?: string | null;
    /** Days between the watermark and today. */
    watermark_age_days?: number | null;
    /** First day the rollup has a row for */
    earliest_day?: string | null;
}

/**
 * Websockets open right now. Counted in memory per backend process, so it
 * resets on restart and only covers the instance that answered.
 */
export interface RealtimeResponse {
    total: number;
    /** Held by a game client that reported mod/platform details at login. */
    game: number;
    other: number;
}

/* ------------------------------------------------------------------ fetch */

export type QueryParams = Record<string, string | number | null | undefined>;

export async function analyticsGet<T>(
    env: string,
    path: string,
    params: QueryParams = {},
): Promise<T> {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === null || value === undefined || value === "") continue;
        search.set(key, String(value));
    }

    const res = await apiFetch({ env }, `${ANALYTICS_PREFIX}${path}?${search}`);
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`${res.status} ${text}`.trim());
    }
    return (await res.json()) as T;
}

/* ------------------------------------------------------------------ dates */

/** Today as a `YYYY-MM-DD` UTC day — the same calendar the API buckets on. */
export function utcToday(): string {
    return new Date().toISOString().slice(0, 10);
}

export function shiftDay(day: string, delta: number): string {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + delta);
    return date.toISOString().slice(0, 10);
}

export function utcMonthStart(): string {
    return `${utcToday().slice(0, 7)}-01`;
}

/** Inclusive day count, so a single day spans 1. */
export function daySpan(start: string, end: string): number {
    const from = Date.parse(`${start}T00:00:00Z`);
    const to = Date.parse(`${end}T00:00:00Z`);
    if (Number.isNaN(from) || Number.isNaN(to)) return 0;
    return Math.floor((to - from) / 86_400_000) + 1;
}

/* -------------------------------------------------------------- formatting */

export function formatNumber(value: number): string {
    return value.toLocaleString();
}

export function formatCompact(value: number): string {
    if (Math.abs(value) < 1000) {
        return Number.isInteger(value) ? String(value) : value.toFixed(1);
    }
    return value.toLocaleString(undefined, {
        notation: "compact",
        maximumFractionDigits: 1,
    });
}

export function formatDuration(totalSeconds: number): string {
    const seconds = Math.max(0, Math.round(totalSeconds));
    if (seconds < 60) return `${seconds}s`;

    const days = Math.floor(seconds / 86_400);
    const hours = Math.floor((seconds % 86_400) / 3_600);
    const minutes = Math.floor((seconds % 3_600) / 60);

    const parts: string[] = [];
    if (days) parts.push(`${days}d`);
    if (hours) parts.push(`${hours}h`);
    if (minutes && !days) parts.push(`${minutes}m`);
    return parts.join(" ") || `${seconds}s`;
}

/** Seconds as fractional hours — the unit playtime charts are plotted in. */
export function toHours(seconds: number): number {
    return seconds / 3_600;
}

export function formatHours(hours: number): string {
    const rounded = Math.round(hours * 10) / 10;
    return `${rounded.toLocaleString(undefined, { maximumFractionDigits: 1 })}h`;
}

export function percent(part: number, whole: number): string {
    if (whole <= 0) return "0%";
    return `${((part / whole) * 100).toFixed(1)}%`;
}

/** A 0..1 rate as a percentage. */
export function formatRate(rate: number, digits = 1): string {
    return `${(rate * 100).toFixed(digits)}%`;
}

/**
 * Minor units as a major-unit amount. The API does not report which currency
 * the amounts are in, so no symbol is attached.
 */
export function formatMinor(minor: number): string {
    return (minor / 100).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

/** Carries the year whenever the day is not in the current one. */
export function formatDayLabel(day: string): string {
    const date = new Date(`${day}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return day;
    const thisYear = date.getUTCFullYear() === new Date().getUTCFullYear();
    return date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        ...(thisYear ? {} : { year: "numeric" }),
        timeZone: "UTC",
    });
}

export function formatBytes(bytes: number): string {
    return bytes < 1024 * 1024
        ? `${(bytes / 1024).toFixed(1)} KB`
        : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDateTime(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
    });
}

export const WEEKDAYS = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
] as const;

/** ISO weekday (1 = Monday) as a short name. */
export function weekdayName(dow: number): string {
    return WEEKDAYS[(dow - 1 + 7) % 7] ?? String(dow);
}

export function formatHourOfDay(hour: number): string {
    return `${String(hour).padStart(2, "0")}:00`;
}

/** A session-length bucket as a readable range, e.g. `5–15m` or `4h+`. */
export function formatBucketLabel(bucket: SessionLengthBucket): string {
    const label = (seconds: number) =>
        seconds >= 3_600
            ? `${Math.round(seconds / 3_600)}h`
            : `${Math.round(seconds / 60)}m`;

    if (bucket.max_seconds === null || bucket.max_seconds === undefined) {
        return `${label(bucket.min_seconds)}+`;
    }
    return `${label(bucket.min_seconds)}–${label(bucket.max_seconds)}`;
}

/**
 * The quietest weekday/hour bucket by active players, or null when the range
 * had no activity at all. Slots missing from the heatmap count as zero, so an
 * hour nobody played counts as quieter than the lowest reported one.
 */
export function quietestCell(cells: HeatmapCell[]): HeatmapCell | null {
    if (cells.length === 0) return null;
    const lookup = new Map(
        cells.map((cell) => [`${cell.dow}:${cell.hour_of_day}`, cell]),
    );
    let quietest: HeatmapCell | null = null;
    for (let dow = 1; dow <= 7; dow++) {
        for (let hour = 0; hour < 24; hour++) {
            const cell = lookup.get(`${dow}:${hour}`) ?? {
                dow,
                hour_of_day: hour,
                playtime_seconds: 0,
                active_players: 0,
                sessions_started: 0,
                peak_concurrent: 0,
            };
            if (!quietest || cell.active_players < quietest.active_players) {
                quietest = cell;
            }
        }
    }
    return quietest;
}
