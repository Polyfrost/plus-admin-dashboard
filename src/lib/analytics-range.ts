/** The date range every analytics query is scoped by. */

import {
    daySpan,
    formatDayLabel,
    shiftDay,
    utcMonthStart,
    utcToday,
} from "@/lib/analytics";

export const RANGE_PRESETS = [
    { id: "today", label: "Today" },
    { id: "yesterday", label: "Yesterday" },
    { id: "7d", label: "Last 7 days" },
    { id: "30d", label: "Last 30 days" },
    { id: "90d", label: "Last 90 days" },
    { id: "mtd", label: "Month to date" },
    { id: "all", label: "All time" },
    { id: "custom", label: "Custom range" },
] as const;

export type RangeId = (typeof RANGE_PRESETS)[number]["id"];

export interface Range {
    start: string | null;
    end: string | null;
}

/** Trailing windows for views without the page-wide range. */
export const DAY_PERIODS = [
    { value: "7", label: "Last 7 days" },
    { value: "30", label: "Last 30 days" },
    { value: "90", label: "Last 90 days" },
    { value: "365", label: "Last year" },
] as const;

/** The hourly shape is capped at 1000 points server-side. */
export const MAX_HOURLY_SPAN_DAYS = 41;

/**
 * `earliest` is the first day the rollup has, from `/analytics/health`. Only
 * the overview answers an unbounded period as all-time — every other endpoint
 * falls back to its own default window — so all-time is sent as real bounds
 * once that day is known.
 */
export function resolveRange(
    id: RangeId,
    start: string,
    end: string,
    earliest?: string | null,
): Range {
    const today = utcToday();
    switch (id) {
        case "today":
            return { start: today, end: today };
        case "yesterday":
            return { start: shiftDay(today, -1), end: shiftDay(today, -1) };
        case "7d":
            return { start: shiftDay(today, -6), end: today };
        case "30d":
            return { start: shiftDay(today, -29), end: today };
        case "90d":
            return { start: shiftDay(today, -89), end: today };
        case "mtd":
            return { start: utcMonthStart(), end: today };
        case "all":
            return earliest
                ? { start: earliest, end: today }
                : { start: null, end: null };
        case "custom":
            return { start: start || null, end: end || null };
    }
}

/**
 * The period of the same length just before `range`, or null when there is
 * nothing comparable: an open range, or one reaching back past `earliest`.
 */
export function previousRange(
    range: Range,
    earliest?: string | null,
): Range | null {
    if (!range.start || !range.end) return null;
    const span = daySpan(range.start, range.end);
    if (span <= 0) return null;
    const start = shiftDay(range.start, -span);
    if (earliest && start < earliest) return null;
    return { start, end: shiftDay(range.start, -1) };
}

/** For figures that are a snapshot at the end of the range, not a flow inside it. */
export function asOfLabel(end?: string | null): string {
    return end ? `As of ${formatDayLabel(end)} (UTC)` : "All time";
}

export function rangeLabel(start?: string | null, end?: string | null): string {
    if (!start && !end) return "All time";
    if (start && start === end) return `${formatDayLabel(start)} (UTC)`;
    if (start && end) {
        return `${formatDayLabel(start)} – ${formatDayLabel(end)} (UTC)`;
    }
    return start
        ? `From ${formatDayLabel(start)}`
        : `Until ${formatDayLabel(end!)}`;
}
