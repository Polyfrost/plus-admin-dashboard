import type { UseQueryResult } from "@tanstack/react-query";
import { Eye, Gift, Layers, ShoppingCart, TrendingUp, Wallet } from "lucide-react";
import {
    formatMinor,
    formatNumber,
    formatRate,
    type CatalogEntry,
    type CatalogResponse,
    type CatalogSort,
} from "@/lib/analytics";
import { rangeLabel } from "@/lib/analytics-range";
import { ChartCard, HBarList, Section, StatTile } from "@/components/viz";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { SectionBody, TileGrid, optional } from "@/components/analytics/shared";

const CATALOG_SORTS: { id: CatalogSort; label: string }[] = [
    { id: "views", label: "Views" },
    { id: "acquisitions", label: "Acquisitions" },
    { id: "conversion", label: "Conversion" },
];

const entryName = (entry: CatalogEntry) =>
    entry.name?.trim() ? entry.name : `Cosmetic #${entry.cosmetic_id}`;

export function CatalogSection({
    query,
    sort,
    setSort,
    limit,
    setLimit,
}: {
    query: UseQueryResult<CatalogResponse>;
    sort: CatalogSort;
    setSort: (sort: CatalogSort) => void;
    limit: number;
    setLimit: (limit: number) => void;
}) {
    const controls = (
        <div className="flex items-center gap-2">
            <Select
                value={sort}
                onValueChange={(value) => setSort(value as CatalogSort)}
            >
                <SelectTrigger size="sm" aria-label="Sort cosmetics by">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {CATALOG_SORTS.map((option) => (
                        <SelectItem key={option.id} value={option.id}>
                            Sort by {option.label.toLowerCase()}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <Select
                value={String(limit)}
                onValueChange={(value) => setLimit(Number(value))}
            >
                <SelectTrigger size="sm" aria-label="How many cosmetics to list">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {/* The backend caps the list at 100. */}
                    {[10, 25, 50, 100].map((option) => (
                        <SelectItem key={option} value={String(option)}>
                            Top {option}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </div>
    );

    return (
        <Section
            id="catalog"
            title="Cosmetic performance"
            description="Views are only counted when a cosmetic is opened, so one seen in a list but never opened does not register. Conversion can exceed 100% for cosmetics acquired in a bundle without being opened first. Paid and free are priced from the order line that delivered each cosmetic, so a free item in a paid basket counts as free. Revenue splits a line's total evenly across what it delivered, so a bundle's price is shared between its contents."
        >
            <SectionBody query={query} what="the catalog">
                {(data, dimmed) => {
                    const entries = data.cosmetics;

                    const metricOf = (entry: CatalogEntry) =>
                        sort === "views"
                            ? entry.views
                            : sort === "acquisitions"
                              ? entry.acquisitions
                              : (entry.conversion ?? 0) * 100;
                    const metricLabel =
                        sort === "conversion"
                            ? "conversion"
                            : sort === "acquisitions"
                              ? "acquisitions"
                              : "views";

                    const totals = entries.reduce(
                        (sum, entry) => ({
                            views: sum.views + entry.views,
                            acquisitions: sum.acquisitions + entry.acquisitions,
                            paid: sum.paid + entry.acquisitions_paid,
                            free: sum.free + entry.acquisitions_free,
                            granted: sum.granted + entry.acquisitions_granted,
                            revenue: sum.revenue + (entry.revenue_minor ?? 0),
                            returned:
                                sum.returned +
                                (entry.refunded ?? 0) +
                                (entry.charged_back ?? 0),
                        }),
                        {
                            revenue: 0,
                            returned: 0,
                            views: 0,
                            acquisitions: 0,
                            paid: 0,
                            free: 0,
                            granted: 0,
                        },
                    );

                    return (
                        <div
                            className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}
                        >
                            <TileGrid>
                                <StatTile
                                    icon={<Layers size={16} />}
                                    label="Cosmetics listed"
                                    value={formatNumber(entries.length)}
                                    sub={rangeLabel(data.start, data.end)}
                                />
                                <StatTile
                                    icon={<Eye size={16} />}
                                    label="Views"
                                    value={formatNumber(totals.views)}
                                    sub="Across the listed cosmetics"
                                />
                                <StatTile
                                    icon={<ShoppingCart size={16} />}
                                    label="Paid acquisitions"
                                    value={formatNumber(totals.paid)}
                                    sub={`of ${formatNumber(totals.acquisitions)} acquisitions`}
                                />
                                {entries.some((entry) => entry.revenue_minor != null) && (
                                    <StatTile
                                        icon={<Wallet size={16} />}
                                        label="Revenue"
                                        value={formatMinor(totals.revenue)}
                                        sub={`${formatNumber(totals.returned)} acquisitions refunded or charged back`}
                                    />
                                )}
                                <StatTile
                                    icon={<Gift size={16} />}
                                    label="Free acquisitions"
                                    value={formatNumber(totals.free)}
                                    sub="Purchases that came to zero"
                                />
                                <StatTile
                                    icon={<Gift size={16} />}
                                    label="Granted"
                                    value={formatNumber(totals.granted)}
                                    sub="Handed out by an admin"
                                />
                                <StatTile
                                    icon={<TrendingUp size={16} />}
                                    label="Blended conversion"
                                    value={
                                        totals.views > 0
                                            ? formatRate(
                                                  totals.acquisitions /
                                                      totals.views,
                                              )
                                            : "—"
                                    }
                                    sub="Acquisitions ÷ views"
                                />
                            </TileGrid>

                            <ChartCard
                                title={`Top 10 by ${metricLabel}`}
                                actions={controls}
                                table={{
                                    columns: [
                                        "Cosmetic",
                                        metricLabel.replace(/^./, (first) =>
                                            first.toUpperCase(),
                                        ),
                                    ],
                                    rows: entries
                                        .slice(0, 10)
                                        .map((entry) => [
                                            entryName(entry),
                                            sort === "conversion"
                                                ? `${metricOf(entry).toFixed(1)}%`
                                                : formatNumber(metricOf(entry)),
                                        ]),
                                }}
                            >
                                <HBarList
                                    items={entries.slice(0, 10).map((entry) => ({
                                        key: String(entry.cosmetic_id),
                                        label: entryName(entry),
                                        value: metricOf(entry),
                                    }))}
                                    formatValue={(value) =>
                                        sort === "conversion"
                                            ? `${value.toFixed(1)}%`
                                            : formatNumber(value)
                                    }
                                    empty="No cosmetics matched this range."
                                />
                            </ChartCard>

                            <ChartCard
                                title="Every listed cosmetic"
                                tableMaxHeight="32rem"
                                table={{
                                    columns: [
                                        "Cosmetic",
                                        "ID",
                                        "Views",
                                        "Acquisitions",
                                        "Paid",
                                        "Free",
                                        "Granted",
                                        "Revenue",
                                        "Refunded",
                                        "Charged back",
                                        "Conversion",
                                        "Owners",
                                        "Equipped",
                                        "Shelf rate",
                                    ],
                                    rows: entries.map((entry) => [
                                        entryName(entry),
                                        formatNumber(entry.cosmetic_id),
                                        formatNumber(entry.views),
                                        formatNumber(entry.acquisitions),
                                        formatNumber(entry.acquisitions_paid),
                                        formatNumber(entry.acquisitions_free),
                                        formatNumber(
                                            entry.acquisitions_granted,
                                        ),
                                        optional(entry.revenue_minor, formatMinor),
                                        optional(entry.refunded),
                                        optional(entry.charged_back),
                                        optional(entry.conversion, formatRate),
                                        optional(entry.owners),
                                        optional(entry.equipped),
                                        optional(entry.shelf_rate, formatRate),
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
