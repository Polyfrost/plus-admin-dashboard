import type { UseQueryResult } from "@tanstack/react-query";
import {
    Gift,
    Percent,
    Receipt,
    Repeat,
    ShieldAlert,
    ShoppingCart,
    Tag,
    Undo2,
    UserPlus,
    Users,
    Wallet,
} from "lucide-react";
import {
    countryName,
    formatDayLabel,
    formatMinor,
    formatNumber,
    formatRate,
    percentChange,
    type OrderTotals,
    type OrdersResponse,
    type ProductOrders,
} from "@/lib/analytics";
import {
    ChartCard,
    ColumnChart,
    HBarList,
    LineChart,
    PieChart,
    SERIES_COLORS,
    Section,
    StatTile,
    type ChartSeries,
} from "@/components/viz";
import {
    SectionBody,
    TileGrid,
    optional,
    previousData,
    seriesTable,
    versusLabel,
} from "@/components/analytics/shared";

/** Minor units are converted once, here, so the charts plot major units. */
const major = (minor: number) => minor / 100;
const amount = (value: number) => value.toFixed(2);

const productName = (product: ProductOrders) =>
    product.name?.trim() ||
    (product.bundle_id != null
        ? `Bundle #${product.bundle_id}`
        : product.cosmetic_group_id != null
          ? `Group #${product.cosmetic_group_id}`
          : product.cosmetic_id != null
            ? `Cosmetic #${product.cosmetic_id}`
            : product.product_id);

const productKind = (product: ProductOrders) =>
    product.bundle_id != null
        ? "Bundle"
        : product.cosmetic_group_id != null
          ? "Variant group"
          : product.cosmetic_id != null
            ? "Cosmetic"
            : "Unmapped";

