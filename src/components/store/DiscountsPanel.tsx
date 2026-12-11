import { useEffect, useMemo, useState } from "react";
import { History, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import {
    cosmeticUnits,
    discountsPath,
    formatMinor,
    useAdminMutation,
    usePagedQuery,
    useCatalog,
    useCollections,
    useTags,
} from "@/lib/store-api";
import { CosmeticPicker, useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AuditHistory, useCanSeeHistory } from "@/components/audit/History";
import {
    Badge,
    CheckList,
    CodeInput,
    ErrorBanner,
    Field,
    Pager,
    PayloadPreview,
    Table,
    Toggle,
    fromLocalInput,
    optionalNumber,
    toLocalInput,
    type CheckItem,
} from "./shared";
import {
    ConfirmDelete,
    EmptyList,
    FilterSelect,
    FormDialog,
    ListSkeleton,
    More,
    SearchBox,
    Toolbar,
    errorMessage,
    formatDate,
    useStoreSearch,
} from "./kit";
import { plural } from "@/components/impact";

export interface Targets {
    collections: number[];
    tags: number[];
    cosmetics: number[];
    cosmetic_groups: number[];
    bundles: number[];
}

interface Discount {
    id: number;
    name: string;
    description: string | null;
    code: string | null;
    percent_off: number | null;
    amount_off_minor: number | null;
    currency: string | null;
    starts_at: string | null;
    ends_at: string | null;
    enabled: boolean;
    applies_to_all: boolean;
    apply_individually: boolean;
    targets: Targets;
    min_subtotal_minor: number | null;
    max_redemptions: number | null;
    max_per_player: number | null;
    redemptions: number;
    paynow_id: string | null;
    created_at: string;
}

type Kind = "sale" | "coupon";

/** The write body is the view minus what the backend owns. */
function toBody(discount: Discount) {
    const {
        id: _id,
        redemptions: _redemptions,
        paynow_id: _paynow,
        created_at: _created,
        ...body
    } = discount;
    return body;
}

function describe(discount: Discount) {
    return discount.percent_off != null
        ? `${discount.percent_off}% off`
        : `${formatMinor(discount.amount_off_minor, discount.currency)} off${
              discount.code && discount.apply_individually ? " each" : ""
          }`;
}

/** Targets are stored per kind; the picker shows products as one list. */
export function useTargetItems() {
    const catalog = useCatalog();
    const tags = useTags();
    const collections = useCollections();
    const units = useMemo(() => cosmeticUnits(catalog.data), [catalog.data]);

    const products: CheckItem<string>[] = [
        ...(catalog.data?.bundles ?? []).map((bundle) => ({
            id: `b${bundle.id}`,
            label: bundle.name,
            hint: "bundle",
        })),
        ...units.map((unit) => ({
            id: unit.key,
            label: unit.name,
            hint: unit.store_product_id ? unit.type : `${unit.type} · not sold`,
        })),
    ];

    return {
        products,
        tags: (tags.data?.tags ?? []).map((tag) => ({
            id: tag.id,
            label: tag.display_name ?? tag.name,
            hint: tag.tag_type,
        })),
        collections: (collections.data?.collections ?? []).map((c) => ({
            id: c.id,
            label: c.name,
        })),
        error: catalog.error ?? tags.error ?? collections.error,
        nameOf: (targets: Targets) => {
            const productNames = new Map(products.map((i) => [i.id, i.label]));
            const tagNames = new Map(
                (tags.data?.tags ?? []).map((t) => [t.id, t.name]),
            );
            const collectionNames = new Map(
                (collections.data?.collections ?? []).map((c) => [c.id, c.name]),
            );
            return [
                ...targets.bundles.map((id) => productNames.get(`b${id}`) ?? `bundle ${id}`),
                ...targets.cosmetic_groups.map(
                    (id) => productNames.get(`g${id}`) ?? `group ${id}`,
                ),
                ...targets.cosmetics.map(
                    (id) => productNames.get(`c${id}`) ?? `cosmetic ${id}`,
                ),
                ...targets.tags.map((id) => `#${tagNames.get(id) ?? id}`),
                ...targets.collections.map(
                    (id) => `${collectionNames.get(id) ?? id} (collection)`,
                ),
            ].join(", ");
        },
    };
}

/** Mirrors the backend's `DiscountStatus`. */
type Phase = "active" | "scheduled" | "expired" | "exhausted" | "disabled";

const PHASES: { value: Phase; label: string }[] = [
    { value: "active", label: "Running" },
    { value: "scheduled", label: "Scheduled" },
    { value: "expired", label: "Expired" },
    { value: "exhausted", label: "Used up" },
    { value: "disabled", label: "Disabled" },
];

function phaseOf(discount: Discount, now = Date.now()): Phase {
    if (!discount.enabled) return "disabled";
    if (discount.starts_at && new Date(discount.starts_at).getTime() > now) return "scheduled";
    if (discount.ends_at && new Date(discount.ends_at).getTime() <= now) return "expired";
    if (discount.max_redemptions != null && discount.redemptions >= discount.max_redemptions) return "exhausted";
    return "active";
}

const PHASE_TONE = { active: "green", scheduled: "blue", expired: "gray", exhausted: "gray", disabled: "amber" } as const;

const SOURCES = [
    { value: "manual", label: "Made here" },
    { value: "event", label: "Event and gift code rewards" },
    { value: "referral", label: "Creator codes" },
] as const;

const SORTS = [
    { value: "newest", label: "Newest first" },
    { value: "oldest", label: "Oldest first" },
    { value: "most_redeemed", label: "Most used" },
    { value: "ending_soonest", label: "Ending soonest" },
] as const;

const FILTER_KEYS = ["q", "status", "source", "target", "tag", "collection"] as const;

function useDebounced<T>(value: T, ms: number): T {
    const [settled, setSettled] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setSettled(value), ms);
        return () => clearTimeout(timer);
    }, [value, ms]);
    return settled;
}

