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
    /** Null without View revenue. */
    cosmetics_acquired_paid: number | null;
    cosmetics_acquired_free: number | null;
    cosmetics_acquired_granted: number;
    /** Keyed by order `provider`. */
    cosmetics_acquired_by_provider: Record<string, number>;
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

/** `revenue` falls back to `acquisitions` without View revenue. */
export type CatalogSort = "views" | "acquisitions" | "conversion" | "revenue";

export interface CatalogVariant {
    cosmetic_id: number;
    variant_name?: string | null;
    views: number;
    owners?: number | null;
    equipped?: number | null;
}

/** A variant group, or a cosmetic that has no variants. */
export interface CatalogItem {
    group_id?: number | null;
    cosmetic_id?: number | null;
    name?: string | null;
    type: string;
    /** Summed over a group's variants. */
    views: number;
    /** Distinct players who got the item each day, summed over the period. */
    acquisitions: number;
    acquisitions_granted: number;
    acquisitions_event: number;
    /** Sales figures: null without View revenue. */
    acquisitions_paid?: number | null;
    acquisitions_free?: number | null;
    /** A line's total split evenly over the distinct items it delivered. */
    revenue_minor?: number | null;
    /** Returned order lines, counted on the day they were returned. */
    refunded?: number | null;
    charged_back?: number | null;
    refunded_minor?: number | null;
    charged_back_minor?: number | null;
    conversion?: number | null;
    /** From the latest weekly snapshot on or before `end`. */
    owners?: number | null;
    equipped?: number | null;
    shelf_rate?: number | null;
    variants: CatalogVariant[];
}

