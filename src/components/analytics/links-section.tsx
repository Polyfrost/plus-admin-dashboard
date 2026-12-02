import type { UseQueryResult } from "@tanstack/react-query";
import { MousePointerClick, ShoppingCart, UserPlus, Wallet } from "lucide-react";
import {
    LINK_CLICKS_SINCE,
    formatDayLabel,
    formatMinor,
    formatNumber,
    type LinkPerformance,
    type LinksResponse,
} from "@/lib/analytics";
import { rangeLabel } from "@/lib/analytics-range";
import {
    ChartCard,
    ColumnChart,
    HBarList,
    LineChart,
    SERIES_COLORS,
    Section,
    StatTile,
    type ChartSeries,
} from "@/components/viz";
import {
    SectionBody,
    TileGrid,
    optional,
    seriesTable,
} from "@/components/analytics/shared";

/** Links charted one line each; the rest fold into "Other" or the table. */
const CHARTED = SERIES_COLORS.length - 1;

/** Links sharing a creator code report the same orders, so count each code once. */
function byCode(links: LinkPerformance[]) {
    const codes = new Map<string, { code: string; orders: number; revenue: number | null; slugs: string[] }>();
    for (const link of links) {
        if (!link.referral_code) continue;
        const entry = codes.get(link.referral_code);
        if (entry) {
            entry.slugs.push(link.slug);
            continue;
        }
        codes.set(link.referral_code, {
            code: link.referral_code,
            orders: link.code_orders ?? 0,
            revenue: link.code_revenue_minor ?? null,
            slugs: [link.slug],
        });
    }
    return [...codes.values()].sort((a, b) => b.orders - a.orders);
}