export function DiscountsPanel({ kind }: { kind: Kind }) {
    const [search, set] = useStoreSearch();
    const q = useDebounced(search.q ?? "", 300);
    const phase = PHASES.find((p) => p.value === search.status)?.value;
    const source = kind === "coupon" ? SOURCES.find((s) => s.value === search.source)?.value : undefined;
    const sort = SORTS.find((s) => s.value === search.sort)?.value ?? "newest";
    const list = usePagedQuery<Discount>(
        discountsPath(kind, { ...search, q, status: phase, source, sort }),
        50,
    );
    const items = useTargetItems();
    const productItems = useCosmeticItems("key", { bundles: true });
    // A discount to edit, or `null` for a new one.
    const [editing, setEditing] = useState<Discount | null | undefined>();
    const [history, setHistory] = useState<Discount | null>(null);
    const canHistory = useCanSeeHistory();
    const noun = kind === "sale" ? "sales" : "coupons";

    const toggle = useAdminMutation<Discount>((discount) => ({
        method: "POST",
        path: `/v1/admin/discounts/${discount.id}`,
        body: { ...toBody(discount), enabled: !discount.enabled },
    }));
    const remove = useAdminMutation<number>((id) => ({
        method: "DELETE",
        path: `/v1/admin/discounts/${id}`,
    }));

    const shown = list.data?.items ?? [];
    const filtered = FILTER_KEYS.some((key) => search[key]);

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <SearchBox
                    value={search.q ?? ""}
                    onChange={(next) => set({ q: next || undefined })}
                    placeholder={kind === "sale" ? "Search sales" : "Search coupons or codes"}
                />
                <FilterSelect label="Status" value={phase} onChange={(next) => set({ status: next })} options={PHASES} all="Any status" />
                {kind === "coupon" && (
                    <FilterSelect label="Source" value={source} onChange={(next) => set({ source: next })} options={SOURCES} all="Any source" />
                )}
                <FilterSelect
                    label="Sort"
                    value={sort}
                    onChange={(next) => set({ sort: next === "newest" ? undefined : next })}
                    options={SORTS}
                />
                <Button className="ml-auto" onClick={() => setEditing(null)}>
                    <Plus />
                    {kind === "sale" ? "New sale" : "New coupon"}
                </Button>
            </Toolbar>
            <Toolbar>
                <span className="text-sm text-muted-foreground">Applies to</span>
                <div className="min-w-64 flex-1 sm:max-w-sm">
                    <CosmeticPicker
                        items={productItems.items}
                        value={search.target ? [search.target] : []}
                        onChange={(keys) => set({ target: keys[0] })}
                        multiple={false}
                        title="Discounts on this product"
                        description="Shows discounts that list it, plus those on the whole store. Tags and collections it is in are not followed."
                        placeholder="Any product"
                    />
                </div>
                <FilterSelect
                    label="Tag"
                    value={search.tag}
                    onChange={(next) => set({ tag: next })}
                    options={items.tags.map((tag) => ({ value: String(tag.id), label: tag.label }))}
                    all="Any tag"
                />
                <FilterSelect
                    label="Collection"
                    value={search.collection}
                    onChange={(next) => set({ collection: next })}
                    options={items.collections.map((c) => ({ value: String(c.id), label: c.label }))}
                    all="Any collection"
                />
            </Toolbar>
            <p className="text-sm text-muted-foreground">
                {kind === "sale"
                    ? "Sales run by themselves and show as a struck-through price; each item gets its best sale. Mirrored to PayNow."
                    : "Coupons apply when the buyer types the code, on top of any sale. Mirrored to PayNow. Products with coupons disabled ignore them."}
            </p>

            <ErrorBanner error={list.error ?? items.error} />

            {list.isPending ? (
                <ListSkeleton />
            ) : !shown.length ? (
                <EmptyList
                    filtered={filtered}
                    noun={noun}
                    onReset={() => set(Object.fromEntries(FILTER_KEYS.map((key) => [key, undefined])))}
                    action={
                        <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
                            <Plus />
                            {kind === "sale" ? "New sale" : "New coupon"}
                        </Button>
                    }
                />
            ) : (
                <Table
                    headers={["Name", ...(kind === "coupon" ? ["Code"] : []), "Discount", "Applies to", "Status", "Used", ""]}
                    empty={false}
                >
                    {shown.map((discount) => (
                        <DiscountRow
                            key={discount.id}
                            discount={discount}
                            kind={kind}
                            scope={discount.applies_to_all ? "Everything" : items.nameOf(discount.targets) || "—"}
                            onEdit={() => setEditing(discount)}
                            onHistory={canHistory ? () => setHistory(discount) : undefined}
                            onToggle={() =>
                                toggle.mutate(discount, {
                                    onSuccess: () =>
                                        toast.success(`${discount.name} ${discount.enabled ? "disabled" : "enabled"}`),
                                    onError: (error) => toast.error(errorMessage(error)),
                                })
                            }
                            onDelete={() =>
                                remove.mutate(discount.id, {
                                    onSuccess: () => toast.success(`Deleted ${discount.name}`),
                                    onError: (error) => toast.error(errorMessage(error)),
                                })
                            }
                            pending={toggle.isPending || remove.isPending}
                        />
                    ))}
                </Table>
            )}
            <Pager
                page={list.page}
                totalPages={list.data?.total_pages ?? 1}
                totalItems={list.data?.total_items}
                onChange={list.setPage}
            />

            {editing !== undefined && (
                <DiscountForm kind={kind} items={items} initial={editing ?? undefined} onClose={() => setEditing(undefined)} />
            )}
            <Sheet open={!!history} onOpenChange={(next) => !next && setHistory(null)}>
                <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-5xl">
                    {history && (
                        <>
                            <SheetHeader className="border-b pr-12">
                                <SheetTitle className={kind === "coupon" && history.code ? "font-mono" : undefined}>
                                    {kind === "coupon" && history.code ? history.code : history.name}
                                </SheetTitle>
                                <SheetDescription>History</SheetDescription>
                            </SheetHeader>
                            <div className="p-4">
                                <AuditHistory target={String(history.id)} name={history.name} noun="discount" />
                            </div>
                        </>
                    )}
                </SheetContent>
            </Sheet>
        </div>
    );
}

