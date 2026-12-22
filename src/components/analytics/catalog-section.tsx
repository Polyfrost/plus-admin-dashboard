import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { CalendarHeart, Eye, Gift, Layers, ShoppingCart, Shirt, TrendingUp, Users, Wallet } from "lucide-react";
import {
    correlation,
    formatMinor,
    formatNumber,
    formatRate,
    shiftDay,
    utcToday,
    type CatalogItem,
    type CatalogResponse,
    type CatalogSort,
} from "@/lib/analytics";
import { useAnalyticsQuery } from "@/lib/analytics-query";
import { DAY_PERIODS, rangeLabel } from "@/lib/analytics-range";
import { useSession } from "@/lib/session";
import { OptionSelect } from "@/components/store/shared";
import {
    ChartCard,
    HBarList,
    PieChart,
    ScatterChart,
    Section,
    StatTile,
} from "@/components/viz";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { SectionBody, TileGrid, optional } from "@/components/analytics/shared";

const CATALOG_SORTS: { id: CatalogSort; label: string; revenue?: boolean }[] = [
    { id: "views", label: "Views" },
    { id: "acquisitions", label: "Acquisitions" },
    { id: "conversion", label: "Conversion" },
    { id: "revenue", label: "Revenue", revenue: true },
];

const itemKey = (item: CatalogItem) =>
    item.group_id != null ? `g${item.group_id}` : `c${item.cosmetic_id}`;

const itemName = (item: CatalogItem) =>
    item.name?.trim()
        ? item.name
        : item.group_id != null
          ? `Group #${item.group_id}`
          : `Cosmetic #${item.cosmetic_id}`;

const total = (items: CatalogItem[], read: (item: CatalogItem) => number) => items.reduce((sum, item) => sum + read(item), 0);

/** How the items were acquired; Other is what the bands don't cover. */
function acquisitionSources(items: CatalogItem[], salesKnown: boolean) {
    const paid = total(items, (item) => item.acquisitions_paid ?? 0);
    const free = total(items, (item) => item.acquisitions_free ?? 0);
    const granted = total(items, (item) => item.acquisitions_granted);
    const event = total(items, (item) => item.acquisitions_event);
    return [
        ...(salesKnown
            ? [
                  { key: "paid", label: "Paid", value: paid },
                  { key: "free", label: "Free checkout", value: free },
              ]
            : []),
        { key: "granted", label: "Admin grant", value: granted },
        { key: "event", label: "Event reward", value: event },
        {
            key: "other",
            label: salesKnown ? "Other" : "Purchases & other",
            value: Math.max(0, total(items, (item) => item.acquisitions) - paid - free - granted - event),
        },
    ];
}

