import type { UseQueryResult } from "@tanstack/react-query";
import {
    formatDayLabel,
    formatDuration,
    formatHours,
    formatNumber,
    toHours,
    type DailyPoint,
    type DailyResponse,
} from "@/lib/analytics";
import { rangeLabel } from "@/lib/analytics-range";
import {
    ChartCard,
    ColumnChart,
    LineChart,
    SERIES_COLORS,
    Section,
    type ChartSeries,
    type TableData,
} from "@/components/viz";
import { SectionBody, seriesTable } from "@/components/analytics/shared";

type DailyMetric = Exclude<keyof DailyPoint, "day">;

export function DailySection({
    query,
}: {
    query: UseQueryResult<DailyResponse>;
}) {
    return (
        <Section
            id="daily"
            title="Daily series"
            description="One precomputed row per UTC day. The most recent days can still move — anything after computed_through is provisional."
        >
            <SectionBody query={query} what="the daily series">
                {(data, dimmed) => {
                    const days = data.days;
                    const labels = days.map((day) => formatDayLabel(day.day));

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
                    const cosmetics = [
                        metric(
                            "cosmetics_acquired_paid",
                            "Paid",
                            SERIES_COLORS[0],
                        ),
                        metric(
                            "cosmetics_acquired_free",
                            "Free",
                            SERIES_COLORS[1],
                        ),
                        metric(
                            "cosmetics_acquired_granted",
                            "Granted",
                            SERIES_COLORS[2],
                        ),
                        // In-game and anything else outside the three bands,
                        // so the stack adds up to every acquisition.
                        {
                            key: "cosmetics_acquired_other",
                            name: "Other",
                            color: SERIES_COLORS[3],
                            values: days.map(
                                (day) =>
                                    day.cosmetics_acquired -
                                    day.cosmetics_acquired_paid -
                                    day.cosmetics_acquired_free -
                                    day.cosmetics_acquired_granted,
                            ),
                        },
                    ];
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
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
                                <span>{rangeLabel(data.start, data.end)}</span>
                                <span>
                                    Final through{" "}
                                    <span className="text-foreground">
                                        {data.computed_through
                                            ? formatDayLabel(
                                                  data.computed_through,
                                              )
                                            : "—"}
                                    </span>
                                </span>
                                <span>{days.length} rows</span>
                            </div>

                            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                                <ChartCard
                                    title="Active users"
                                    subtitle="Daily, weekly and monthly actives"
                                    table={seriesTable("Day", labels, activeUsers)}
                                >
                                    <LineChart
                                        labels={labels}
                                        series={activeUsers}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Logins"
                                    subtitle="Players who logged in vs players who played"
                                    table={seriesTable("Day", labels, logins)}
                                >
                                    <LineChart labels={labels} series={logins} />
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
                                        labels={labels}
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
                                        labels={labels}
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
                                        labels={labels}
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
                                        labels={labels}
                                        series={sessionCounts}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Cosmetics acquired"
                                    subtitle="Charged checkouts, zero-total checkouts, admin grants and the rest"
                                    table={seriesTable("Day", labels, cosmetics)}
                                >
                                    <ColumnChart
                                        labels={labels}
                                        series={cosmetics}
                                        stacked
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Social graph"
                                    subtitle="Friend requests, friendships and blocks"
                                    table={seriesTable("Day", labels, social)}
                                >
                                    <LineChart labels={labels} series={social} />
                                </ChartCard>

                                <ChartCard
                                    title="Messages sent"
                                    subtitle="Group and direct messages"
                                    table={seriesTable("Day", labels, groups)}
                                >
                                    <LineChart
                                        labels={labels}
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
                                        labels={labels}
                                        series={playSessions}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Tracked link hits"
                                    subtitle="Visits counted on /go/{slug}"
                                    table={seriesTable("Day", labels, linkHits)}
                                    className="xl:col-span-2"
                                >
                                    <ColumnChart
                                        labels={labels}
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
        ["Cosmetics", (day) => formatNumber(day.cosmetics_acquired)],
        ["… paid", (day) => formatNumber(day.cosmetics_acquired_paid)],
        ["… free", (day) => formatNumber(day.cosmetics_acquired_free)],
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

    const sales = new Set(["Transactions", "… refunded", "… part refunded", "… charged back", "Gifts"]);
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