function DiscountRow({
    discount,
    kind,
    scope,
    onEdit,
    onHistory,
    onToggle,
    onDelete,
    pending,
}: {
    discount: Discount;
    kind: Kind;
    scope: string;
    onEdit: () => void;
    onHistory?: () => void;
    onToggle: () => void;
    onDelete: () => void;
    pending: boolean;
}) {
    const phase = phaseOf(discount);
    return (
        <tr>
            <td>
                <button
                    type="button"
                    onClick={onEdit}
                    className="rounded text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                    {discount.name}
                </button>
                {!discount.paynow_id && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <span tabIndex={0} className="ml-2 inline-block">
                                <Badge tone="amber">Not on PayNow</Badge>
                            </span>
                        </TooltipTrigger>
                        <TooltipContent>Saved here, not yet on PayNow. provision-paynow --sync-discounts repairs it.</TooltipContent>
                    </Tooltip>
                )}
            </td>
            {kind === "coupon" && <td className="font-mono">{discount.code}</td>}
            <td>
                {describe(discount)}
                {discount.min_subtotal_minor != null && (
                    <div className="text-xs text-muted-foreground">
                        over {formatMinor(discount.min_subtotal_minor, discount.currency)}
                    </div>
                )}
            </td>
            <td className="max-w-xs truncate text-muted-foreground" title={scope}>
                {scope}
            </td>
            <td>
                <Badge tone={PHASE_TONE[phase]}>{PHASES.find((p) => p.value === phase)?.label}</Badge>
                <div className="mt-0.5 text-xs text-muted-foreground">
                    {discount.starts_at ? formatDate(discount.starts_at) : "Now"} →{" "}
                    {discount.ends_at ? formatDate(discount.ends_at) : "no end"}
                </div>
            </td>
            <td className="text-muted-foreground tabular-nums">
                {discount.redemptions}
                {discount.max_redemptions != null && ` / ${discount.max_redemptions}`}
            </td>
            <td>
                <div className="flex items-center justify-end gap-1">
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Switch
                                checked={discount.enabled}
                                onCheckedChange={onToggle}
                                disabled={pending}
                                aria-label={`Enabled: ${discount.name}`}
                                className="mr-2"
                            />
                        </TooltipTrigger>
                        <TooltipContent>{discount.enabled ? "Enabled" : "Disabled"}</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={`Edit ${discount.name}`}>
                                <Pencil />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit</TooltipContent>
                    </Tooltip>
                    {onHistory && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon-sm" onClick={onHistory} aria-label={`History of ${discount.name}`}>
                                    <History />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>History</TooltipContent>
                        </Tooltip>
                    )}
                    <ConfirmDelete
                        title={`Delete "${discount.name}"?`}
                        description="Its redemption history goes with it. Disabling keeps it."
                        onConfirm={onDelete}
                        pending={pending}
                        impact={{
                            operation: "deleteDiscount",
                            key: discount.id,
                            input: () => ({ id: discount.id }),
                            counting: "Counting how often it was used.",
                            describe: (impact) => {
                                const uses = impact.number("uses");
                                if (uses === undefined) return undefined;
                                const codes = impact.number("creator_codes") ?? 0;
                                const linked = codes > 0 ? `, and ${plural(codes, "creator code points", "creator codes point")} at it` : "";
                                return `It was used ${plural(uses, "time", "times")}${linked}. Its redemption history goes with it. Disabling keeps it.`;
                            },
                        }}
                    />
                </div>
            </td>
        </tr>
    );
}

