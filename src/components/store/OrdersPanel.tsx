import { useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { PROVIDERS, cosmeticUnits, formatMinor, providerLabel, useAdminQuery, useCatalog } from "@/lib/store-api";
import { orderState } from "@/lib/players-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge, ErrorBanner, Field, Pager, ProviderTransactionId, Table, fromLocalInput } from "./shared";
import { EmptyList, FilterSelect, ListSkeleton, SearchBox, Toolbar, formatDate, useStoreSearch } from "./kit";

interface Player {
    uuid: string;
    username: string | null;
}

interface OrderLine {
    product_id: string;
    bundle_id: number | null;
    cosmetic_group_id: number | null;
    cosmetic_id: number | null;
    recipient: Player | null;
    quantity: number;
    price_minor: number;
    discount_minor: number;
    tax_minor: number;
    total_minor: number;
    currency: string;
    status: string;
    returned_minor: number;
}

interface Order {
    id: number;
    provider: string;
    provider_transaction_id: string | null;
    status: string;
    player: Player | null;
    buyer: Player | null;
    amount_minor: number | null;
    discount_minor: number | null;
    currency: string | null;
    refunded_minor: number;
    refunded_at: string | null;
    charged_back_at: string | null;
    created_at: string;
    /** Null on orders from before they were stored. */
    subtotal_minor: number | null;
    tax_minor: number | null;
    tax_inclusive: boolean | null;
    lines: OrderLine[];
    /** `code` is null for a sale. */
    discounts: { id: number; name: string; code: string | null }[];
}

interface OrdersResponse {
    orders: Order[];
    total_items: number;
    total_pages: number;
}

const PAGE_SIZE = 50;

/** Mirrors the backend's `TransactionProvider`. */
const STATUSES = [
    { value: "completed", label: "Completed" },
    { value: "pending", label: "Pending" },
    { value: "failed", label: "Failed" },
    { value: "refunded", label: "Refunded" },
    { value: "partially_refunded", label: "Partly refunded" },
    { value: "chargeback", label: "Charged back" },
] as const;

const SORTS = [
    { value: "newest", label: "Newest first" },
    { value: "oldest", label: "Oldest first" },
    { value: "amount_desc", label: "Highest amount" },
    { value: "amount_asc", label: "Lowest amount" },
] as const;

function PlayerName({ player }: { player: Player | null }) {
    if (!player) return <span className="text-muted-foreground">—</span>;
    return <span title={player.uuid}>{player.username ?? <span className="font-mono text-xs">{player.uuid}</span>}</span>;
}

function StatusBadge({ order }: { order: Order }) {
    const state = orderState(order);
    return <Badge tone={state.tone}>{state.label}</Badge>;
}

/** URL keys for the filters; amounts are major units, dates `datetime-local` values. */
type Filters = Partial<Record<"player" | "provider" | "status" | "sort" | "min" | "max" | "from" | "to", string>>;

function ordersQuery(filters: Filters, page: number): string {
    const params = new URLSearchParams({ page: String(page), nb: String(PAGE_SIZE) });
    const minor = (major: string) => String(Math.round(Number(major) * 100));
    if (filters.player?.trim()) params.set("player", filters.player.trim());
    if (filters.provider) params.set("provider", filters.provider);
    if (filters.status) params.set("status", filters.status);
    if (filters.min) params.set("min_amount", minor(filters.min));
    if (filters.max) params.set("max_amount", minor(filters.max));
    const from = fromLocalInput(filters.from ?? "");
    const to = fromLocalInput(filters.to ?? "");
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (filters.sort && filters.sort !== "newest") params.set("sort", filters.sort);
    return params.toString();
}

export function OrdersPanel() {
    const [search, set] = useStoreSearch();
    const filters: Filters = search;
    const [page, setPage] = useState(1);
    // Typed here, applied on Enter so typing doesn't refetch per key.
    const [player, setPlayer] = useState(filters.player ?? "");
    const [open, setOpen] = useState<Order | null>(null);

    const apply = (patch: Filters) => {
        setPage(1);
        set(patch);
    };
    const orders = useAdminQuery<OrdersResponse>(`/v1/admin/orders?${ordersQuery(filters, page)}`);
    const filtered = Boolean(
        filters.player || filters.provider || filters.status || filters.min || filters.max || filters.from || filters.to,
    );

    const catalog = useCatalog();
    const names = useMemo(() => {
        const map = new Map<string, string>();
        for (const unit of cosmeticUnits(catalog.data)) {
            if (unit.group_id !== null) map.set(`g${unit.group_id}`, unit.name);
            for (const variant of unit.variants) {
                map.set(`c${variant.id}`, variant.variant_name ?? unit.name);
            }
        }
        for (const bundle of catalog.data?.bundles ?? []) {
            map.set(`b${bundle.id}`, `${bundle.name} (bundle)`);
        }
        return map;
    }, [catalog.data]);
    const lineName = (line: OrderLine) =>
        (line.bundle_id != null && names.get(`b${line.bundle_id}`)) ||
        (line.cosmetic_group_id != null && names.get(`g${line.cosmetic_group_id}`)) ||
        (line.cosmetic_id != null && names.get(`c${line.cosmetic_id}`)) ||
        line.product_id;

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <form
                    className="contents"
                    onSubmit={(event) => {
                        event.preventDefault();
                        apply({ player: player.trim() || undefined });
                    }}
                >
                    <SearchBox
                        value={player}
                        onChange={(next) => {
                            setPlayer(next);
                            // Clearing the box clears the filter straight away.
                            if (!next && filters.player) apply({ player: undefined });
                        }}
                        placeholder="Player UUID or name, then Enter"
                    />
                </form>
                <FilterSelect label="Status" value={filters.status} onChange={(next) => apply({ status: next })} options={STATUSES} all="Any status" />
                <FilterSelect label="Provider" value={filters.provider} onChange={(next) => apply({ provider: next })} options={PROVIDERS} all="Any provider" />
                <MoreFilters filters={filters} onApply={apply} />
                <FilterSelect
                    label="Sort"
                    value={filters.sort ?? "newest"}
                    onChange={(next) => apply({ sort: next === "newest" ? undefined : next })}
                    options={SORTS}
                />
            </Toolbar>
            <p className="text-sm text-muted-foreground">
                PayNow purchases, free baskets, admin grants and older Stripe orders. The player received it; a buyer only shows
                for gifts. Amounts are what was charged, after sales and coupons.
            </p>

            <ErrorBanner error={orders.error} />
            {orders.isPending ? (
                <ListSkeleton rows={8} />
            ) : !orders.data?.orders.length ? (
                <EmptyList
                    filtered={filtered}
                    noun="orders"
                    onReset={() => {
                        setPlayer("");
                        apply({ player: undefined, provider: undefined, status: undefined, min: undefined, max: undefined, from: undefined, to: undefined });
                    }}
                />
            ) : (
                <Table headers={["Order", "Player", "Items", "Charged", "Status", "Via"]} empty={false}>
                    {orders.data.orders.map((order) => (
                        <tr key={order.id}>
                            <td>
                                <button
                                    type="button"
                                    onClick={() => setOpen(order)}
                                    className="rounded text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                >
                                    #{order.id}
                                </button>
                                <div className="text-xs text-muted-foreground">{formatDate(order.created_at)}</div>
                            </td>
                            <td>
                                <PlayerName player={order.player} />
                                {order.buyer && (
                                    <div className="text-xs text-muted-foreground">
                                        Gift from <PlayerName player={order.buyer} />
                                    </div>
                                )}
                            </td>
                            <td className="max-w-xs truncate text-muted-foreground">{order.lines.map(lineName).join(", ") || "—"}</td>
                            <td className="tabular-nums">
                                {formatMinor(order.amount_minor, order.currency)}
                                {!!order.discount_minor && (
                                    <div className="text-xs text-muted-foreground">
                                        −{formatMinor(order.discount_minor, order.currency)} discount
                                    </div>
                                )}
                                {order.refunded_minor > 0 && (
                                    <div className="text-xs text-destructive">
                                        −{formatMinor(order.refunded_minor, order.currency)} refunded
                                    </div>
                                )}
                            </td>
                            <td>
                                <StatusBadge order={order} />
                            </td>
                            <td className="text-muted-foreground">{providerLabel(order.provider)}</td>
                        </tr>
                    ))}
                </Table>
            )}

            <Pager
                page={page}
                totalPages={orders.data?.total_pages ?? 1}
                totalItems={orders.data?.total_items}
                onChange={setPage}
            />

            <Sheet open={!!open} onOpenChange={(next) => !next && setOpen(null)}>
                <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
                    {open && <OrderDetails order={open} lineName={lineName} />}
                </SheetContent>
            </Sheet>
        </div>
    );
}

