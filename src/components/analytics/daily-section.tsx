import type { UseQueryResult } from "@tanstack/react-query";
import {
    Activity,
    Clock,
    Link2,
    MessageSquare,
    ShoppingCart,
    UserCheck,
    UserPlus,
    Users,
} from "lucide-react";
import {
    formatDayLabel,
    formatDuration,
    formatHours,
    formatNumber,
    percentChange,
    toHours,
    utcToday,
    type ActivityResponse,
    type DailyPoint,
    type DailyResponse,
} from "@/lib/analytics";
import { rangeLabel } from "@/lib/analytics-range";
import { PROVIDERS } from "@/lib/store-api";
import {
    ChartCard,
    ColumnChart,
    LineChart,
    SERIES_COLORS,
    Section,
    StatTile,
    type ChartSeries,
    type TableData,
} from "@/components/viz";
import {
    SectionBody,
    TileGrid,
    optional,
    previousData,
    seriesTable,
    versusLabel,
} from "@/components/analytics/shared";

type DailyMetric = Exclude<keyof DailyPoint, "day" | "cosmetics_acquired_by_provider">;

export function DailySection({
    query,
    previous,
    hourly,
}: {
    query: UseQueryResult<DailyResponse>;
    /** The period of the same length before, for percent changes. */
    previous?: UseQueryResult<DailyResponse>;
    /** Shown in place of the daily charts when the range is a single day. */
    hourly?: UseQueryResult<ActivityResponse>;
}) {
    return (
        <Section
            id="daily"
            title="Daily series"
            description="One precomputed row per UTC day. The rollup includes today and refreshes it every 15 minutes, so the most recent days can still move — anything after computed_through is provisional. Percent changes compare against the period of the same length just before."
        >
            <SectionBody query={query} what="the daily series">
                {(data, dimmed) => {
                    const days = data.days;
                    const keys = days.map((day) => day.day);
                    const labels = days.map((day) => formatDayLabel(day.day));
                    const before = previousData(query, previous);
                    const header = (
                        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
                            <span>{rangeLabel(data.start, data.end)}</span>
                            <span>
                                Final through{" "}
                                <span className="text-foreground">
                                    {data.computed_through
                                        ? formatDayLabel(data.computed_through)
                                        : "—"}
                                </span>
                            </span>
                            <span>
                                {days.length} {days.length === 1 ? "row" : "rows"}
                            </span>
                            {data.end === utcToday() && (
                                <span>Today is still running</span>
                            )}
                        </div>
                    );
                    const totals = (
                        <DailyTotals
                            days={days}
                            before={before?.days}
                            changeLabel={
                                before
                                    ? versusLabel(before.start, before.end)
                                    : undefined
                            }
                        />
                    );

                    if (days.length <= 1) {
                        return (
                            <div
                                className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}
                            >
                                {header}
                                {totals}
                                {hourly && <HourlyCard query={hourly} />}
                                <ChartCard
                                    title="Every daily field"
                                    subtitle="Every measure the daily rollup reports"
                                    table={dailyTable(days)}
                                />
                            </div>
                        );
                    }

                    const metric = (
                        key: DailyMetric,
                        name: string,
                        color: string,
                    ): ChartSeries => ({
                        key,
                        name,
                        color,
                        values: days.map((day) => day[key] ?? null),
                    });

                    const activeUsers = [
                        metric("dau", "DAU", SERIES_COLORS[0]),
                        metric("wau", "WAU", SERIES_COLORS[1]),
                        metric("mau", "MAU", SERIES_COLORS[2]),
                    ];
                    const logins = [
                        metric("logins", "Logged in", SERIES_COLORS[0]),
                        metric("dau", "Played", SERIES_COLORS[1]),
                    ];
                    const composition = [
                        metric("returning_users", "Returning", SERIES_COLORS[0]),
                        metric("new_users", "New", SERIES_COLORS[1]),
                    ];
                    const registered = [
                        metric(
                            "total_users",
                            "Registered users",
                            SERIES_COLORS[0],
                        ),
                    ];
                    const playtime: ChartSeries[] = [
                        {
                            key: "playtime_hours",
                            name: "Playtime (hours)",
                            color: SERIES_COLORS[0],
                            values: days.map((day) =>
                                toHours(day.playtime_seconds),
                            ),
                        },
                    ];
                    const sessionCounts = [
                        metric("sessions", "Sessions", SERIES_COLORS[0]),
                    ];
                    const concurrent = [
                        metric("peak_concurrent", "Peak concurrent", SERIES_COLORS[0]),
                    ];
                    const peak = Math.max(0, ...days.map((day) => day.peak_concurrent ?? 0));
                    // Coloured by place in `PROVIDERS`, so a provider keeps its colour across ranges.
                    const cosmetics: ChartSeries[] = PROVIDERS.map((provider, index) => ({
                        key: provider.value,
                        name: provider.label,
                        color: SERIES_COLORS[index],
                        values: days.map((day) => day.cosmetics_acquired_by_provider?.[provider.value] ?? 0),
                    })).filter((series) => series.values.some(Boolean));
                    const social = [
                        metric(
                            "friend_requests_sent",
                            "Requests sent",
                            SERIES_COLORS[0],
                        ),
                        metric(
                            "friend_requests_accepted",
                            "Requests accepted",
                            SERIES_COLORS[1],
                        ),
                        metric(
                            "friendships_created",
                            "Friendships created",
                            SERIES_COLORS[2],
                        ),
                        metric(
                            "blocks_created",
                            "Blocks created",
                            SERIES_COLORS[3],
                        ),
                    ];
                    const groups = [
                        metric("messages_sent", "Messages sent", SERIES_COLORS[0]),
                    ];
                    const playSessions = [
                        metric(
                            "game_sessions_created",
                            "Game sessions created",
                            SERIES_COLORS[0],
                        ),
                        metric(
                            "session_invites_sent",
                            "Invites sent",
                            SERIES_COLORS[1],
                        ),
                        metric(
                            "session_invites_accepted",
                            "Invites accepted",
                            SERIES_COLORS[2],
                        ),
                    ];
                    const linkHits = [
                        metric(
                            "tracked_link_hits",
                            "Tracked link hits",
                            SERIES_COLORS[0],
                        ),
                    ];

                    return (
                        <div
                            className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}
                        >
                            {header}
                            {totals}

                            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                                <ChartCard
                                    title="Active users"
                                    subtitle="Daily, weekly and monthly actives"
                                    table={seriesTable("Day", labels, activeUsers)}
                                >
                                    <LineChart
                                        labels={labels} x={keys}
                                       
                                        series={activeUsers}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Logins"
                                    subtitle="Players who logged in vs players who played"
                                    table={seriesTable("Day", labels, logins)}
                                >
                                    <LineChart labels={labels} x={keys} series={logins} />
                                </ChartCard>

                                <ChartCard
                                    title="New vs returning"
                                    subtitle="How each day's active base splits"
                                    table={seriesTable(
                                        "Day",
                                        labels,
                                        composition,
                                    )}
                                >
                                    <ColumnChart
                                        labels={labels} x={keys}
                                       
                                        series={composition}
                                        stacked
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Registered users"
                                    subtitle="Cumulative account total"
                                    table={seriesTable("Day", labels, registered)}
                                >
                                    <LineChart
                                        labels={labels} x={keys}
                                       
                                        series={registered}
                                        area
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Playtime"
                                    subtitle="Hours played per day"
                                    table={seriesTable(
                                        "Day",
                                        labels,
                                        playtime,
                                        formatHours,
                                    )}
                                >
                                    <LineChart
                                        labels={labels} x={keys}
                                       
                                        series={playtime}
                                        area
                                        formatValue={formatHours}
                                        formatTick={formatHours}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Sessions started"
                                    table={seriesTable(
                                        "Day",
                                        labels,
                                        sessionCounts,
                                    )}
                                >
                                    <ColumnChart
                                        labels={labels} x={keys}
                                       
                                        series={sessionCounts}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Concurrent players"
                                    subtitle={`Most players online at once each day · peak ${formatNumber(peak)}`}
                                    table={seriesTable("Day", labels, concurrent)}
                                >
                                    <LineChart labels={labels} x={keys} series={concurrent} />
                                </ChartCard>

                                <ChartCard
                                    title="Cosmetics acquired"
                                    subtitle="By where each cosmetic came from"
                                    table={seriesTable("Day", labels, cosmetics)}
                                >
                                    <ColumnChart
                                        labels={labels} x={keys}
                                       
                                        series={cosmetics}
                                        stacked
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Social graph"
                                    subtitle="Friend requests, friendships and blocks"
                                    table={seriesTable("Day", labels, social)}
                                >
                                    <LineChart labels={labels} x={keys} series={social} />
                                </ChartCard>

                                <ChartCard
                                    title="Messages sent"
                                    subtitle="Group and direct messages"
                                    table={seriesTable("Day", labels, groups)}
                                >
                                    <LineChart
                                        labels={labels} x={keys}
                                       
                                        series={groups}
                                        area
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Play sessions"
                                    subtitle="Created sessions and their invites"
                                    table={seriesTable(
                                        "Day",
                                        labels,
                                        playSessions,
                                    )}
                                >
                                    <LineChart
                                        labels={labels} x={keys}
                                       
                                        series={playSessions}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Tracked link hits"
                                    subtitle="Visits counted on /go/{slug}"
                                    table={seriesTable("Day", labels, linkHits)}
                                >
                                    <ColumnChart
                                        labels={labels} x={keys}
                                       
                                        series={linkHits}
                                    />
                                </ChartCard>
                            </div>

                            <ChartCard
                                title="Every daily field"
                                subtitle="Every measure the daily rollup reports"
                                table={dailyTable(days)}
                            />
                        </div>
                    );
                }}
            </SectionBody>
        </Section>
    );
}

