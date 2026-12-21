import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Activity, Globe, MapPinOff, Users } from "lucide-react";
import {
    countryName,
    formatDayLabel,
    formatDuration,
    formatHourOfDay,
    formatHours,
    formatNumber,
    formatRate,
    toHours,
    type CountriesResponse,
    type EngagementResponse,
    type OrdersResponse,
} from "@/lib/analytics";
import { rangeLabel } from "@/lib/analytics-range";
import {
    useAnalyticsQuery,
    type QueryOptions,
} from "@/lib/analytics-query";
import {
    METRIC_GROUPS,
    activityView,
    retentionView,
    revenueView,
    type CountryView,
} from "@/lib/country-metrics";
import { WorldMap } from "@/components/analytics/world-map";
import {
    ChartCard,
    HBarList,
    Heatmap,
    LineChart,
    SERIES_COLORS,
    Section,
    StatTile,
    type ChartSeries,
} from "@/components/viz";
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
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

export function CountriesSection({
    query,
    fetch,
    canSeeRevenue,
}: {
    query: UseQueryResult<CountriesResponse>;
    /** The range's options, for the per-country series. */
    fetch: QueryOptions;
    canSeeRevenue: boolean;
}) {
    const [chosen, setCountry] = useState("");
    const [metricId, setMetric] = useState("active");
    const groups = METRIC_GROUPS.filter((one) => one.source !== "revenue" || canSeeRevenue);
    const group = groups.find((one) => one.metrics.some(({ id }) => id === metricId)) ?? groups[0];
    const metric = group.metrics.find((one) => one.id === metricId) ?? group.metrics[0];

    const retention = useAnalyticsQuery<EngagementResponse>("/retention/engagement", {
        ...fetch,
        enabled: fetch.enabled && group.source === "retention",
    });
    const orders = useAnalyticsQuery<OrdersResponse>("/orders", {
        ...fetch,
        enabled: fetch.enabled && group.source === "revenue",
    });
    const known = (query.data?.countries ?? []).filter((row) => row.country);
    const country = known.some((row) => row.country === chosen) ? chosen : (known[0]?.country ?? "");

    const picked = useAnalyticsQuery<CountriesResponse>("/countries", {
        ...fetch,
        enabled: fetch.enabled && country !== "",
        params: { ...fetch.params, country },
    });

    const map = (view: CountryView, dimmed: boolean) => (
        <div className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
                <ChartCard
                    title={`${metric.label} by country`}
                    subtitle={`${group.basis} · click a country to chart its days below`}
                    className="xl:col-span-3"
                >
                    <WorldMap
                        label={metric.label}
                        values={view.values}
                        format={metric.format}
                        totals={!metric.sample}
                        selected={country}
                        onSelect={(code) => {
                            if (known.some((row) => row.country === code)) setCountry(code);
                        }}
                    />
                </ChartCard>
                <ChartCard title="Top countries">
                    <HBarList
                        items={view.values
                            .filter((one) => !one.thin && (one.value ?? 0) > 0)
                            .map((one) => ({
                                key: one.code,
                                label: countryName(one.code),
                                value: one.value ?? 0,
                            }))}
                        formatValue={metric.format}
                    />
                </ChartCard>
            </div>
            <ChartCard
                title="Every country"
                subtitle={`Sorted by ${metric.label.toLowerCase()}`}
                tableMaxHeight="32rem"
                table={{
                    columns: ["Country", ...view.columns],
                    rows: view.rows.map((row) => [countryName(row.code), ...row.cells]),
                }}
            />
        </div>
    );

    return (
        <Section
            id="countries"
            title="Countries"
            description="Each player is counted under the country their client reported that day, else their last known location; Unknown means neither. Active means playtime that day, matching DAU in the daily series, so active player-days summed over countries equals the range's summed DAU. Distinct players across the whole range are not available per country, only per day. Playtime comes from daily playtime; sessions, peak concurrency and peak hours come from play sessions, a player with two clients open counting once. Hours are UTC."
        >
            <div>
                <Select value={metric.id} onValueChange={setMetric}>
                    <SelectTrigger aria-label="Analytics to map" className="min-w-56">
                        <Globe className="text-muted-foreground" />
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {groups.map((one) => (
                            <SelectGroup key={one.source}>
                                <SelectLabel>{one.label}</SelectLabel>
                                {one.metrics.map((option) => (
                                    <SelectItem key={option.id} value={option.id}>
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </SelectGroup>
                        ))}
                    </SelectContent>
                </Select>
            </div>
            {group.source === "activity" && (
                <SectionBody query={query} what="countries">
                    {(data, dimmed) => map(activityView(metric.id, data.countries), dimmed)}
                </SectionBody>
            )}
            {group.source === "retention" && (
                <SectionBody query={retention} what="retention by country">
                    {(data, dimmed) => map(retentionView(metric.id, data.by_country), dimmed)}
                </SectionBody>
            )}
            {group.source === "revenue" && (
                <SectionBody query={orders} what="revenue by country">
                    {(data, dimmed) => map(revenueView(metric.id, data.countries), dimmed)}
                </SectionBody>
            )}

            <SectionBody query={query} what="countries">
                {(data, dimmed) => {
                    const rows = data.countries;
                    const totalActive = rows.reduce(
                        (sum, row) => sum + row.active_player_days,
                        0,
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