export function OrdersSection({
    query,
    previous,
}: {
    query: UseQueryResult<OrdersResponse>;
    previous?: UseQueryResult<OrdersResponse>;
}) {
    return (
        <Section
            id="orders"
            title="Orders"
            description="Orders placed through a storefront (Stripe, PayNow or the free instant checkout) that completed, were refunded, partly refunded or charged back. Admin grants, event rewards and in-game grants are not orders. An order is booked on the UTC day it completed and stays there if it is refunded later; a refund is booked on the day it was processed and a chargeback on the day it landed, so net subtracts each once, in the period it happened. The buyer is whoever paid: the gifting player for a gift. Amounts are minor units divided by 100 and never converted between currencies."
        >
            <SectionBody query={query} what="orders">
                {(data, dimmed) => {
                    const totals = data.totals;
                    const before = previousData(query, previous);
                    const changeLabel = before
                        ? versusLabel(before.start, before.end)
                        : undefined;
                    const vs = (
                        read: (totals: OrderTotals) => number | null | undefined,
                        invert = false,
                    ) => ({
                        change: before
                            ? percentChange(read(totals), read(before.totals))
                            : null,
                        changeLabel,
                        invertChange: invert,
                    });

                    const days = data.days;
                    const keys = days.map((day) => day.day);
                    const labels = days.map((day) => formatDayLabel(day.day));
                    const money: ChartSeries[] = [
                        {
                            key: "gross",
                            name: "Gross",
                            color: SERIES_COLORS[0],
                            values: days.map((day) => major(day.gross_minor)),
                        },
                        {
                            key: "net",
                            name: "Net",
                            color: SERIES_COLORS[2],
                            values: days.map((day) =>
                                major(day.net_revenue_minor),
                            ),
                        },
                        {
                            key: "refunds",
                            name: "Refunds",
                            color: SERIES_COLORS[1],
                            values: days.map((day) => major(day.refund_minor)),
                        },
                        {
                            key: "chargebacks",
                            name: "Chargebacks",
                            color: SERIES_COLORS[7],
                            values: days.map((day) =>
                                major(day.chargeback_minor),
                            ),
                        },
                    ];
                    const counts: ChartSeries[] = [
                        {
                            key: "paid",
                            name: "Paid",
                            color: SERIES_COLORS[0],
                            values: days.map((day) => day.paid_orders),
                        },
                        {
                            key: "free",
                            name: "Free",
                            color: SERIES_COLORS[1],
                            values: days.map((day) => day.free_orders),
                        },
                        {
                            key: "unpriced",
                            name: "No amount recorded",
                            color: SERIES_COLORS[3],
                            values: days.map(
                                (day) =>
                                    day.orders - day.paid_orders - day.free_orders,
                            ),
                        },
                    ];
                    const discounted: ChartSeries[] = [
                        {
                            key: "discounted",
                            name: "Any discount",
                            color: SERIES_COLORS[0],
                            values: days.map((day) => day.discounted_orders),
                        },
                        {
                            key: "coupon",
                            name: "Coupon",
                            color: SERIES_COLORS[1],
                            values: days.map((day) => day.coupon_orders),
                        },
                        {
                            key: "sale",
                            name: "Sale",
                            color: SERIES_COLORS[2],
                            values: days.map((day) => day.sale_orders),
                        },
                    ];
                    const buyers: ChartSeries[] = [
                        {
                            key: "buyers",
                            name: "Buyers",
                            color: SERIES_COLORS[0],
                            values: days.map((day) => day.buyers),
                        },
                    ];

                    return (
                        <div
                            className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}
                        >
                            <TileGrid>
                                <StatTile
                                    icon={<Wallet size={16} />}
                                    label="Gross"
                                    value={formatMinor(totals.gross_minor)}
                                    sub="Tax included"
                                    {...vs((one) => one.gross_minor)}
                                />
                                <StatTile
                                    icon={<Wallet size={16} />}
                                    label="Net revenue"
                                    value={formatMinor(totals.net_revenue_minor)}
                                    sub="Gross − refunds − chargebacks"
                                    {...vs((one) => one.net_revenue_minor)}
                                />
                                <StatTile
                                    icon={<ShoppingCart size={16} />}
                                    label="Orders"
                                    value={formatNumber(totals.orders)}
                                    sub={`${formatNumber(totals.paid_orders)} paid, ${formatNumber(totals.free_orders)} free${totals.unpriced_orders > 0 ? `, ${formatNumber(totals.unpriced_orders)} without an amount` : ""}`}
                                    {...vs((one) => one.orders)}
                                />
                                <StatTile
                                    icon={<Receipt size={16} />}
                                    label="Average paid order"
                                    value={optional(
                                        totals.average_paid_order_minor,
                                        formatMinor,
                                    )}
                                    sub="Gross of paid orders ÷ paid orders"
                                    {...vs((one) => one.average_paid_order_minor)}
                                />
                                <StatTile
                                    icon={<Users size={16} />}
                                    label="Buyers"
                                    value={formatNumber(totals.buyers)}
                                    sub={`${formatNumber(totals.paying_buyers)} paid for an order`}
                                    {...vs((one) => one.buyers)}
                                />
                                <StatTile
                                    icon={<UserPlus size={16} />}
                                    label="New buyers"
                                    value={formatNumber(totals.new_buyers)}
                                    sub="First order ever in the range"
                                    {...vs((one) => one.new_buyers)}
                                />
                                <StatTile
                                    icon={<Repeat size={16} />}
                                    label="Repeat buyers"
                                    value={formatNumber(totals.repeat_buyers)}
                                    sub="Two or more orders ever, up to the range's end"
                                    {...vs((one) => one.repeat_buyers)}
                                />
                                <StatTile
                                    icon={<Gift size={16} />}
                                    label="Gift orders"
                                    value={formatNumber(totals.gift_orders)}
                                    sub="Paid for by another player"
                                    {...vs((one) => one.gift_orders)}
                                />
                                <StatTile
                                    icon={<Undo2 size={16} />}
                                    label="Refunds"
                                    value={formatMinor(totals.refund_minor)}
                                    sub={`${formatNumber(totals.refunds)} orders, on the day refunded`}
                                    {...vs((one) => one.refund_minor, true)}
                                />
                                <StatTile
                                    icon={<ShieldAlert size={16} />}
                                    label="Chargebacks"
                                    value={formatMinor(totals.chargeback_minor)}
                                    sub={`${formatNumber(totals.chargebacks)} orders, on the day disputed`}
                                    {...vs((one) => one.chargeback_minor, true)}
                                />
                                <StatTile
                                    icon={<Tag size={16} />}
                                    label="Discounted orders"
                                    value={formatNumber(totals.discounted_orders)}
                                    sub={`${totals.orders > 0 ? `${formatRate(totals.discounted_orders / totals.orders)} of orders; ` : ""}${formatNumber(totals.coupon_orders)} with a coupon, ${formatNumber(totals.sale_orders)} on sale`}
                                    {...vs((one) => one.discounted_orders)}
                                />
                                <StatTile
                                    icon={<Percent size={16} />}
                                    label="Discounts"
                                    value={formatMinor(totals.discount_minor)}
                                    sub="Taken off the range's orders"
                                    {...vs((one) => one.discount_minor)}
                                />
                                <StatTile
                                    icon={<Receipt size={16} />}
                                    label="Tax"
                                    value={formatMinor(totals.tax_minor)}
                                    sub={`${formatMinor(totals.net_of_tax_minor)} gross net of tax`}
                                    {...vs((one) => one.tax_minor)}
                                />
                            </TileGrid>

                            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                                <ChartCard
                                    title="Revenue per day"
                                    subtitle="Gross and net, with refunds and chargebacks on the day they happened"
                                    table={seriesTable("Day", labels, money, amount)}
                                    className="xl:col-span-2"
                                >
                                    <LineChart
                                        labels={labels} x={keys}
                                        series={money}
                                        formatValue={amount}
                                       
                                    />
                                </ChartCard>
                                <ChartCard
                                    title="Orders per day"
                                    table={seriesTable("Day", labels, counts)}
                                >
                                    <ColumnChart
                                        labels={labels} x={keys}
                                        series={counts}
                                        stacked
                                       
                                    />
                                </ChartCard>
                                <ChartCard
                                    title="Buyers per day"
                                    subtitle="Distinct buyers each day"
                                    table={seriesTable("Day", labels, buyers)}
                                >
                                    <LineChart
                                        labels={labels} x={keys}
                                        series={buyers}
                                        area
                                       
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Discounted orders per day"
                                    subtitle="An order with both a coupon and a sale counts in each, but once in any discount"
                                    table={seriesTable("Day", labels, discounted)}
                                    className="xl:col-span-2"
                                >
                                    <LineChart
                                        labels={labels} x={keys}
                                        series={discounted}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Gross by billing country"
                                    subtitle="From the billing address; unknown where the store had none"
                                    table={{
                                        columns: [
                                            "Country",
                                            "Orders",
                                            "Buyers",
                                            "Gross",
                                            "Tax",
                                        ],
                                        rows: data.countries.map((row) => [
                                            countryName(row.country),
                                            formatNumber(row.orders),
                                            formatNumber(row.buyers),
                                            formatMinor(row.gross_minor),
                                            formatMinor(row.tax_minor),
                                        ]),
                                    }}
                                >
                                    <PieChart
                                        items={data.countries.map((row) => ({
                                            key: row.country ?? "",
                                            label: countryName(row.country),
                                            value: row.gross_minor,
                                        }))}
                                        formatValue={formatMinor}
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Top products by gross"
                                    subtitle="A bundle, a variant group or a standalone cosmetic"
                                    table={{
                                        columns: [
                                            "Product",
                                            "Kind",
                                            "Orders",
                                            "Units",
                                            "Gross",
                                            "Refunded",
                                        ],
                                        rows: data.products.map((product) => [
                                            productName(product),
                                            productKind(product),
                                            formatNumber(product.orders),
                                            formatNumber(product.units),
                                            formatMinor(product.gross_minor),
                                            formatMinor(product.refunded_minor),
                                        ]),
                                    }}
                                >
                                    <HBarList
                                        items={data.products.map((product) => ({
                                            key: `${productKind(product)}-${product.bundle_id ?? product.cosmetic_group_id ?? product.cosmetic_id ?? product.product_id}`,
                                            label: productName(product),
                                            value: product.gross_minor,
                                            sub: `${formatNumber(product.units)} units`,
                                        }))}
                                        formatValue={formatMinor}
                                        empty="No products sold in this range."
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Coupons"
                                    subtitle="Orders each coupon was applied to"
                                    table={{
                                        columns: [
                                            "Coupon",
                                            "Code",
                                            "Uses",
                                            "Discount",
                                        ],
                                        rows: data.coupons.map((coupon) => [
                                            coupon.name ?? coupon.coupon_id,
                                            coupon.code ?? "—",
                                            formatNumber(coupon.uses),
                                            formatMinor(coupon.discount_minor),
                                        ]),
                                    }}
                                >
                                    <HBarList
                                        items={data.coupons.map((coupon) => ({
                                            key: coupon.coupon_id,
                                            label:
                                                coupon.name ??
                                                coupon.code ??
                                                coupon.coupon_id,
                                            value: coupon.uses,
                                            sub: `${formatMinor(coupon.discount_minor)} off`,
                                        }))}
                                        color={SERIES_COLORS[1]}
                                        empty="No coupons used in this range."
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Sales"
                                    subtitle="Gross of the order lines each sale priced"
                                    table={{
                                        columns: [
                                            "Sale",
                                            "Orders",
                                            "Units",
                                            "Gross",
                                            "Discount",
                                        ],
                                        rows: data.sales.map((sale) => [
                                            sale.name ?? sale.sale_id,
                                            formatNumber(sale.orders),
                                            formatNumber(sale.units),
                                            formatMinor(sale.gross_minor),
                                            formatMinor(sale.discount_minor),
                                        ]),
                                    }}
                                >
                                    <HBarList
                                        items={data.sales.map((sale) => ({
                                            key: sale.sale_id,
                                            label: sale.name ?? sale.sale_id,
                                            value: sale.gross_minor,
                                            sub: `${formatNumber(sale.orders)} orders`,
                                        }))}
                                        formatValue={formatMinor}
                                        color={SERIES_COLORS[2]}
                                        empty="No sales priced an order in this range."
                                    />
                                </ChartCard>

                                <ChartCard
                                    title="Creator codes"
                                    subtitle="Gross of the orders placed with each code"
                                    table={{
                                        columns: ["Code", "Orders", "Gross"],
                                        rows: data.creator_codes.map((code) => [
                                            code.code,
                                            formatNumber(code.orders),
                                            formatMinor(code.gross_minor),
                                        ]),
                                    }}
                                >
                                    <HBarList
                                        items={data.creator_codes.map((code) => ({
                                            key: code.code,
                                            label: code.code,
                                            value: code.gross_minor,
                                            sub: `${formatNumber(code.orders)} orders`,
                                        }))}
                                        formatValue={formatMinor}
                                        color={SERIES_COLORS[4]}
                                        empty="No creator codes used in this range."
                                    />
                                </ChartCard>
                            </div>
                        </div>
                    );
                }}
            </SectionBody>
        </Section>
    );
}