function dailyTable(days: DailyPoint[]): TableData {
    const columns: [string, (day: DailyPoint) => string][] = [
        ["DAU", (day) => formatNumber(day.dau)],
        ["WAU", (day) => formatNumber(day.wau)],
        ["MAU", (day) => formatNumber(day.mau)],
        ["Logins", (day) => formatNumber(day.logins)],
        ["New", (day) => formatNumber(day.new_users)],
        ["Returning", (day) => formatNumber(day.returning_users)],
        ["Total users", (day) => formatNumber(day.total_users)],
        ["Playtime", (day) => formatDuration(day.playtime_seconds)],
        ["Sessions", (day) => formatNumber(day.sessions)],
        ["Peak concurrent", (day) => optional(day.peak_concurrent)],
        ["Cosmetics", (day) => formatNumber(day.cosmetics_acquired)],
        ["… paid", (day) => optional(day.cosmetics_acquired_paid)],
        ["… free", (day) => optional(day.cosmetics_acquired_free)],
        ["… granted", (day) => formatNumber(day.cosmetics_acquired_granted)],
        // Sales counts come back null without View revenue; dropped below.
        ["Transactions", (day) => formatNumber(day.transactions_completed ?? 0)],
        ["… refunded", (day) => formatNumber(day.transactions_refunded ?? 0)],
        [
            "… part refunded",
            (day) => formatNumber(day.transactions_partially_refunded ?? 0),
        ],
        [
            "… charged back",
            (day) => formatNumber(day.transactions_charged_back ?? 0),
        ],
        ["Gifts", (day) => formatNumber(day.gift_transactions ?? 0)],
        ["Requests sent", (day) => formatNumber(day.friend_requests_sent)],
        [
            "Requests accepted",
            (day) => formatNumber(day.friend_requests_accepted),
        ],
        ["Friendships", (day) => formatNumber(day.friendships_created)],
        ["Blocks", (day) => formatNumber(day.blocks_created)],
        ["Messages", (day) => formatNumber(day.messages_sent)],
        ["Game sessions", (day) => formatNumber(day.game_sessions_created)],
        ["Invites sent", (day) => formatNumber(day.session_invites_sent)],
        [
            "Invites accepted",
            (day) => formatNumber(day.session_invites_accepted),
        ],
        ["Link hits", (day) => formatNumber(day.tracked_link_hits)],
    ];

    const sales = new Set(["… paid", "… free", "Transactions", "… refunded", "… part refunded", "… charged back", "Gifts"]);
    const shown = days.some((day) => day.transactions_completed !== null)
        ? columns
        : columns.filter(([label]) => !sales.has(label));

    return {
        columns: ["Day", ...shown.map(([label]) => label)],
        rows: days.map((day) => [
            formatDayLabel(day.day),
            ...shown.map(([, read]) => read(day)),
        ]),
    };
}