export interface CatalogResponse {
    start: string;
    end: string;
    items: CatalogItem[];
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

export interface OrderTotals {
    orders: number;
    paid_orders: number;
    free_orders: number;
    /** Orders with no recorded amount; in `orders` but in neither split. */
    unpriced_orders: number;
    gift_orders: number;
    buyers: number;
    paying_buyers: number;
    /** Buyers whose first order ever is booked in the period. */
    new_buyers: number;
    /** Buyers in the period with two or more orders ever, up to its end. */
    repeat_buyers: number;
    /** Tax included. */
    gross_minor: number;
    tax_minor: number;
    net_of_tax_minor: number;
    discount_minor: number;
    /** Orders with money refunded, booked on the day of the refund. */
    refunds: number;
    refund_minor: number;
    /** Orders disputed, booked on the day the chargeback landed. */
    chargebacks: number;
    chargeback_minor: number;
    /** Gross minus refunds and chargebacks, tax included. */
    net_revenue_minor: number;
    average_paid_order_minor?: number | null;
}

export interface OrderDay {
    day: string;
    orders: number;
    paid_orders: number;
    free_orders: number;
    buyers: number;
    gross_minor: number;
    tax_minor: number;
    discount_minor: number;
    refund_minor: number;
    chargeback_minor: number;
    net_revenue_minor: number;
}

export interface CountryOrders {
    country?: string | null;
    orders: number;
    buyers: number;
    gross_minor: number;
    tax_minor: number;
}

export interface CouponOrders {
    coupon_id: string;
    discount_id?: number | null;
    name?: string | null;
    code?: string | null;
    uses: number;
    discount_minor: number;
}

export interface SaleOrders {
    sale_id: string;
    discount_id?: number | null;
    name?: string | null;
    orders: number;
    units: number;
    gross_minor: number;
    discount_minor: number;
}

export interface CreatorCodeOrders {
    code: string;
    orders: number;
    gross_minor: number;
}

export interface ProductOrders {
    bundle_id?: number | null;
    cosmetic_group_id?: number | null;
    cosmetic_id?: number | null;
    product_id: string;
    name?: string | null;
    orders: number;
    units: number;
    gross_minor: number;
    /** Returned in the period, whenever the lines were sold. */
    refunded_minor: number;
}

export interface OrdersResponse {
    start: string;
    end: string;
    totals: OrderTotals;
    days: OrderDay[];
    countries: CountryOrders[];
    coupons: CouponOrders[];
    sales: SaleOrders[];
    creator_codes: CreatorCodeOrders[];
    products: ProductOrders[];
}

export interface CountrySummary {
    /** ISO 3166-1 alpha-2; empty when unknown. */
    country: string;
    /** Active players summed over the days. */
    active_player_days: number;
    average_daily_active: number;
    share_of_activity: number;
    new_users: number;
    playtime_seconds: number;
    sessions: number;
    average_session_seconds?: number | null;
    playtime_per_active_day_seconds?: number | null;
    peak_concurrent: number;
    /** The UTC hour the country's daily peak fell in most often. */
    usual_peak_hour?: number | null;
    /** Days the country's peak fell in each UTC hour, 0 to 23. */
    peak_hours: number[];
}

export interface CountryDay {
    day: string;
    active_players: number;
    new_users: number;
    playtime_seconds: number;
    sessions: number;
    peak_concurrent: number;
    peak_hour?: number | null;
}

export interface CountriesResponse {
    start: string;
    end: string;
    countries: CountrySummary[];
    /** Only filled when a `country` is asked for. */
    series: CountryDay[];
}

export interface EngagementRetention {
    /** Days after the first login; 0 for `week_2`. */
    day_offset: number;
    /** Players for whom that day is over. */
    eligible: number;
    retained: number;
    rate?: number | null;
}

export interface EngagementBucket {
    /** Seconds for the numeric breakdowns, a country code for `by_country`. */
    from: string;
    /** Exclusive upper bound in seconds; null on the last bucket and for countries. */
    to?: string | null;
    players: number;
    /** Days 1, 7, 14 and 30. */
    retention: EngagementRetention[];
    /** Played again on any of days 7 to 13. */
    week_2: EngagementRetention;
}

export interface EngagementResponse {
    start: string;
    end: string;
    /** First login in the period, first week over. */
    players: number;
    by_first_week_playtime: EngagementBucket[];
    by_first_week_session_length: EngagementBucket[];
    by_country: EngagementBucket[];
}

export interface EventSummary {
    id: number;
    name: string;
    slug?: string | null;
    starts_at: string;
    ends_at: string;
    first_day: string;
    last_day: string;
    /** Distinct players with at least one claim. */
    participants: number;
    claims: number;
    /** Distinct players with playtime on a day the event touches. */
    active_players: number;
    active_participants: number;
    participation_rate?: number | null;
    /** First login between `starts_at` and `ends_at`. */
    new_players: number;
    new_players_claimed: number;
}

export interface EventSlotClaims {
    slot: string;
    /** Null for a slot claimed before it was removed from the event. */
    opens_at?: string | null;
    closes_at?: string | null;
    claims: number;
    first_claim_at?: string | null;
    last_claim_at?: string | null;
}

export interface EventDayClaims {
    day: string;
    claims: number;
    players: number;
}

export interface EventGrantedCosmetic {
    cosmetic_group_id?: number | null;
    cosmetic_id?: number | null;
    name?: string | null;
    players: number;
}

export interface EventRetention {
    from: string;
    to: string;
    participants: number;
    participants_retained: number;
    participant_rate?: number | null;
    non_participants: number;
    non_participants_retained: number;
    non_participant_rate?: number | null;
}

export interface EventDetail extends EventSummary {
    slots: EventSlotClaims[];
    claims_per_day: EventDayClaims[];
    cosmetics_granted: number;
    cosmetics: EventGrantedCosmetic[];
    /** Null until the days after the event have all passed. */
    retention?: EventRetention | null;
}

export interface GiftCodeOutcomes {
    redeemed: number;
    unknown_code: number;
    disabled: number;
    ended: number;
    not_started: number;
    already_redeemed: number;
    group_limit: number;
    used_up: number;
    rate_limited: number;
    error: number;
}

export type GiftCodeOutcome = keyof GiftCodeOutcomes;

export interface MoneyAmount {
    currency: string;
    amount_minor: number;
}

export interface AnalyticsPlayer {
    uuid: string;
    username: string | null;
}

export interface GiftCodeTotals {
    attempts: number;
    redemptions: number;
    redeemers: number;
    new_redeemers: number;
    failed_attempts: number;
    cost_usd: number | null;
    cosmetics_granted: number;
    coupons_issued: number;
    external_rewards_issued: number;
}

export interface GiftCodeRecipientRow {
    recipient_kind: string | null;
    recipient: string | null;
    groups: number;
    codes: number;
    redeemed_codes: number;
    redemptions: number;
    redeemers: number;
    purchasers_30d: number;
    revenue_30d: MoneyAmount[] | null;
    cost_usd: number | null;
}

export interface GiftCodeGroupRow {
    id: number;
    name: string;
    prefix: string | null;
    recipient_kind: string;
    recipient: string | null;
    codes: number;
    exported_codes: number;
    redeemed_codes: number;
    redemptions: number;
    redemption_rate: number | null;
}

export interface GiftCodesSuspicious {
    shared_addresses: {
        address: string;
        accounts: number;
        redemptions: number;
        groups: number;
        first_at: string;
        last_at: string;
        players: AnalyticsPlayer[];
    }[];
    guessers: {
        player: AnalyticsPlayer;
        unknown_attempts: number;
        rate_limited: number;
        last_at: string;
    }[];
    leaked_codes: {
        code_id: number;
        code: string;
        group_id: number | null;
        group_name: string | null;
        blocked_attempts: number;
        distinct_players: number;
        last_at: string;
    }[];
    fast_redemptions: {
        code_id: number;
        code: string;
        group_id: number | null;
        group_name: string | null;
        player: AnalyticsPlayer;
        exported_at: string;
        redeemed_at: string;
        seconds: number;
    }[];
}

export interface GiftCodesResponse {
    start: string;
    end: string;
    totals: GiftCodeTotals;
    outcomes: GiftCodeOutcomes;
    attempts_per_day: ({ day: string } & GiftCodeOutcomes)[];
    by_recipient: GiftCodeRecipientRow[];
    groups: GiftCodeGroupRow[];
    suspicious: GiftCodesSuspicious;
}

export type AccountAgeBucket = "same_day" | "under_week" | "under_month" | "under_year" | "older";

export interface GiftCodeGroupDetail {
    group: {
        id: number;
        name: string;
        prefix: string | null;
        recipient_kind: string;
        recipient: string | null;
        notes: string | null;
        created_at: string;
        starts_at: string | null;
        ends_at: string | null;
        max_redemptions: number | null;
        one_per_player: boolean;
    };
    funnel: {
        codes: number;
        exported_codes: number;
        redeemed_codes: number;
        redemptions: number;
        redemption_rate: number | null;
        exported_redemption_rate: number | null;
    };
    timing: {
        first_redemption_at: string | null;
        last_redemption_at: string | null;
        hours_to_first_redemption: number | null;
        median_hours_export_to_redeem: number | null;
    };
    redemptions_per_day: { day: string; redemptions: number; redeemers: number }[];
    outcomes: GiftCodeOutcomes;
    account_age: { bucket: AccountAgeBucket; players: number }[];
    clients: { client_version: string | null; in_game: boolean | null; players: number }[];
    countries: { country: string | null; players: number }[];
    after: {
        redeemers: number;
        purchasers_7d: number;
        purchasers_30d: number;
        revenue_7d: MoneyAmount[] | null;
        revenue_30d: MoneyAmount[] | null;
        eligible_7d: number;
        retained_7d: number;
        retention_7d_rate: number | null;
        eligible_30d: number;
        retained_30d: number;
        retention_30d_rate: number | null;
    };
    cost: {
        cosmetics_usd: number | null;
        cosmetics_granted: number;
        coupons_issued: number;
        external_rewards_issued: number;
    };
    exports: { exported_at: string; by: AnalyticsPlayer | null; rows: number; completed: boolean }[];
}

export interface LinkPerformanceDay {
    day: string;
    clicks: number;
    new_visitors: number;
    /** Null for a link without a creator code. */
    code_orders?: number | null;
    /** Null without a creator code or View revenue. */
    code_revenue_minor?: number | null;
}

export interface LinkPerformance {
    slug: string;
    target_url: string;
    referral_code?: string | null;
    created_at: string;
    /** Distinct visitors ever, the link's own counter. */
    unique_visitors: number;
    clicks: number;
    new_visitors: number;
    code_orders?: number | null;
    code_revenue_minor?: number | null;
    days: LinkPerformanceDay[];
}

export interface LinksResponse {
    start: string;
    end: string;
    links: LinkPerformance[];
}

/** Clicks were only counted per day from this day; earlier ones read 0. */
export const LINK_CLICKS_SINCE = "2026-12-02";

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

/** Relative change, or null when there is nothing to compare with. */
export function percentChange(
    current: number | null | undefined,
    previous: number | null | undefined,
): number | null {
    if (current == null || previous == null || previous === 0) return null;
    return (current - previous) / Math.abs(previous);
}

/** Pearson's r, or null under three points or without spread. */
export function correlation(xs: number[], ys: number[]): number | null {
    const n = Math.min(xs.length, ys.length);
    if (n < 3) return null;
    const mean = (values: number[]) =>
        values.slice(0, n).reduce((sum, value) => sum + value, 0) / n;
    const mx = mean(xs);
    const my = mean(ys);
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < n; i++) {
        sxy += (xs[i] - mx) * (ys[i] - my);
        sxx += (xs[i] - mx) ** 2;
        syy += (ys[i] - my) ** 2;
    }
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

/** Least-squares `y = intercept + slope * x`, or null without spread in x. */
export function linearFit(
    xs: number[],
    ys: number[],
): { slope: number; intercept: number } | null {
    const n = Math.min(xs.length, ys.length);
    if (n < 2) return null;
    const mx = xs.slice(0, n).reduce((sum, value) => sum + value, 0) / n;
    const my = ys.slice(0, n).reduce((sum, value) => sum + value, 0) / n;
    let sxy = 0;
    let sxx = 0;
    for (let i = 0; i < n; i++) {
        sxy += (xs[i] - mx) * (ys[i] - my);
        sxx += (xs[i] - mx) ** 2;
    }
    if (sxx === 0) return null;
    const slope = sxy / sxx;
    return { slope, intercept: my - slope * mx };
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

const countryNames = new Intl.DisplayNames(undefined, { type: "region" });

/** An ISO country code as a name; empty means the country is unknown. */
export function countryName(code: string | null | undefined): string {
    if (!code?.trim()) return "Unknown";
    try {
        return countryNames.of(code.toUpperCase()) ?? code;
    } catch {
        return code;
    }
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