/** Amount and date ranges: rarely used, so behind a button. */
function MoreFilters({ filters, onApply }: { filters: Filters; onApply: (patch: Filters) => void }) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<Filters>({});
    const count = [filters.min, filters.max, filters.from, filters.to].filter(Boolean).length;
    const field = (key: "min" | "max" | "from" | "to") => ({
        value: draft[key] ?? "",
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [key]: event.target.value }),
    });

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                if (next) setDraft({ min: filters.min, max: filters.max, from: filters.from, to: filters.to });
                setOpen(next);
            }}
        >
            <PopoverTrigger asChild>
                <Button variant="outline">
                    <SlidersHorizontal />
                    More filters
                    {count > 0 && <Badge tone="blue">{count}</Badge>}
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80">
                <form
                    className="flex flex-col gap-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        onApply({
                            min: draft.min || undefined,
                            max: draft.max || undefined,
                            from: draft.from || undefined,
                            to: draft.to || undefined,
                        });
                        setOpen(false);
                    }}
                >
                    <div className="flex gap-3">
                        <Field label="Charged at least" className="min-w-0">
                            <Input type="number" min={0} step="0.01" {...field("min")} />
                        </Field>
                        <Field label="At most" className="min-w-0">
                            <Input type="number" min={0} step="0.01" {...field("max")} />
                        </Field>
                    </div>
                    <p className="-mt-1 text-xs text-muted-foreground">Major units, any currency. Orders without an amount drop out.</p>
                    <Field label="From">
                        <Input type="datetime-local" {...field("from")} />
                    </Field>
                    <Field label="Until">
                        <Input type="datetime-local" {...field("to")} />
                    </Field>
                    <div className="flex justify-end gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => {
                                onApply({ min: undefined, max: undefined, from: undefined, to: undefined });
                                setOpen(false);
                            }}
                        >
                            Clear
                        </Button>
                        <Button type="submit">Apply</Button>
                    </div>
                </form>
            </PopoverContent>
        </Popover>
    );
}

