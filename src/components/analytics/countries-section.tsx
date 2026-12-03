import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Activity, Globe, MapPinOff, Users } from "lucide-react";
import {
    correlation,
    countryName,
    formatDayLabel,
    formatDuration,
    formatHourOfDay,
    formatHours,
    formatNumber,
    formatRate,
    toHours,
    type CountriesResponse,
    type CountrySummary,
} from "@/lib/analytics";
import { rangeLabel } from "@/lib/analytics-range";
import {
    useAnalyticsQuery,
    type QueryOptions,
} from "@/lib/analytics-query";
import {
    ChartCard,
    Heatmap,
    LineChart,
    PieChart,
    SERIES_COLORS,
    ScatterChart,
    Section,
    StatTile,
    type ChartSeries,
} from "@/components/viz";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    SectionBody,
    TileGrid,
    optional,
    seriesTable,
} from "@/components/analytics/shared";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
/** Countries the peak-hour heatmap shows. */
const HEATMAP_COUNTRIES = 12;

const SORTS: {
    id: string;
    label: string;
    read: (row: CountrySummary) => number;
}[] = [
    { id: "active", label: "Active player-days", read: (row) => row.active_player_days },
    { id: "new", label: "New users", read: (row) => row.new_users },
    { id: "playtime", label: "Playtime", read: (row) => row.playtime_seconds },
    { id: "sessions", label: "Sessions", read: (row) => row.sessions },
    {
        id: "session",
        label: "Average session",
        read: (row) => row.average_session_seconds ?? -1,
    },
    {
        id: "per_day",
        label: "Playtime per active day",
        read: (row) => row.playtime_per_active_day_seconds ?? -1,
    },
    { id: "peak", label: "Peak concurrent", read: (row) => row.peak_concurrent },
];

