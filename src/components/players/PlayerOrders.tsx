import { Collapsible } from "radix-ui";
import { ChevronRight } from "lucide-react";
import { formatMinor } from "@/lib/store-api";
import {
    appliedCoupons,
    formatTime,
    orderState,
    usePlayerOrders,
    type PlayerOrder,
    type Redemption,
} from "@/lib/players-api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge, Block, ErrorBanner, Fact, Muted, PlayerLink, ProviderTransactionId, Table } from "@/components/store/shared";

export function PlayerOrdersTab({ uuid }: { uuid: string }) {
    const orders = usePlayerOrders(uuid);

    if (orders.isPending) return <Skeleton className="h-64" />;
    if (!orders.data) return <ErrorBanner error={orders.error} />;
    const items = orders.data.pages.flatMap((page) => page.orders.items);
    const redemptions = orders.data.pages[0].discount_redemptions;

    return (
        <div className="flex flex-col gap-6">
            <Block title="Orders">
                {items.length === 0 ? (
                    <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No purchases.</p>
                ) : (
                    <ul className="flex flex-col gap-2">
                        {items.map((order) => (
                            <li key={order.id}>
                                <OrderRow order={order} redemptions={redemptions} uuid={uuid} />
                            </li>
                        ))}
                    </ul>
                )}
                <ErrorBanner error={orders.error} />
                {orders.hasNextPage && (
                    <Button variant="outline" className="w-fit" onClick={() => void orders.fetchNextPage()} disabled={orders.isFetchingNextPage}>
                        {orders.isFetchingNextPage ? "Loading…" : "Load more"}
                    </Button>
                )}
            </Block>

            <Block title="Coupons and sales redeemed">
                <Table headers={["Discount", "Code", "Order", "Redeemed"]} empty={redemptions.length === 0} emptyText="Nothing redeemed.">
                    {redemptions.map((row) => (
                        <tr key={row.id}>
                            <td>
                                {row.discount_name ?? `Discount #${row.discount_id}`}
                                <div className="text-xs text-muted-foreground">#{row.discount_id}</div>
                            </td>
                            <td>{row.code ? <span className="font-mono text-xs">{row.code}</span> : <Muted>Sale</Muted>}</td>
                            <td>{row.transaction_id == null ? <Muted>None</Muted> : `#${row.transaction_id}`}</td>
                            <td>{formatTime(row.redeemed_at)}</td>
                        </tr>
                    ))}
                </Table>
            </Block>
        </div>
    );
}