function OrderDetails({ order, lineName }: { order: Order; lineName: (line: OrderLine) => string }) {
    return (
        <>
            <SheetHeader className="border-b pr-12">
                <SheetTitle className="flex items-center gap-2">
                    Order #{order.id}
                    <StatusBadge order={order} />
                </SheetTitle>
                <SheetDescription>
                    {formatDate(order.created_at)} · {providerLabel(order.provider)}
                </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4 pb-4">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                    <dt className="text-muted-foreground">Player</dt>
                    <dd>
                        <PlayerName player={order.player} />
                        {order.player && <div className="font-mono text-xs text-muted-foreground">{order.player.uuid}</div>}
                    </dd>
                    {order.buyer && (
                        <>
                            <dt className="text-muted-foreground">Gift from</dt>
                            <dd>
                                <PlayerName player={order.buyer} />
                            </dd>
                        </>
                    )}
                    {order.subtotal_minor != null && (
                        <>
                            <dt className="text-muted-foreground">Subtotal</dt>
                            <dd className="tabular-nums">{formatMinor(order.subtotal_minor, order.currency)}</dd>
                        </>
                    )}
                    {!!order.discount_minor && (
                        <>
                            <dt className="text-muted-foreground">Discount</dt>
                            <dd className="tabular-nums">−{formatMinor(order.discount_minor, order.currency)}</dd>
                        </>
                    )}
                    {order.discounts.length > 0 && (
                        <>
                            <dt className="text-muted-foreground">Discounts</dt>
                            <dd>
                                {order.discounts.map((discount) => (
                                    <div key={discount.id}>
                                        {discount.name}
                                        <span className="ml-1 text-xs text-muted-foreground">
                                            {discount.code ? <span className="font-mono">{discount.code}</span> : "sale"}
                                        </span>
                                    </div>
                                ))}
                            </dd>
                        </>
                    )}
                    {order.tax_minor != null && (
                        <>
                            <dt className="text-muted-foreground">
                                {order.tax_inclusive == null ? "Tax" : order.tax_inclusive ? "Tax (included)" : "Tax (added)"}
                            </dt>
                            <dd className="tabular-nums">{formatMinor(order.tax_minor, order.currency)}</dd>
                        </>
                    )}
                    <dt className="text-muted-foreground">Charged</dt>
                    <dd className="tabular-nums">{formatMinor(order.amount_minor, order.currency)}</dd>
                    {order.refunded_minor > 0 && (
                        <>
                            <dt className="text-muted-foreground">Refunded</dt>
                            <dd className="tabular-nums">
                                −{formatMinor(order.refunded_minor, order.currency)}
                                {order.refunded_at && ` on ${formatDate(order.refunded_at)}`}
                            </dd>
                        </>
                    )}
                    {order.charged_back_at && (
                        <>
                            <dt className="text-muted-foreground">Charged back</dt>
                            <dd className="text-destructive">{formatDate(order.charged_back_at)}</dd>
                        </>
                    )}
                    {order.provider_transaction_id && (
                        <>
                            <dt className="text-muted-foreground">Transaction</dt>
                            <dd className="font-mono text-xs break-all">
                                <ProviderTransactionId provider={order.provider} id={order.provider_transaction_id} />
                            </dd>
                        </>
                    )}
                </dl>
                <h3 className="text-sm font-semibold">Items</h3>
                {order.lines.length ? (
                    <Table headers={["Item", "For", "Qty", "Tax", "Total", "Status"]} empty={false}>
                        {order.lines.map((line, index) => (
                            <tr key={index}>
                                <td>
                                    {lineName(line)}
                                    <div className="text-xs text-muted-foreground tabular-nums">
                                        {formatMinor(line.price_minor, line.currency)}
                                        {line.discount_minor > 0 && ` − ${formatMinor(line.discount_minor, line.currency)}`}
                                    </div>
                                </td>
                                <td>
                                    <PlayerName player={line.recipient ?? order.player} />
                                </td>
                                <td className="tabular-nums">{line.quantity}</td>
                                <td className="tabular-nums">{formatMinor(line.tax_minor, line.currency)}</td>
                                <td className="tabular-nums">{formatMinor(line.total_minor, line.currency)}</td>
                                <td>
                                    {line.status}
                                    {line.returned_minor > 0 && (
                                        <div className="text-xs text-muted-foreground">
                                            −{formatMinor(line.returned_minor, line.currency)}
                                        </div>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </Table>
                ) : (
                    <p className="text-sm text-muted-foreground">No line items recorded: an older or granted order.</p>
                )}
            </div>
        </>
    );
}