function DiscountForm({
    kind,
    items,
    initial,
    onClose,
}: {
    kind: Kind;
    items: ReturnType<typeof useTargetItems>;
    initial?: Discount;
    onClose: () => void;
}) {
    const productItems = useCosmeticItems("key", { bundles: true });
    const [name, setName] = useState(initial?.name ?? "");
    const [description, setDescription] = useState(initial?.description ?? "");
    const [code, setCode] = useState(initial?.code ?? "");
    const [fixed, setFixed] = useState(initial?.amount_off_minor != null);
    const [percent, setPercent] = useState(String(initial?.percent_off ?? 10));
    // Typed in major units; stored in minor.
    const [amount, setAmount] = useState(
        initial?.amount_off_minor != null ? String(initial.amount_off_minor / 100) : "",
    );
    const [currency, setCurrency] = useState(initial?.currency ?? "usd");
    const [startsAt, setStartsAt] = useState(toLocalInput(initial?.starts_at));
    const [endsAt, setEndsAt] = useState(toLocalInput(initial?.ends_at));
    const [enabled, setEnabled] = useState(initial?.enabled ?? true);
    const [all, setAll] = useState(initial?.applies_to_all ?? false);
    const [individually, setIndividually] = useState(initial?.apply_individually ?? true);
    const [products, setProducts] = useState<string[]>(
        initial
            ? [
                  ...initial.targets.bundles.map((id) => `b${id}`),
                  ...initial.targets.cosmetic_groups.map((id) => `g${id}`),
                  ...initial.targets.cosmetics.map((id) => `c${id}`),
              ]
            : [],
    );
    const [tags, setTags] = useState<number[]>(initial?.targets.tags ?? []);
    const [collections, setCollections] = useState<number[]>(initial?.targets.collections ?? []);
    const [minSubtotal, setMinSubtotal] = useState(
        initial?.min_subtotal_minor != null ? String(initial.min_subtotal_minor / 100) : "",
    );
    const [maxRedemptions, setMaxRedemptions] = useState(
        initial?.max_redemptions != null ? String(initial.max_redemptions) : "",
    );
    const [maxPerPlayer, setMaxPerPlayer] = useState(
        initial?.max_per_player != null ? String(initial.max_per_player) : "",
    );

    const ids = (prefix: string) =>
        products.filter((key) => key.startsWith(prefix)).map((key) => Number(key.slice(1)));
    const toMinor = (value: string) => (value.trim() === "" ? null : Math.round(Number(value) * 100));

    const body = {
        name,
        description: description.trim() || null,
        code: kind === "coupon" ? code.trim() : null,
        percent_off: fixed ? null : Number(percent),
        amount_off_minor: fixed ? toMinor(amount) : null,
        currency: fixed ? currency : null,
        starts_at: fromLocalInput(startsAt),
        ends_at: fromLocalInput(endsAt),
        enabled,
        applies_to_all: all,
        apply_individually: individually,
        targets: {
            collections: all ? [] : collections,
            tags: all ? [] : tags,
            cosmetics: all ? [] : ids("c"),
            cosmetic_groups: all ? [] : ids("g"),
            bundles: all ? [] : ids("b"),
        },
        min_subtotal_minor: toMinor(minSubtotal),
        max_redemptions: optionalNumber(maxRedemptions),
        max_per_player: optionalNumber(maxPerPlayer),
    };
    const hasTargets = all || products.length > 0 || tags.length > 0 || collections.length > 0;

    const save = useAdminMutation<void>(() =>
        initial
            ? { method: "POST", path: `/v1/admin/discounts/${initial.id}`, body }
            : { method: "POST", path: "/v1/admin/discounts", body },
    );

    return (
        <FormDialog
            open
            wide
            onOpenChange={(next) => !next && onClose()}
            title={initial ? `Edit ${initial.name}` : kind === "sale" ? "New sale" : "New coupon"}
            submitLabel={initial ? "Save changes" : kind === "sale" ? "Create sale" : "Create coupon"}
            pending={save.isPending}
            disabled={!name.trim() || !hasTargets}
            error={save.error}
            onSubmit={() =>
                save.mutate(undefined, {
                    onSuccess: () => {
                        toast.success(initial ? "Saved" : `Created ${name}`);
                        onClose();
                    },
                })
            }
        >
            <div className="flex flex-wrap gap-3">
                <Field label="Name">
                    <Input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        required
                        placeholder={kind === "sale" ? "Summer sale" : "Creator code"}
                    />
                </Field>
                {kind === "coupon" && (
                    <Field label="Code" help="Matched case-insensitively">
                        <CodeInput
                            value={code}
                            onChange={setCode}
                            required
                            placeholder="SUMMER25"
                        />
                    </Field>
                )}
            </div>
            <div className="flex flex-wrap gap-3">
                <Field label="Type" className="max-w-48">
                    <Select value={fixed ? "fixed" : "percent"} onValueChange={(next) => setFixed(next === "fixed")}>
                        <SelectTrigger className="w-full">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="percent">Percent off</SelectItem>
                            <SelectItem value="fixed">Fixed amount off</SelectItem>
                        </SelectContent>
                    </Select>
                </Field>
                {fixed ? (
                    <>
                        <Field label="Amount off" help="In major units, e.g. 2.50">
                            <Input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={amount}
                                onChange={(event) => setAmount(event.target.value)}
                                required
                            />
                        </Field>
                        <Field label="Currency" help="Only lines priced in it are discounted">
                            <Input
                                value={currency}
                                onChange={(event) => setCurrency(event.target.value.toLowerCase())}
                                required
                            />
                        </Field>
                    </>
                ) : (
                    <Field label="Percent off" help="1–100">
                        <Input
                            type="number"
                            min="1"
                            max="100"
                            step="1"
                            value={percent}
                            onChange={(event) => setPercent(event.target.value)}
                            required
                        />
                    </Field>
                )}
            </div>
            {kind === "coupon" && fixed && (
                <Toggle
                    label="Take it off each covered item"
                    description="Off: once off the whole order"
                    checked={individually}
                    onChange={setIndividually}
                />
            )}

            <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">Applies to</legend>
                <Toggle label="The whole store" checked={all} onChange={setAll} />
                {!all && (
                    <>
                        <div className="flex flex-col gap-1.5 text-sm">
                            <span className="font-medium">Products</span>
                            <CosmeticPicker
                                items={productItems.items}
                                value={products}
                                onChange={setProducts}
                                title="Discounted products"
                                placeholder="No products chosen"
                            />
                        </div>
                        <div className="grid gap-3 md:grid-cols-2">
                            <Field label="Tags">
                                <CheckList items={items.tags} selected={tags} onChange={setTags} empty="No tags yet." />
                            </Field>
                            <Field label="Collections">
                                <CheckList
                                    items={items.collections}
                                    selected={collections}
                                    onChange={setCollections}
                                    empty="No collections yet."
                                />
                            </Field>
                        </div>
                        {!hasTargets && (
                            <p className="text-xs text-destructive">Pick at least one product, tag or collection.</p>
                        )}
                    </>
                )}
            </fieldset>

            <More
                title="Schedule and limits"
                defaultOpen={Boolean(startsAt || endsAt || minSubtotal || maxRedemptions || maxPerPlayer)}
            >
                <div className="flex flex-wrap gap-3">
                    <Field label="Starts" help="Empty starts now">
                        <Input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
                    </Field>
                    <Field label="Ends" help="Empty runs until removed">
                        <Input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
                    </Field>
                </div>
                <div className="flex flex-wrap gap-3">
                    <Field label="Minimum basket" help="Before discounts, e.g. 20.00">
                        <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={minSubtotal}
                            onChange={(event) => setMinSubtotal(event.target.value)}
                        />
                    </Field>
                    <Field label="Max uses" help="Across everyone">
                        <Input
                            type="number"
                            min="1"
                            value={maxRedemptions}
                            onChange={(event) => setMaxRedemptions(event.target.value)}
                        />
                    </Field>
                    <Field label="Max per player">
                        <Input
                            type="number"
                            min="1"
                            value={maxPerPlayer}
                            onChange={(event) => setMaxPerPlayer(event.target.value)}
                        />
                    </Field>
                </div>
            </More>
            <More title="Description" defaultOpen={Boolean(initial?.description)}>
                <Field label="Description">
                    <Input value={description} onChange={(event) => setDescription(event.target.value)} />
                </Field>
                <PayloadPreview body={body} />
            </More>
            <Toggle label="Enabled" checked={enabled} onChange={setEnabled} />
        </FormDialog>
    );
}