export function LinksSection({
    query,
}: {
    query: UseQueryResult<LinksResponse>;
}) {
    return (
        <Section
            id="links"
            title="Tracked links"
            description={`Clicks count every follow by something that is not a bot, repeat visits included. Clicks were only counted per day from ${formatDayLabel(LINK_CLICKS_SINCE)}; earlier days are unknown and left blank, not zero. New visitors are visitors following a link for the first time, told apart by a salted hash of IP and user agent, on the day of that first visit. For a link with a creator code, orders are every order booked that day with the code, free ones included, wherever the buyer found it — links sharing a code show the same orders. Revenue is their total charged and needs View revenue.`}
        >
            <SectionBody query={query} what="tracked links">
                {(data, dimmed) => {
                    const links = data.links;
                    const days = links[0]?.days ?? [];
                    const keys = days.map((day) => day.day);
                    const labels = days.map((day) => formatDayLabel(day.day));
                    const counted = (day: string) => day >= LINK_CLICKS_SINCE;
                    const charted = links.slice(0, CHARTED);
                    const rest = links.slice(CHARTED);

                    const clicks: ChartSeries[] = charted.map((link, index) => ({
                        key: link.slug,
                        name: `/${link.slug}`,
                        color: SERIES_COLORS[index],
                        values: link.days.map((day) =>
                            counted(day.day) ? day.clicks : null,
                        ),
                    }));
                    const visitors: ChartSeries[] = [
                        ...charted.map((link, index) => ({
                            key: link.slug,
                            name: `/${link.slug}`,
                            color: SERIES_COLORS[index],
                            values: link.days.map((day) => day.new_visitors),
                        })),
                        ...(rest.length > 0
                            ? [
                                  {
                                      key: "__other",
                                      name: "Other links",
                                      color: "var(--muted-foreground)",
                                      values: days.map((_, index) =>
                                          rest.reduce(
                                              (sum, link) =>
                                                  sum + (link.days[index]?.new_visitors ?? 0),
                                              0,
                                          ),
                                      ),
                                  },
                              ]
                            : []),
                    ];

                    const codes = byCode(links);
                    const revenueKnown = codes.some((code) => code.revenue !== null);
                    const totalClicks = links.reduce((sum, link) => sum + link.clicks, 0);
                    const totalVisitors = links.reduce(
                        (sum, link) => sum + link.new_visitors,
                        0,
                    );

                    return (
                        <div
                            className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}
                        >
                            <TileGrid>
                                <StatTile
                                    icon={<MousePointerClick size={16} />}
                                    label="Clicks"
                                    value={formatNumber(totalClicks)}
                                    sub={
                                        data.start < LINK_CLICKS_SINCE
                                            ? `Counted from ${formatDayLabel(LINK_CLICKS_SINCE)} only`
                                            : rangeLabel(data.start, data.end)
                                    }
                                />
                                <StatTile
                                    icon={<UserPlus size={16} />}
                                    label="New visitors"
                                    value={formatNumber(totalVisitors)}
                                    sub="First visit to a link in the range"
                                />
                                <StatTile
                                    icon={<ShoppingCart size={16} />}
                                    label="Orders with a link's code"
                                    value={formatNumber(
                                        codes.reduce((sum, code) => sum + code.orders, 0),
                                    )}
                                    sub={`${formatNumber(codes.length)} creator codes, each counted once`}
                                />
                                {revenueKnown && (
                                    <StatTile
                                        icon={<Wallet size={16} />}
                                        label="Revenue with a link's code"
                                        value={formatMinor(
                                            codes.reduce(
                                                (sum, code) => sum + (code.revenue ?? 0),
                                                0,
                                            ),
                                        )}
                                    />
                                )}
                            </TileGrid>

                            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                                <ChartCard
                                    title="Clicks per day"
                                    subtitle={`The ${charted.length} most clicked links`}
                                    table={seriesTable("Day", labels, clicks)}
                                >
                                    <LineChart labels={labels} x={keys} series={clicks} zoom />
                                </ChartCard>
                                <ChartCard
                                    title="New visitors per day"
                                    subtitle="First visits, stacked by link"
                                    table={seriesTable("Day", labels, visitors)}
                                >
                                    <ColumnChart
                                        labels={labels} x={keys}
                                        series={visitors}
                                        stacked
                                        zoom
                                    />
                                </ChartCard>
                                <ChartCard
                                    title="Orders by creator code"
                                    subtitle="Every order with the code, wherever the buyer found it"
                                    table={{
                                        columns: [
                                            "Code",
                                            "Links",
                                            "Orders",
                                            ...(revenueKnown ? ["Revenue"] : []),
                                        ],
                                        rows: codes.map((code) => [
                                            code.code,
                                            code.slugs.map((slug) => `/${slug}`).join(", "),
                                            formatNumber(code.orders),
                                            ...(revenueKnown
                                                ? [optional(code.revenue, formatMinor)]
                                                : []),
                                        ]),
                                    }}
                                >
                                    <HBarList
                                        items={codes.map((code) => ({
                                            key: code.code,
                                            label: code.code,
                                            value: code.orders,
                                        }))}
                                        empty="No link carries a creator code."
                                    />
                                </ChartCard>
                                {revenueKnown && (
                                    <ChartCard title="Revenue by creator code">
                                        <HBarList
                                            items={[...codes]
                                                .sort(
                                                    (a, b) =>
                                                        (b.revenue ?? 0) - (a.revenue ?? 0),
                                                )
                                                .map((code) => ({
                                                    key: code.code,
                                                    label: code.code,
                                                    value: code.revenue ?? 0,
                                                }))}
                                            formatValue={formatMinor}
                                            color={SERIES_COLORS[2]}
                                        />
                                    </ChartCard>
                                )}
                            </div>

                            <ChartCard
                                title="Every link"
                                tableMaxHeight="32rem"
                                table={{
                                    columns: [
                                        "Link",
                                        "Target",
                                        "Code",
                                        "Clicks",
                                        "New visitors",
                                        "Unique visitors ever",
                                        "Code orders",
                                        ...(revenueKnown ? ["Code revenue"] : []),
                                    ],
                                    rows: links.map((link) => [
                                        `/${link.slug}`,
                                        link.target_url,
                                        link.referral_code ?? "—",
                                        formatNumber(link.clicks),
                                        formatNumber(link.new_visitors),
                                        formatNumber(link.unique_visitors),
                                        optional(link.code_orders),
                                        ...(revenueKnown
                                            ? [optional(link.code_revenue_minor, formatMinor)]
                                            : []),
                                    ]),
                                }}
                            />
                        </div>
                    );
                }}
            </SectionBody>
        </Section>
    );
}
