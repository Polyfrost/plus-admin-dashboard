import {
    formatDuration,
    formatHourOfDay,
    formatMinor,
    formatNumber,
    formatRate,
    type CountryOrders,
    type CountrySummary,
    type EngagementBucket,
    type EngagementRetention,
} from "@/lib/analytics";

export type CountrySource = "activity" | "retention" | "revenue";

interface Metric<T> {
    id: string;
    label: string;
    format: (value: number) => string;
    read: (row: T) => number | null | undefined;
    /** What an average or rate is taken over; totals have none. */
    sample?: { of: string; read: (row: T) => number };
}

export interface CountryValue {
    /** Upper-case ISO code; empty when unknown. */
    code: string;
    value: number | null;
    /** What an average or rate is based on, for the tooltip. */
    note?: string;
    /** Based on too little to colour or rank. */
    thin: boolean;
}

export interface CountryView {
    values: CountryValue[];
    columns: string[];
    rows: { code: string; cells: string[] }[];
}

/** Below this, one player can make a country the darkest or brightest. */
const MIN_SAMPLE = 10;

const activeDays = {
    of: "active player-days",
    read: (row: CountrySummary) => row.active_player_days,
};

const ACTIVITY: Metric<CountrySummary>[] = [
    { id: "active", label: "Active player-days", format: formatNumber, read: (row) => row.active_player_days },
    { id: "new", label: "New users", format: formatNumber, read: (row) => row.new_users },
    { id: "playtime", label: "Playtime", format: formatDuration, read: (row) => row.playtime_seconds },
    { id: "sessions", label: "Sessions", format: formatNumber, read: (row) => row.sessions },
    { id: "peak", label: "Peak concurrent", format: formatNumber, read: (row) => row.peak_concurrent },
    {
        id: "session",
        label: "Average session",
        format: formatDuration,
        read: (row) => row.average_session_seconds,
        sample: { of: "sessions", read: (row) => row.sessions },
    },
    {
        id: "per_day",
        label: "Playtime per active day",
        format: formatDuration,
        read: (row) => row.playtime_per_active_day_seconds,
        sample: activeDays,
    },
];

const retention = (
    id: string,
    label: string,
    point: (row: EngagementBucket) => EngagementRetention | undefined,
): Metric<EngagementBucket> => ({
    id,
    label,
    format: formatRate,
    read: (row) => point(row)?.rate,
    sample: { of: "eligible players", read: (row) => point(row)?.eligible ?? 0 },
});
const day = (offset: number) => (row: EngagementBucket) =>
    row.retention.find((point) => point.day_offset === offset);

const RETENTION: Metric<EngagementBucket>[] = [
    retention("d1", "Day 1 retention", day(1)),
    retention("d7", "Day 7 retention", day(7)),
    retention("w2", "Week 2 retention", (row) => row.week_2),
    retention("d14", "Day 14 retention", day(14)),
    retention("d30", "Day 30 retention", day(30)),
];

const REVENUE: Metric<CountryOrders>[] = [
    { id: "gross", label: "Gross revenue", format: formatMinor, read: (row) => row.gross_minor },
    { id: "orders", label: "Orders", format: formatNumber, read: (row) => row.orders },
    { id: "buyers", label: "Buyers", format: formatNumber, read: (row) => row.buyers },
    { id: "tax", label: "Tax", format: formatMinor, read: (row) => row.tax_minor },
];

export const METRIC_GROUPS: {
    source: CountrySource;
    label: string;
    /** How the source decides which country something belongs to. */
    basis: string;
    metrics: { id: string; label: string; format: (value: number) => string; sample?: unknown }[];
}[] = [
    {
        source: "activity",
        label: "Activity",
        basis: "By the country the client reported that day, else the last known location",
        metrics: ACTIVITY,
    },
    {
        source: "retention",
        label: "New player retention",
        basis: "Players whose first login fell in the range and whose first week is over, by last known location",
        metrics: RETENTION,
    },
    {
        source: "revenue",
        label: "Revenue",
        basis: "By billing address",
        metrics: REVENUE,
    },
];

function view<T>(
    metrics: Metric<T>[],
    id: string,
    data: T[],
    codeOf: (row: T) => string | null | undefined,
    extra: [string, (row: T) => string][],
): CountryView {
    const metric = metrics.find((one) => one.id === id) ?? metrics[0];
    const ranked = data
        .map((row) => {
            const sample = metric.sample?.read(row);
            const entry: CountryValue = {
                code: (codeOf(row) ?? "").trim().toUpperCase(),
                value: metric.read(row) ?? null,
                note:
                    sample === undefined
                        ? undefined
                        : `${formatNumber(sample)} ${metric.sample?.of}`,
                thin: sample !== undefined && sample < MIN_SAMPLE,
            };
            return { row, entry };
        })
        .sort(
            (a, b) =>
                Number(a.entry.thin) - Number(b.entry.thin) ||
                (b.entry.value ?? -1) - (a.entry.value ?? -1),
        );
    return {
        values: ranked.map(({ entry }) => entry),
        columns: [...metrics.map((one) => one.label), ...extra.map(([label]) => label)],
        rows: ranked.map(({ row, entry }) => ({
            code: entry.code,
            cells: [
                ...metrics.map((one) => {
                    const value = one.read(row);
                    return value == null ? "—" : one.format(value);
                }),
                ...extra.map(([, read]) => read(row)),
            ],
        })),
    };
}

export const activityView = (id: string, rows: CountrySummary[]) =>
    view(ACTIVITY, id, rows, (row) => row.country, [
        ["Avg daily active", (row) => row.average_daily_active.toFixed(1)],
        ["Share of activity", (row) => formatRate(row.share_of_activity)],
        [
            "Usual peak hour",
            (row) => (row.usual_peak_hour == null ? "—" : formatHourOfDay(row.usual_peak_hour)),
        ],
    ]);

export const retentionView = (id: string, rows: EngagementBucket[]) =>
    view(RETENTION, id, rows, (row) => row.from, [
        ["Players", (row) => formatNumber(row.players)],
        ...RETENTION.map((metric): [string, (row: EngagementBucket) => string] => [
            `${metric.label.replace(" retention", "")} eligible`,
            (row) => formatNumber(metric.sample?.read(row) ?? 0),
        ]),
    ]);

export const revenueView = (id: string, rows: CountryOrders[]) =>
    view(REVENUE, id, rows, (row) => row.country, []);