export function CountriesSection({
    query,
    fetch,
}: {
    query: UseQueryResult<CountriesResponse>;
    /** The range's options, for the per-country series. */
    fetch: QueryOptions;
}) {
    const [chosen, setCountry] = useState("");
    const [sort, setSort] = useState("active");
    const known = (query.data?.countries ?? []).filter((row) => row.country);
    const country = known.some((row) => row.country === chosen) ? chosen : (known[0]?.country ?? "");

    const picked = useAnalyticsQuery<CountriesResponse>("/countries", {
        ...fetch,
        enabled: fetch.enabled && country !== "",
        params: { ...fetch.params, country },
    });

    return (
        <Section
            id="countries"
            title="Countries"
            description="Each player is counted under the country their client reported that day, else their last known location; Unknown means neither. Active means playtime that day, matching DAU in the daily series, so active player-days summed over countries equals the range's summed DAU. Distinct players across the whole range are not available per country, only per day. Playtime comes from daily playtime; sessions, peak concurrency and peak hours come from play sessions, a player with two clients open counting once. Hours are UTC."
        >
            <SectionBody query={query} what="countries">
                {(data, dimmed) => {
                    const rows = data.countries;
                    const totalActive = rows.reduce(
                        (sum, row) => sum + row.active_player_days,
                        0,
                    );
                    const sortBy = SORTS.find((one) => one.id === sort) ?? SORTS[0];
                    const sorted = [...rows].sort(
                        (a, b) => sortBy.read(b) - sortBy.read(a),
                    );

                    const loadedPeaks = rows
                        .filter((row) => row.country && row.peak_hours.some((days) => days > 0))
                        .slice(0, HEATMAP_COUNTRIES)
                        .map((row) => ({
                            code: row.country,
                            days: row.peak_hours.reduce((sum, days) => sum + days, 0),
                        }));
                    const peakCounts = loadedPeaks.map(
                        (row) => rows.find((one) => one.country === row.code)!.peak_hours,
                    );

                    const scattered = rows.filter(
                        (row) => row.country && row.average_session_seconds != null,
                    );
                    const r = correlation(
                        scattered.map((row) => row.average_daily_active),
                        scattered.map((row) => row.average_session_seconds ?? 0),
                    );

                    const controls = (
                        <Select value={sort} onValueChange={setSort}>
                            <SelectTrigger size="sm" aria-label="Sort countries by">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {SORTS.map((option) => (
                                    <SelectItem key={option.id} value={option.id}>
                                        Sort by {option.label.toLowerCase()}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    );

                    return (
                        <div
                            className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}
                        >
                            <TileGrid>
                                <StatTile
                                    icon={<Globe size={16} />}
                                    label="Countries with activity"
                                    value={formatNumber(
                                        rows.filter(
                                            (row) =>
                                                row.country &&
                                                row.active_player_days > 0,
                                        ).length,
                                    )}
                                    sub={rangeLabel(data.start, data.end)}
                                />
                                <StatTile
                                    icon={<Users size={16} />}
                                    label="Top country"
                                    value={rows[0] ? countryName(rows[0].country) : "—"}
                                    sub={
                                        rows[0]
                                            ? `${formatRate(rows[0].share_of_activity)} of active player-days`
                                            : undefined
                                    }
                                />
                                <StatTile
                                    icon={<Activity size={16} />}
                                    label="Active player-days"
                                    value={formatNumber(totalActive)}
                                    sub="Summed over every country"
                                />
                                <StatTile
                                    icon={<MapPinOff size={16} />}
                                    label="Unknown location"
                                    value={formatRate(
                                        rows.find((row) => !row.country)
                                            ?.share_of_activity ?? 0,
                                    )}
                                    sub="Share of active player-days"
                                />
                            </TileGrid>

                            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                                <ChartCard
                                    title="Share of activity"
                                    subtitle="Active player-days per country"
                                    table={{
                                        columns: ["Country", "Active player-days", "Share"],
                                        rows: rows.map((row) => [
                                            countryName(row.country),
                                            formatNumber(row.active_player_days),
                                            formatRate(row.share_of_activity),
                                        ]),
                                    }}
                                >
                                    <PieChart
                                        items={rows.map((row) => ({
                                            key: row.country,
                                            label: countryName(row.country),
                                            value: row.active_player_days,
                                        }))}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Session length vs daily actives"
                                    subtitle={`One dot per known country${r === null ? "" : ` · Pearson r = ${r.toFixed(2)}`}`}
                                    table={{
                                        columns: [
                                            "Country",
                                            "Average daily active",
                                            "Average session",
                                        ],
                                        rows: scattered.map((row) => [
                                            countryName(row.country),
                                            row.average_daily_active.toFixed(1),
                                            optional(
                                                row.average_session_seconds,
                                                formatDuration,
                                            ),
                                        ]),
                                    }}
                                >
                                    <ScatterChart
                                        points={scattered.map((row) => ({
                                            key: row.country,
                                            label: countryName(row.country),
                                            x: row.average_daily_active,
                                            y: (row.average_session_seconds ?? 0) / 60,
                                        }))}
                                        xLabel="Average daily active players"
                                        yLabel="Average session (min)"
                                        formatX={(value) => value.toFixed(1)}
                                        formatY={(value) => `${value.toFixed(0)}m`}
                                    />
                                </ChartCard>
                            </div>

                            <ChartCard
                                title="When each country peaks"
                                subtitle={`How many days each country's peak concurrency fell in each UTC hour · the ${loadedPeaks.length} busiest known countries`}
                                table={{
                                    columns: ["Country", ...HOURS.map(formatHourOfDay)],
                                    rows: loadedPeaks.map((row, index) => [
                                        countryName(row.code),
                                        ...peakCounts[index].map(formatNumber),
                                    ]),
                                }}
                            >
                                {loadedPeaks.length === 0 ? (
                                    <div className="text-sm text-muted-foreground">
                                        No country reported a peak in this range.
                                    </div>
                                ) : (
                                    <Heatmap
                                        rowLabels={loadedPeaks.map((row) => row.code)}
                                        colLabels={HOURS.map((hour) =>
                                            String(hour).padStart(2, "0"),
                                        )}
                                        values={peakCounts}
                                        formatValue={formatNumber}
                                        scaleLabel="Days peaking"
                                        cellTitle={(row, col) =>
                                            `${countryName(loadedPeaks[row].code)} · ${formatHourOfDay(col)} UTC\nPeaked here on ${formatNumber(peakCounts[row][col])} of ${formatNumber(loadedPeaks[row].days)} days`
                                        }
                                    />
                                )}
                            </ChartCard>

                            <ChartCard
                                title="Every country"
                                actions={controls}
                                tableMaxHeight="32rem"
                                table={{
                                    columns: [
                                        "Country",
                                        "Active player-days",
                                        "Avg daily active",
                                        "Share",
                                        "New users",
                                        "Playtime",
                                        "Sessions",
                                        "Avg session",
                                        "Playtime / active day",
                                        "Peak concurrent",
                                        "Usual peak hour",
                                    ],
                                    rows: sorted.map((row) => [
                                        countryName(row.country),
                                        formatNumber(row.active_player_days),
                                        row.average_daily_active.toFixed(1),
                                        formatRate(row.share_of_activity),
                                        formatNumber(row.new_users),
                                        formatDuration(row.playtime_seconds),
                                        formatNumber(row.sessions),
                                        optional(
                                            row.average_session_seconds,
                                            formatDuration,
                                        ),
                                        optional(
                                            row.playtime_per_active_day_seconds,
                                            formatDuration,
                                        ),
                                        formatNumber(row.peak_concurrent),
                                        optional(row.usual_peak_hour, formatHourOfDay),
                                    ]),
                                }}
                            />
                        </div>
                    );
                }}
            </SectionBody>

            <div className="flex items-center gap-2">
                <Select value={country} onValueChange={setCountry}>
                    <SelectTrigger aria-label="Country to chart" className="min-w-56">
                        <Globe className="text-muted-foreground" />
                        <SelectValue placeholder="Pick a country to chart" />
                    </SelectTrigger>
                    <SelectContent>
                        {known.map((row) => (
                            <SelectItem key={row.country} value={row.country}>
                                {countryName(row.country)}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
            {country !== "" && (
                <SectionBody query={picked} what={`${countryName(country)}'s days`}>
                    {(data, dimmed) => {
                        const days = data.series;
                        const keys = days.map((day) => day.day);
                        const labels = days.map((day) => formatDayLabel(day.day));
                        const players: ChartSeries[] = [
                            {
                                key: "active",
                                name: "Active players",
                                color: SERIES_COLORS[0],
                                values: days.map((day) => day.active_players),
                            },
                            {
                                key: "new",
                                name: "New users",
                                color: SERIES_COLORS[1],
                                values: days.map((day) => day.new_users),
                            },
                            {
                                key: "peak",
                                name: "Peak concurrent",
                                color: SERIES_COLORS[2],
                                values: days.map((day) => day.peak_concurrent),
                            },
                        ];
                        const playtime: ChartSeries[] = [
                            {
                                key: "playtime",
                                name: "Playtime (hours)",
                                color: SERIES_COLORS[0],
                                values: days.map((day) =>
                                    toHours(day.playtime_seconds),
                                ),
                            },
                        ];
                        const name = countryName(country);

                        return (
                            <div
                                className={`grid grid-cols-1 gap-4 xl:grid-cols-2 ${dimmed ? "opacity-50" : ""}`}
                            >
                                <ChartCard
                                    title={`${name}: players`}
                                    subtitle="Per UTC day"
                                    table={{
                                        columns: [
                                            "Day",
                                            "Active",
                                            "New",
                                            "Peak concurrent",
                                            "Peak hour",
                                            "Sessions",
                                            "Playtime",
                                        ],
                                        rows: days.map((day) => [
                                            formatDayLabel(day.day),
                                            formatNumber(day.active_players),
                                            formatNumber(day.new_users),
                                            formatNumber(day.peak_concurrent),
                                            optional(day.peak_hour, formatHourOfDay),
                                            formatNumber(day.sessions),
                                            formatDuration(day.playtime_seconds),
                                        ]),
                                    }}
                                >
                                    <LineChart labels={labels} x={keys} series={players} />
                                </ChartCard>
                                <ChartCard
                                    title={`${name}: playtime`}
                                    table={seriesTable("Day", labels, playtime, formatHours)}
                                >
                                    <LineChart
                                        labels={labels} x={keys}
                                        series={playtime}
                                        area
                                        formatValue={formatHours}
                                        formatTick={formatHours}
                                       
                                    />
                                </ChartCard>
                            </div>
                        );
                    }}
                </SectionBody>
            )}
        </Section>
    );
}