function OrderRow({ order, redemptions, uuid }: { order: PlayerOrder; redemptions: Redemption[]; uuid: string }) {
    const state = orderState(order);
    const currency = order.currency ?? order.lines[0]?.currency;
    const gift = order.buyer && order.buyer.uuid !== order.recipient?.uuid;
    const coupons = appliedCoupons(order.applied_coupons);
    const redeemed = redemptions.filter((row) => row.transaction_id === order.id);

    return (
        <Collapsible.Root className="group/order rounded-lg border bg-card">
            <Collapsible.Trigger className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-ring">
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/order:rotate-90" />
                <span className="font-mono text-xs text-muted-foreground">#{order.id}</span>
                <span className="min-w-0 flex-1 truncate">
                    {order.lines.map((line) => line.product_name ?? line.product_id).join(", ") || <Muted>No lines</Muted>}
                </span>
                {gift && <Badge tone="blue">{order.buyer?.uuid === uuid ? "Gift sent" : "Gift received"}</Badge>}
                <Badge tone={state.tone}>{state.label}</Badge>
                <span className="text-xs text-muted-foreground capitalize">{order.provider.replace(/_/g, " ")}</span>
                <span className="tabular-nums">{formatMinor(order.amount_minor, currency)}</span>
                <span className="text-xs text-muted-foreground">{formatTime(order.ordered_at ?? order.created_at)}</span>
            </Collapsible.Trigger>
            <Collapsible.Content className="flex flex-col gap-4 border-t px-4 py-4">
                <Table headers={["Product", "Recipient", "Qty", "Price", "Discount", "Tax", "Total", "Status"]} empty={order.lines.length === 0} emptyText="No lines.">
                    {order.lines.map((line) => {
                        const lineState = orderState({ status: line.status, refunded_minor: 0, charged_back_at: null });
                        return (
                            <tr key={line.id}>
                                <td>
                                    {line.product_name ?? line.product_id}
                                    <div className="font-mono text-xs text-muted-foreground">
                                        {line.product_id}
                                        {line.sale_id && ` · sale ${line.sale_id}`}
                                    </div>
                                </td>
                                <td>
                                    <PlayerLink player={line.recipient ?? order.recipient} />
                                </td>
                                <td className="tabular-nums">{line.quantity}</td>
                                <td className="tabular-nums">{formatMinor(line.price_minor, line.currency)}</td>
                                <td className="tabular-nums">{line.discount_minor ? formatMinor(-line.discount_minor, line.currency) : <Muted>—</Muted>}</td>
                                <td className="tabular-nums">{formatMinor(line.tax_minor, line.currency)}</td>
                                <td className="tabular-nums">{formatMinor(line.total_minor, line.currency)}</td>
                                <td>
                                    <Badge tone={lineState.tone}>{lineState.label}</Badge>
                                </td>
                            </tr>
                        );
                    })}
                </Table>
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Fact label="Totals">
                        <Amount label="Subtotal" minor={order.subtotal_minor} currency={currency} />
                        <Amount label="Discount" minor={order.discount_minor ? -order.discount_minor : null} currency={currency} />
                        <Amount
                            label={order.tax_inclusive == null ? "Tax" : order.tax_inclusive ? "Tax (included)" : "Tax (added)"}
                            minor={order.tax_minor}
                            currency={currency}
                        />
                        <Amount label="Charged" minor={order.amount_minor} currency={currency} />
                        {order.refunded_minor > 0 && <Amount label="Refunded" minor={-order.refunded_minor} currency={currency} />}
                    </Fact>
                    <Fact label="Billing">
                        {order.billing_name || order.billing_email || order.billing_country ? (
                            <>
                                <span className="block">{order.billing_name ?? <Muted>No name</Muted>}</span>
                                <span className="block select-all">{order.billing_email ?? <Muted>No email</Muted>}</span>
                                <span className="block">{order.billing_country ?? <Muted>No country</Muted>}</span>
                            </>
                        ) : (
                            <Muted>None recorded</Muted>
                        )}
                    </Fact>
                    <Fact label="Coupons">
                        {coupons.length === 0 && redeemed.length === 0 && !order.referral_code ? (
                            <Muted>None</Muted>
                        ) : (
                            <>
                                {redeemed.map((row) => (
                                    <span key={row.id} className="block">
                                        {row.discount_name ?? `Discount #${row.discount_id}`}
                                        {row.code && <span className="ml-1 font-mono text-xs">{row.code}</span>}
                                    </span>
                                ))}
                                {coupons.map((coupon) => (
                                    <span key={coupon.coupon_id} className="block text-xs text-muted-foreground">
                                        PayNow coupon <span className="font-mono">{coupon.coupon_id}</span> · {formatMinor(-coupon.usage_amount, currency)}
                                    </span>
                                ))}
                                {order.referral_code && (
                                    <span className="block">
                                        Creator code <span className="font-mono text-xs">{order.referral_code}</span>
                                    </span>
                                )}
                            </>
                        )}
                    </Fact>
                    <Fact label="Timeline">
                        <Stamp label="Ordered" at={order.ordered_at ?? order.created_at} />
                        {order.completed_at && <Stamp label="Completed" at={order.completed_at} />}
                        {order.refunded_at && <Stamp label="Refunded" at={order.refunded_at} />}
                        {order.charged_back_at && <Stamp label="Charged back" at={order.charged_back_at} />}
                    </Fact>
                </dl>
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                    <span>
                        Paid by <PlayerLink player={order.buyer ?? order.recipient} />
                    </span>
                    <span>
                        For <PlayerLink player={order.recipient} />
                    </span>
                    {order.provider_transaction_id && (
                        <span>
                            Provider id{" "}
                            <span className="font-mono select-all">
                                <ProviderTransactionId provider={order.provider} id={order.provider_transaction_id} />
                            </span>
                        </span>
                    )}
                </div>
            </Collapsible.Content>
        </Collapsible.Root>
    );
}

function Amount({ label, minor, currency }: { label: string; minor: number | null; currency: string | null | undefined }) {
    if (minor == null) return null;
    return (
        <span className="flex justify-between gap-4">
            <span className="text-muted-foreground">{label}</span>
            <span className="tabular-nums">{formatMinor(minor, currency)}</span>
        </span>
    );
}

function Stamp({ label, at }: { label: string; at: string }) {
    return (
        <span className="block">
            <span className="text-muted-foreground">{label}</span> {formatTime(at)}
        </span>
    );
}