export function CatalogSection({
    query,
    sort,
    setSort,
    limit,
    setLimit,
    canSeeRevenue,
}: {
    query: UseQueryResult<CatalogResponse>;
    sort: CatalogSort;
    setSort: (sort: CatalogSort) => void;
    limit: number;
    setLimit: (limit: number) => void;
    canSeeRevenue: boolean;
}) {
    const controls = (
        <div className="flex items-center gap-2">
            <Select
                value={sort}
                onValueChange={(value) => setSort(value as CatalogSort)}
            >
                <SelectTrigger size="sm" aria-label="Sort items by">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {CATALOG_SORTS.filter(
                        (option) => !option.revenue || canSeeRevenue,
                    ).map((option) => (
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
                <SelectTrigger size="sm" aria-label="How many items to list">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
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
            title="Item performance"
            description="An item is a variant group or a cosmetic without variants, so a player who gets several variants of one group counts once. Views are counted when a cosmetic is opened and summed over a group's variants. Acquisitions count distinct players per item per day, summed over the days, matching cosmetics acquired in the daily series. Conversion is acquisitions ÷ views and can exceed 100% for items acquired in a bundle without being opened. Paid and free are priced from the order line that delivered the item; revenue splits a line's total evenly over the distinct items it delivered. Refunds and chargebacks are counted on the day they happened. Without View revenue the sales figures are hidden. Owners, equipped and per-variant figures come from the latest weekly snapshot on or before the range's end."
        >
            <SectionBody query={query} what="the catalog">
                {(data, dimmed) => {
                    const items = data.items;
                    const salesKnown = items.some(
                        (item) => item.acquisitions_paid != null,
                    );

                    const metricOf = (item: CatalogItem) =>
                        sort === "views"
                            ? item.views
                            : sort === "conversion"
                              ? (item.conversion ?? 0) * 100
                              : sort === "revenue" && salesKnown
                                ? (item.revenue_minor ?? 0)
                                : item.acquisitions;
                    const metricLabel =
                        sort === "revenue" && !salesKnown
                            ? "acquisitions"
                            : (CATALOG_SORTS.find((one) => one.id === sort)
                                  ?.label.toLowerCase() ?? sort);
                    const formatMetric = (value: number) =>
                        sort === "conversion"
                            ? `${value.toFixed(1)}%`
                            : metricLabel === "revenue"
                              ? formatMinor(value)
                              : formatNumber(value);

                    const views = total(items, (item) => item.views);
                    const acquisitions = total(items, (item) => item.acquisitions);
                    const paid = total(items, (item) => item.acquisitions_paid ?? 0);
                    const free = total(items, (item) => item.acquisitions_free ?? 0);
                    const granted = total(items, (item) => item.acquisitions_granted);
                    const event = total(items, (item) => item.acquisitions_event);
                    const revenue = total(items, (item) => item.revenue_minor ?? 0);
                    const returned = total(
                        items,
                        (item) => (item.refunded ?? 0) + (item.charged_back ?? 0),
                    );

                    const sources = acquisitionSources(items, salesKnown);

                    const viewed = items.filter((item) => item.views > 0);
                    const r = correlation(
                        viewed.map((item) => item.views),
                        viewed.map((item) => item.acquisitions),
                    );
                    const variants = items.flatMap((item) =>
                        item.variants.map((variant) => ({ item, variant })),
                    );

                    return (
                        <div
                            className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}
                        >
                            <TileGrid>
                                <StatTile
                                    icon={<Layers size={16} />}
                                    label="Items listed"
                                    value={formatNumber(items.length)}
                                    sub={rangeLabel(data.start, data.end)}
                                />
                                <StatTile
                                    icon={<Eye size={16} />}
                                    label="Views"
                                    value={formatNumber(views)}
                                    sub="Across the listed items"
                                />
                                <StatTile
                                    icon={<ShoppingCart size={16} />}
                                    label="Acquisitions"
                                    value={formatNumber(acquisitions)}
                                    sub={
                                        salesKnown
                                            ? `${formatNumber(paid)} paid, ${formatNumber(free)} free`
                                            : "Across the listed items"
                                    }
                                />
                                {salesKnown && (
                                    <StatTile
                                        icon={<Wallet size={16} />}
                                        label="Revenue"
                                        value={formatMinor(revenue)}
                                        sub={`${formatNumber(returned)} order lines refunded or charged back`}
                                    />
                                )}
                                <StatTile
                                    icon={<Gift size={16} />}
                                    label="Granted"
                                    value={formatNumber(granted)}
                                    sub="Handed out by an admin"
                                />
                                <StatTile
                                    icon={<CalendarHeart size={16} />}
                                    label="Event rewards"
                                    value={formatNumber(event)}
                                />
                                <StatTile
                                    icon={<TrendingUp size={16} />}
                                    label="Blended conversion"
                                    value={
                                        views > 0
                                            ? formatRate(acquisitions / views)
                                            : "—"
                                    }
                                    sub="Acquisitions ÷ views"
                                />
                            </TileGrid>

                            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                                <ChartCard
                                    title={`Top ${limit} by ${metricLabel}`}
                                    actions={controls}
                                    table={{
                                        columns: [
                                            "Item",
                                            metricLabel.replace(/^./, (first) =>
                                                first.toUpperCase(),
                                            ),
                                        ],
                                        rows: items
                                            .slice(0, limit)
                                            .map((item) => [
                                                itemName(item),
                                                formatMetric(metricOf(item)),
                                            ]),
                                    }}
                                >
                                    <HBarList
                                        items={items.slice(0, limit).map((item) => ({
                                            key: itemKey(item),
                                            label: itemName(item),
                                            value: metricOf(item),
                                        }))}
                                        formatValue={formatMetric}
                                        empty="No items matched this range."
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="How the listed items were acquired"
                                    subtitle="Other is what the listed bands do not cover, such as in-game grants"
                                    table={{
                                        columns: ["Source", "Acquisitions"],
                                        rows: sources.map((source) => [
                                            source.label,
                                            formatNumber(source.value),
                                        ]),
                                    }}
                                >
                                    <PieChart items={sources} />
                                </ChartCard>
                            </div>

                            <ChartCard
                                title="Views vs acquisitions"
                                subtitle={`One dot per listed item that was viewed${r === null ? "" : ` · Pearson r = ${r.toFixed(2)}`}`}
                            >
                                <ScatterChart
                                    points={viewed.map((item) => ({
                                        key: itemKey(item),
                                        label: itemName(item),
                                        x: item.views,
                                        y: item.acquisitions,
                                    }))}
                                    xLabel="Views"
                                    yLabel="Acquisitions"
                                />
                            </ChartCard>

                            <ChartCard
                                title="Every listed item"
                                tableMaxHeight="32rem"
                                table={{
                                    columns: [
                                        "Item",
                                        "Type",
                                        "Variants",
                                        "Views",
                                        "Acquisitions",
                                        "Paid",
                                        "Free",
                                        "Granted",
                                        "Event",
                                        "Revenue",
                                        "Refunded",
                                        "Refunded amount",
                                        "Charged back",
                                        "Charged back amount",
                                        "Conversion",
                                        "Owners",
                                        "Equipped",
                                        "Shelf rate",
                                    ],
                                    rows: items.map((item) => [
                                        itemName(item),
                                        item.type,
                                        item.variants.length > 0
                                            ? formatNumber(item.variants.length)
                                            : "—",
                                        formatNumber(item.views),
                                        formatNumber(item.acquisitions),
                                        optional(item.acquisitions_paid),
                                        optional(item.acquisitions_free),
                                        formatNumber(item.acquisitions_granted),
                                        formatNumber(item.acquisitions_event),
                                        optional(item.revenue_minor, formatMinor),
                                        optional(item.refunded),
                                        optional(item.refunded_minor, formatMinor),
                                        optional(item.charged_back),
                                        optional(item.charged_back_minor, formatMinor),
                                        optional(item.conversion, formatRate),
                                        optional(item.owners),
                                        optional(item.equipped),
                                        optional(item.shelf_rate, formatRate),
                                    ]),
                                    sortValues: items.map((item) => [
                                        itemName(item),
                                        item.type,
                                        item.variants.length,
                                        item.views,
                                        item.acquisitions,
                                        item.acquisitions_paid,
                                        item.acquisitions_free,
                                        item.acquisitions_granted,
                                        item.acquisitions_event,
                                        item.revenue_minor,
                                        item.refunded,
                                        item.refunded_minor,
                                        item.charged_back,
                                        item.charged_back_minor,
                                        item.conversion,
                                        item.owners,
                                        item.equipped,
                                        item.shelf_rate,
                                    ]),
                                }}
                            />

                            {variants.length > 0 && (
                                <ChartCard
                                    title="Variants of the listed groups"
                                    subtitle="Views per variant; owners and equipped from the weekly snapshot"
                                    tableMaxHeight="32rem"
                                    table={{
                                        columns: [
                                            "Item",
                                            "Variant",
                                            "Cosmetic ID",
                                            "Views",
                                            "Owners",
                                            "Equipped",
                                        ],
                                        rows: variants.map(({ item, variant }) => [
                                            itemName(item),
                                            variant.variant_name?.trim() || "—",
                                            formatNumber(variant.cosmetic_id),
                                            formatNumber(variant.views),
                                            optional(variant.owners),
                                            optional(variant.equipped),
                                        ]),
                                    }}
                                />
                            )}
                        </div>
                    );
                }}
            </SectionBody>
        </Section>
    );
}

/** One cosmetic's item performance, for its sheet. */
export function CosmeticCatalog({ cosmeticId }: { cosmeticId: number }) {
    const { env } = useSession();
    const [days, setDays] = useState("30");
    const end = utcToday();
    const query = useAnalyticsQuery<CatalogResponse>("/catalog", {
        env,
        nonce: 0,
        enabled: true,
        params: { start: shiftDay(end, 1 - Number(days)), end, cosmetic_id: cosmeticId },
    });

    return (
        <div className="flex flex-col gap-4">
            <OptionSelect aria-label="Period" value={days} onChange={setDays} options={DAY_PERIODS} className="w-auto min-w-40 self-start" />
            <SectionBody query={query} what="this cosmetic's analytics">
                {(data, dimmed) => {
                    // A backend without the filter answers with the top items instead.
                    const item = data.items.find(
                        (one) => one.cosmetic_id === cosmeticId || one.variants.some((variant) => variant.cosmetic_id === cosmeticId),
                    );
                    if (!item) return <p className="text-sm text-muted-foreground">No figures for this cosmetic yet.</p>;
                    const salesKnown = item.acquisitions_paid != null;
                    const sources = acquisitionSources([item], salesKnown);
                    return (
                        <div className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}>
                            <TileGrid>
                                <StatTile icon={<Eye size={16} />} label="Views" value={formatNumber(item.views)} sub={rangeLabel(data.start, data.end)} />
                                <StatTile
                                    icon={<ShoppingCart size={16} />}
                                    label="Acquisitions"
                                    value={formatNumber(item.acquisitions)}
                                    sub={salesKnown ? `${optional(item.acquisitions_paid)} paid, ${optional(item.acquisitions_free)} free` : undefined}
                                />
                                {salesKnown && (
                                    <StatTile
                                        icon={<Wallet size={16} />}
                                        label="Revenue"
                                        value={optional(item.revenue_minor, formatMinor)}
                                        sub={`${formatNumber((item.refunded ?? 0) + (item.charged_back ?? 0))} order lines refunded or charged back`}
                                    />
                                )}
                                <StatTile icon={<TrendingUp size={16} />} label="Conversion" value={optional(item.conversion, formatRate)} sub="Acquisitions ÷ views" />
                                <StatTile icon={<Users size={16} />} label="Owners" value={optional(item.owners)} sub="Latest weekly snapshot" />
                                <StatTile icon={<Shirt size={16} />} label="Equipped" value={optional(item.equipped)} sub={`Shelf rate ${optional(item.shelf_rate, formatRate)}`} />
                            </TileGrid>
                            <ChartCard
                                title="How it was acquired"
                                table={{ columns: ["Source", "Acquisitions"], rows: sources.map((source) => [source.label, formatNumber(source.value)]) }}
                            >
                                <PieChart items={sources} />
                            </ChartCard>
                            {item.variants.length > 0 && (
                                <ChartCard
                                    title="Variants"
                                    subtitle="Views per variant; owners and equipped from the weekly snapshot"
                                    table={{
                                        columns: ["Variant", "Cosmetic ID", "Views", "Owners", "Equipped"],
                                        rows: item.variants.map((variant) => [
                                            variant.variant_name?.trim() || "—",
                                            formatNumber(variant.cosmetic_id),
                                            formatNumber(variant.views),
                                            optional(variant.owners),
                                            optional(variant.equipped),
                                        ]),
                                    }}
                                />
                            )}
                        </div>
                    );
                }}
            </SectionBody>
        </div>
    );
}
