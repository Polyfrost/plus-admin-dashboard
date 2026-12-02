import type { UseQueryResult } from "@tanstack/react-query";
import { TrendingUp, UserPlus } from "lucide-react";
import {
    countryName,
    formatNumber,
    formatRate,
    type EngagementBucket,
    type EngagementResponse,
    type EngagementRetention,
} from "@/lib/analytics";
import { rangeLabel } from "@/lib/analytics-range";
import {
    ChartCard,
    ColumnChart,
    SERIES_COLORS,
    Section,
    StatTile,
    type ChartSeries,
    type TableData,
} from "@/components/viz";
import { SectionBody, TileGrid } from "@/components/analytics/shared";

/** Countries charted; the table lists them all. */
const COUNTRY_LIMIT = 10;

/** Every figure a bucket carries, in reading order. */
const MEASURES: {
    key: string;
    name: string;
    read: (bucket: EngagementBucket) => EngagementRetention | undefined;
}[] = [
    { key: "d1", name: "Day 1", read: (bucket) => offset(bucket, 1) },
    { key: "d7", name: "Day 7", read: (bucket) => offset(bucket, 7) },
    { key: "w2", name: "Week 2", read: (bucket) => bucket.week_2 },
    { key: "d14", name: "Day 14", read: (bucket) => offset(bucket, 14) },
    { key: "d30", name: "Day 30", read: (bucket) => offset(bucket, 30) },
];

function offset(bucket: EngagementBucket, day: number) {
    return bucket.retention.find((point) => point.day_offset === day);
}

const seconds = (value: string) => {
    const total = Number(value);
    return total >= 3_600 ? `${total / 3_600}h` : `${total / 60}m`;
};

function bucketLabel(bucket: EngagementBucket): string {
    if (Number(bucket.from) === 0 && bucket.to) return `Under ${seconds(bucket.to)}`;
    return bucket.to
        ? `${seconds(bucket.from)}–${seconds(bucket.to)}`
        : `${seconds(bucket.from)}+`;
}

const rateText = (point?: EngagementRetention) =>
    !point || point.rate == null
        ? "—"
        : `${formatRate(point.rate)} (${formatNumber(point.retained)}/${formatNumber(point.eligible)})`;

function retentionSeries(buckets: EngagementBucket[]): ChartSeries[] {
    return MEASURES.map((measure, index) => ({
        key: measure.key,
        name: measure.name,
        color: SERIES_COLORS[index],
        values: buckets.map((bucket) => {
            const rate = measure.read(bucket)?.rate;
            return rate == null ? null : rate * 100;
        }),
    }));
}

function retentionTable(
    first: string,
    buckets: EngagementBucket[],
    label: (bucket: EngagementBucket) => string,
): TableData {
    return {
        columns: [first, "Players", ...MEASURES.map((measure) => measure.name)],
        rows: buckets.map((bucket) => [
            label(bucket),
            formatNumber(bucket.players),
            ...MEASURES.map((measure) => rateText(measure.read(bucket))),
        ]),
    };
}

function RetentionCard({
    title,
    subtitle,
    first,
    buckets,
    label,
    limit,
}: {
    title: string;
    subtitle: string;
    first: string;
    buckets: EngagementBucket[];
    label: (bucket: EngagementBucket) => string;
    limit?: number;
}) {
    const shown = limit ? buckets.slice(0, limit) : buckets;
    return (
        <ChartCard
            title={title}
            subtitle={subtitle}
            table={retentionTable(first, buckets, label)}
        >
            <ColumnChart
                labels={shown.map(
                    (bucket) => `${label(bucket)} · n=${formatNumber(bucket.players)}`,
                )}
                series={retentionSeries(shown)}
                formatValue={(value) => `${value.toFixed(1)}%`}
                formatTick={(value) => `${value}%`}
                height={280}
            />
        </ChartCard>
    );
}

export function EngagementRetentionSection({
    query,
}: {
    query: UseQueryResult<EngagementResponse>;
}) {
    return (
        <Section
            id="engagement-retention"
            title="Retention by early engagement"
            description="Players whose first login fell in the range, split by how much they played in their first week (days 0 to 6), by their average session length that week, and by country (their last known location). Only players whose first week is over are included, so the buckets are comparable. Day N retention means playtime exactly N days after the first login's day; week 2 means playtime on any of days 7 to 13. Each rate only counts players for whom that day has passed, so the eligible count (shown as retained/eligible in the table) shrinks for recent signups. Day 1 falls inside the first week, so it is not independent of the playtime buckets. Players with no sessions fall in the shortest session bucket."
        >
            <SectionBody query={query} what="engagement retention">
                {(data, dimmed) => {
                    // Every player sits in exactly one playtime bucket.
                    const overall = (measure: (typeof MEASURES)[number]) => {
                        let retained = 0;
                        let eligible = 0;
                        for (const bucket of data.by_first_week_playtime) {
                            const point = measure.read(bucket);
                            retained += point?.retained ?? 0;
                            eligible += point?.eligible ?? 0;
                        }
                        return { retained, eligible };
                    };

                    return (
                        <div
                            className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}
                        >
                            <TileGrid>
                                <StatTile
                                    icon={<UserPlus size={16} />}
                                    label="Players with a full first week"
                                    value={formatNumber(data.players)}
                                    sub={`First login ${rangeLabel(data.start, data.end)}`}
                                />
                                {MEASURES.filter((measure) =>
                                    ["d1", "d7", "w2"].includes(measure.key),
                                ).map((measure) => {
                                    const { retained, eligible } = overall(measure);
                                    return (
                                        <StatTile
                                            key={measure.key}
                                            icon={<TrendingUp size={16} />}
                                            label={`${measure.name} retention`}
                                            value={
                                                eligible > 0
                                                    ? formatRate(retained / eligible)
                                                    : "—"
                                            }
                                            sub={
                                                eligible > 0
                                                    ? `${formatNumber(retained)} of ${formatNumber(eligible)} eligible`
                                                    : "No player has reached it yet"
                                            }
                                        />
                                    );
                                })}
                            </TileGrid>

                            <RetentionCard
                                title="By first-week playtime"
                                subtitle="Playtime on days 0 to 6 after the first login"
                                first="First-week playtime"
                                buckets={data.by_first_week_playtime}
                                label={bucketLabel}
                            />
                            <RetentionCard
                                title="By first-week session length"
                                subtitle="First-week playtime ÷ first-week sessions"
                                first="Average session"
                                buckets={data.by_first_week_session_length}
                                label={bucketLabel}
                            />
                            <RetentionCard
                                title="By country"
                                subtitle={`The ${COUNTRY_LIMIT} countries with the most players; the table lists every one`}
                                first="Country"
                                buckets={data.by_country}
                                label={(bucket) => countryName(bucket.from)}
                                limit={COUNTRY_LIMIT}
                            />
                        </div>
                    );
                }}
            </SectionBody>
        </Section>
    );
}