const sum = (days: DailyPoint[], read: (day: DailyPoint) => number) =>
    days.reduce((total, day) => total + read(day), 0);

/** The range's totals, each against the same span just before it. */
function DailyTotals({
    days,
    before,
    changeLabel,
}: {
    days: DailyPoint[];
    before?: DailyPoint[];
    changeLabel?: string;
}) {
    if (days.length === 0) {
        return (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                The rollup has no rows for this range yet.
            </p>
        );
    }

    const single = days.length === 1;
    const mean = (rows: DailyPoint[], read: (day: DailyPoint) => number) =>
        rows.length > 0 ? sum(rows, read) / rows.length : null;
    const vs = (read: (rows: DailyPoint[]) => number | null) => ({
        change:
            before && before.length > 0
                ? percentChange(read(days), read(before))
                : null,
        changeLabel,
    });
    const last = days[days.length - 1];

    return (
        <TileGrid>
            <StatTile
                icon={<Users size={16} />}
                label={single ? "Daily active users" : "Average DAU"}
                value={formatNumber(
                    Math.round(mean(days, (day) => day.dau) ?? 0),
                )}
                sub={single ? "Played that day" : "Mean of the daily figures"}
                {...vs((rows) => mean(rows, (day) => day.dau))}
            />
            <StatTile
                icon={<UserCheck size={16} />}
                label="Monthly active users"
                value={formatNumber(last.mau)}
                sub={`30 days to ${formatDayLabel(last.day)}`}
                {...vs((rows) => rows[rows.length - 1]?.mau ?? null)}
            />
            <StatTile
                icon={<UserPlus size={16} />}
                label="New users"
                value={formatNumber(sum(days, (day) => day.new_users))}
                {...vs((rows) => sum(rows, (day) => day.new_users))}
            />
            <StatTile
                icon={<Clock size={16} />}
                label="Playtime"
                value={formatDuration(sum(days, (day) => day.playtime_seconds))}
                {...vs((rows) => sum(rows, (day) => day.playtime_seconds))}
            />
            <StatTile
                icon={<Activity size={16} />}
                label="Sessions"
                value={formatNumber(sum(days, (day) => day.sessions))}
                {...vs((rows) => sum(rows, (day) => day.sessions))}
            />
            <StatTile
                icon={<ShoppingCart size={16} />}
                label="Cosmetics acquired"
                value={formatNumber(sum(days, (day) => day.cosmetics_acquired))}
                sub="Distinct players per item per day"
                {...vs((rows) => sum(rows, (day) => day.cosmetics_acquired))}
            />
            <StatTile
                icon={<MessageSquare size={16} />}
                label="Messages sent"
                value={formatNumber(sum(days, (day) => day.messages_sent))}
                {...vs((rows) => sum(rows, (day) => day.messages_sent))}
            />
            <StatTile
                icon={<Link2 size={16} />}
                label="Tracked link hits"
                value={formatNumber(sum(days, (day) => day.tracked_link_hits))}
                {...vs((rows) => sum(rows, (day) => day.tracked_link_hits))}
            />
        </TileGrid>
    );
}

/** The single day's hours, from the hourly activity series. */
function HourlyCard({ query }: { query: UseQueryResult<ActivityResponse> }) {
    return (
        <SectionBody query={query} what="the hourly series">
            {(data) => {
                const points = data.series ?? [];
                const keys = points.map((point) => point.hour_start);
                const labels = points.map(
                    (point) => `${point.hour_start.slice(11, 13)}:00`,
                );
                const series: ChartSeries[] = [
                    {
                        key: "active",
                        name: "Active players",
                        color: SERIES_COLORS[0],
                        values: points.map((point) => point.active_players),
                    },
                    {
                        key: "sessions",
                        name: "Sessions started",
                        color: SERIES_COLORS[1],
                        values: points.map((point) => point.sessions_started),
                    },
                    {
                        key: "peak",
                        name: "Peak concurrent",
                        color: SERIES_COLORS[2],
                        values: points.map((point) => point.peak_concurrent),
                    },
                ];
                return (
                    <ChartCard
                        title="By hour"
                        subtitle="One point per UTC hour of the day"
                        table={seriesTable("Hour (UTC)", labels, series)}
                    >
                        <LineChart labels={labels} x={keys} series={series} />
                    </ChartCard>
                );
            }}
        </SectionBody>
    );
}
