import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Ellipsis, ImageUp, Plus, StoreIcon } from "lucide-react";
import { toast } from "sonner";
import {
    cosmeticUnits,
    formatMinor,
    formatPrice,
    planInterval,
    useAdminMutation,
    useAdminQuery,
    bundlePlans,
    useCatalog,
    useCollections,
    type CatalogBundle,
    type CatalogCosmetic,
    type Collection,
    type CosmeticUnit,
} from "@/lib/store-api";
import { useRequiredMe } from "@/lib/session";
import {
    dollarsToMinor,
    formatMultiplier,
    majorToMinor,
    minorToDollars,
    regionalMinor,
    type PricingRegion,
    type ProductRegionPrice,
} from "@/lib/pricing";
import { Perm, has } from "@/lib/permissions";
import { groupByKind, kindLabel, kindPlural, sortUnits } from "@/lib/cosmetics";
import { useCoverMaker } from "@/components/preview/coverMaker";
import { defaultPreset } from "@/components/preview/presets";
import { PresetPicker } from "@/components/cosmetics/upload";
import { CosmeticPicker, useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    Badge,
    DeleteButton,
    ErrorBanner,
    Field,
    OptionSelect,
    PayloadPreview,
    Table,
    Thumb,
    Toggle,
    fromLocalInput,
    optionalNumber,
    toLocalInput,
} from "./shared";
import {
    EmptyList,
    FilterSelect,
    FormDialog,
    ListSkeleton,
    More,
    SearchBox,
    Toolbar,
    errorMessage,
    friendlyError,
    useStoreSearch,
} from "./kit";
import { AuditHistory, useCanSeeHistory } from "@/components/audit/History";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CountFailed, Counting, plural, useImpact } from "@/components/impact";

/** A bundle, or a cosmetic unit sold on its own. */
type Product =
    | { kind: "bundles"; id: number; bundle: CatalogBundle }
    | { kind: "cosmetics"; id: number; unit: CosmeticUnit };

type Status = "on_sale" | "hidden" | "unsold";

const STATUSES: { value: Status; label: string }[] = [
    { value: "on_sale", label: "Listed" },
    { value: "hidden", label: "Hidden" },
    { value: "unsold", label: "Not for sale" },
];

const SORTS = [
    { value: "name", label: "Name" },
    { value: "newest", label: "Newest" },
    { value: "popular", label: "Most sold" },
    { value: "price_desc", label: "Highest price" },
    { value: "price_asc", label: "Lowest price" },
] as const;
type Sort = (typeof SORTS)[number]["value"];

/** One line of the list: every bundle and every cosmetic unit, sold or not. */
interface Row {
    key: string;
    type: string;
    name: string;
    cover: string | null;
    preview: string | null;
    price: number | null;
    status: Status;
    created_at: string;
    purchase_count: number;
    hint: string;
    /** Null for a unit that isn't sold yet. */
    product: Product | null;
}

function StatusBadge({ status }: { status: Status }) {
    if (status === "on_sale") return <Badge tone="green">Listed</Badge>;
    if (status === "hidden") return <Badge tone="amber">Hidden</Badge>;
    return <Badge>Not for sale</Badge>;
}

function bundleUnits(bundle: CatalogBundle, units: CosmeticUnit[]) {
    const ids = new Set(bundle.cosmetic_ids);
    return units.filter((unit) => unit.variants.some((variant) => ids.has(variant.id)));
}

function useRows(units: CosmeticUnit[], bundles: CatalogBundle[]): Row[] {
    return useMemo(
        () => [
            ...bundles.map((bundle): Row => {
                const contents = bundleUnits(bundle, units);
                return {
                    key: `b${bundle.id}`,
                    type: "bundle",
                    name: bundle.name,
                    cover: bundle.cover_url,
                    preview: null,
                    price: bundle.base_price,
                    status: !bundle.store_product_id ? "unsold" : bundle.enabled ? "on_sale" : "hidden",
                    created_at: bundle.created_at,
                    purchase_count: 0,
                    hint: contents.length ? contents.map((unit) => unit.name).join(", ") : "Empty bundle",
                    product: { kind: "bundles", id: bundle.id, bundle },
                };
            }),
            ...units.map(
                (unit): Row => ({
                    key: unit.key,
                    type: unit.type,
                    name: unit.name,
                    cover: unit.cover_url,
                    preview: unit.preview_url,
                    price: unit.store_product_id ? unit.base_price : null,
                    status: !unit.store_product_id ? "unsold" : unit.enabled ? "on_sale" : "hidden",
                    created_at: unit.created_at,
                    purchase_count: unit.purchase_count,
                    hint: [
                        kindLabel(unit.type),
                        unit.variants.length > 1 ? `${unit.variants.length} variants` : null,
                        !unit.store_product_id && !unit.enabled ? "disabled" : null,
                    ]
                        .filter(Boolean)
                        .join(" · "),
                    product: unit.store_product_id ? { kind: "cosmetics", id: unit.first.id, unit } : null,
                }),
            ),
        ],
        [units, bundles],
    );
}

const typeLabel = (type: string) => (type === "bundle" ? "Bundles" : kindPlural(type));

export function ProductsPanel() {
    const catalog = useCatalog();
    const collections = useCollections();
    const units = useMemo(() => cosmeticUnits(catalog.data), [catalog.data]);
    const rows = useRows(units, catalog.data?.bundles ?? []);
    const plans = bundlePlans(catalog.data?.bundles ?? []);
    const [search, set] = useStoreSearch();
    const [creating, setCreating] = useState<string[] | null>(null);

    const q = search.q ?? "";
    const kind = search.kind;
    const status = STATUSES.find((s) => s.value === search.status)?.value;
    const sort = (SORTS.find((s) => s.value === search.sort)?.value ?? "name") as Sort;
    const filtered = Boolean(q || kind || status);

    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const matching = rows.filter(
        (row) =>
            (!kind || row.type === kind) &&
            (!status || row.status === status) &&
            words.every((word) => `${row.name} ${row.type} ${row.key} ${row.hint}`.toLowerCase().includes(word)),
    );
    const sorted =
        sort === "price_desc" || sort === "price_asc"
            ? [...matching].sort((a, b) => {
                  const diff = (a.price ?? -1) - (b.price ?? -1);
                  return sort === "price_asc" ? diff : -diff;
              })
            : sortUnits(matching, sort);
    const sections = kind ? [{ type: kind, items: sorted }] : groupByKind(sorted);
    const kinds = groupByKind(rows).map((group) => ({ value: group.type, label: typeLabel(group.type) }));
    const editing = rows.find((row) => row.key === search.product && row.product);
    // A link to an unsold unit (from the cosmetic drawer) opens the sell dialog instead.
    const unsold = rows.find((row) => row.key === search.product && !row.product);
    useEffect(() => {
        if (!unsold || !canManage) return;
        setCreating([unsold.key]);
        set({ product: undefined, section: undefined });
    }, [unsold?.key]);

    const { permissions } = useRequiredMe();
    // Bundles and prices are MANAGE_COSMETICS; listing rules, regions and unlisting are MANAGE_STORE.
    const canManage = has(permissions, Perm.MANAGE_COSMETICS);
    const canUnlist = has(permissions, Perm.MANAGE_STORE);
    const open = (row: Row) => (row.product ? set({ product: row.key }) : canManage && setCreating([row.key]));
    const [unlisting, setUnlisting] = useState<Product | null>(null);

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <SearchBox value={q} onChange={(next) => set({ q: next || undefined })} placeholder="Search products" />
                <FilterSelect label="Kind" value={kind} onChange={(next) => set({ kind: next })} options={kinds} all="All kinds" />
                <FilterSelect
                    label="Status"
                    value={status}
                    onChange={(next) => set({ status: next })}
                    options={STATUSES}
                    all="Any status"
                />
                <FilterSelect
                    label="Sort"
                    value={sort}
                    onChange={(next) => set({ sort: next === "name" ? undefined : next })}
                    options={SORTS}
                />
                {canManage && (
                    <Button className="ml-auto" onClick={() => setCreating([])}>
                        <Plus />
                        New product
                    </Button>
                )}
            </Toolbar>
            <p className="text-sm text-muted-foreground">
                A product is one cosmetic (a variant group sells as one) or a bundle. Uploading never puts a cosmetic on sale:
                open it here and give it a price.
            </p>

            <ErrorBanner error={catalog.error} />
            {catalog.isPending ? (
                <ListSkeleton />
            ) : !sorted.length ? (
                <EmptyList
                    filtered={filtered}
                    noun="products"
                    onReset={() => set({ q: undefined, kind: undefined, status: undefined })}
                />
            ) : (
                sections.map((section) => (
                    <section key={section.type} aria-labelledby={`products-${section.type}`} className="flex flex-col gap-2">
                        <h3 id={`products-${section.type}`} className="flex items-baseline gap-2 text-sm font-semibold">
                            {typeLabel(section.type)}
                            <span className="text-xs font-normal text-muted-foreground">{section.items.length}</span>
                        </h3>
                        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                            {section.items.map((row) => (
                                <li key={row.key} className="flex items-center">
                                    <ProductRow
                                        row={row}
                                        plan={row.product?.kind === "bundles" ? plans.get(row.product.id) : undefined}
                                        canSell={canManage}
                                        onOpen={() => open(row)}
                                    />
                                    {canUnlist && row.product && row.status !== "unsold" && (
                                        <RowMenu name={row.name} onUnlist={() => setUnlisting(row.product)} />
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                ))
            )}

            <Sheet open={!!editing} onOpenChange={(next) => !next && set({ product: undefined, section: undefined })}>
                <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
                    {editing?.product && (
                        <ProductEditor
                            key={editing.key}
                            row={editing}
                            product={editing.product}
                            units={units}
                            collections={collections.data?.collections ?? []}
                            canManage={canManage}
                            canStore={canUnlist}
                            section={
                                canUnlist && (search.section === "listing" || search.section === "regions")
                                    ? search.section
                                    : "details"
                            }
                            onDeleted={() => set({ product: undefined, section: undefined })}
                        />
                    )}
                </SheetContent>
            </Sheet>

            {unlisting && (
                <UnlistDialog product={unlisting} onClose={() => setUnlisting(null)} onDone={() => setUnlisting(null)} />
            )}

            {creating && (
                <CreateProduct
                    units={units}
                    collections={collections.data?.collections ?? []}
                    preselect={creating}
                    onClose={() => setCreating(null)}
                />
            )}
        </div>
    );
}

function ProductRow({
    row,
    plan,
    canSell,
    onOpen,
}: {
    row: Row;
    plan: number | undefined;
    canSell: boolean;
    onOpen: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onOpen}
            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
            <Thumb cover={row.cover} preview={row.preview} className="size-10" />
            <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{row.name}</span>
                    {plan && <Badge tone="blue">Subscription · {planInterval(plan).toLowerCase()}</Badge>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{row.hint}</span>
            </span>
            <span className="w-16 text-right text-sm tabular-nums">{row.status !== "unsold" ? formatPrice(row.price) : ""}</span>
            <span className="w-24 shrink-0">
                <StatusBadge status={row.status} />
            </span>
            {row.product ? (
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            ) : (
                canSell && <span className="text-xs font-medium text-primary">Sell…</span>
            )}
        </button>
    );
}

const NO_COLLECTION = "none";

function CollectionSelect({
    collections,
    value,
    onChange,
}: {
    collections: Collection[];
    value: string;
    onChange: (next: string) => void;
}) {
    return (
        <Select value={value || NO_COLLECTION} onValueChange={(next) => onChange(next === NO_COLLECTION ? "" : next)}>
            <SelectTrigger className="w-full">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value={NO_COLLECTION}>No collection</SelectItem>
                {collections.map((collection) => (
                    <SelectItem key={collection.id} value={String(collection.id)}>
                        {collection.name}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

function CreateProduct({
    units,
    collections,
    preselect,
    onClose,
}: {
    units: CosmeticUnit[];
    collections: Collection[];
    preselect: string[];
    onClose: () => void;
}) {
    const items = useCosmeticItems("key");
    const [selected, setSelected] = useState(preselect);
    const [asBundle, setAsBundle] = useState(false);
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [price, setPrice] = useState("");
    const [collection, setCollection] = useState("");
    const [cover, setCover] = useState<File | null>(null);

    const picked = units.filter((unit) => selected.includes(unit.key));
    const bundle = asBundle || picked.length > 1;
    const single = !bundle ? picked[0] : undefined;
    const alreadySold = single?.store_product_id;

    const body = bundle
        ? {
              name,
              description: description || undefined,
              base_price: Number(price),
              collection: collection ? Number(collection) : undefined,
              cosmetic_id: picked.flatMap((unit) => unit.variants.map((variant) => variant.id)),
              file: cover?.name,
          }
        : {
              cosmetic_id: single?.first.id,
              new_price: Number(price),
              name: name.trim() || undefined,
              description: description.trim() || undefined,
              collection: collection ? Number(collection) : undefined,
          };

    const create = useAdminMutation<void>(() => {
        if (!bundle) {
            return { method: "POST", path: "/cosmetics/manage/update", body };
        }
        const form = new FormData();
        form.append("name", name);
        if (description.trim()) form.append("description", description);
        form.append("base_price", price);
        if (collection) form.append("collection", collection);
        if (cover) form.append("file", cover, cover.name);
        for (const unit of picked) {
            for (const variant of unit.variants) {
                form.append("cosmetic_id", String(variant.id));
            }
        }
        return { method: "POST", path: "/bundles/manage/create", body: form };
    });

    const ready =
        picked.length > 0 && price.trim() !== "" && Number(price) >= 0 && (bundle ? name.trim() !== "" : !alreadySold);

    return (
        <FormDialog
            open
            onOpenChange={(next) => !next && onClose()}
            title={bundle ? "New bundle" : "Sell a cosmetic"}
            description="Pick one cosmetic to sell it on its own, or several to make a bundle. Picking a group includes every variant."
            submitLabel={bundle ? "Create bundle" : "Put on sale"}
            pending={create.isPending}
            disabled={!ready}
            error={create.error}
            onSubmit={() =>
                create.mutate(undefined, {
                    onSuccess: () => {
                        toast.success(bundle ? `Bundle "${name}" created` : `${name.trim() || single?.name} is on sale`);
                        onClose();
                    },
                })
            }
        >
            <div className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium">Cosmetics</span>
                <CosmeticPicker items={items.items} value={selected} onChange={setSelected} title="Choose what to sell" />
            </div>
            {picked.length < 2 && (
                <Toggle
                    label="Sell it as a bundle instead"
                    description="Its own name, cover and price, separate from the cosmetic"
                    checked={asBundle}
                    onChange={setAsBundle}
                />
            )}
            {alreadySold && (
                <Alert>
                    <AlertDescription>
                        {single?.name} is already on sale at {formatPrice(single?.base_price)}. Edit it from the list, or sell it
                        as a bundle.
                    </AlertDescription>
                </Alert>
            )}
            <div className="flex flex-wrap gap-3">
                <Field
                    label={bundle ? "Bundle name" : "Name"}
                    help={bundle ? undefined : "Empty keeps the cosmetic's name; changing it renames the cosmetic"}
                >
                    <Input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        required={bundle}
                        placeholder={single?.name ?? "Winter bundle"}
                    />
                </Field>
                <Field label="Price (USD)" className="max-w-40">
                    <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={price}
                        onChange={(event) => setPrice(event.target.value)}
                        required
                        placeholder="4.99"
                    />
                </Field>
            </div>
            <More title="More options">
                <Field label="Collection">
                    <CollectionSelect collections={collections} value={collection} onChange={setCollection} />
                </Field>
                <Field label="Description">
                    <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} />
                </Field>
                {bundle && (
                    <Field label="Cover image" help="Optional">
                        <Input type="file" accept="image/*" onChange={(event) => setCover(event.target.files?.[0] ?? null)} />
                    </Field>
                )}
                <PayloadPreview body={body} />
            </More>
        </FormDialog>
    );
}

function ProductEditor({
    row,
    product,
    units,
    collections,
    canManage,
    canStore,
    section,
    onDeleted,
}: {
    row: Row;
    product: Product;
    units: CosmeticUnit[];
    collections: Collection[];
    canManage: boolean;
    canStore: boolean;
    /** The tab it opens on: `?section=listing` deep-links to the listing rules. */
    section: "details" | "listing" | "regions";
    onDeleted: () => void;
}) {
    const canHistory = useCanSeeHistory() && product.kind === "bundles";
    return (
        <>
            <SheetHeader className="flex-row items-center gap-3 border-b pr-12">
                <Thumb cover={row.cover} preview={row.preview} />
                <div className="min-w-0">
                    <SheetTitle className="truncate">{row.name}</SheetTitle>
                    <SheetDescription className="flex items-center gap-2">
                        {product.kind === "bundles" ? "Bundle" : kindLabel(row.type)}
                        <StatusBadge status={row.status} />
                    </SheetDescription>
                </div>
            </SheetHeader>
            <Tabs defaultValue={section} className="p-4">
                <TabsList>
                    <TabsTrigger value="details">Details</TabsTrigger>
                    {canStore && <TabsTrigger value="listing">Listing rules</TabsTrigger>}
                    {canStore && <TabsTrigger value="regions">Regional prices</TabsTrigger>}
                    {canHistory && <TabsTrigger value="history">History</TabsTrigger>}
                </TabsList>
                <TabsContent value="details" className="pt-2">
                    <ProductDetails product={product} units={units} collections={collections} canManage={canManage} />
                    <ProductTools product={product} canManage={canManage} onDeleted={onDeleted} />
                </TabsContent>
                {canStore && (
                    <>
                        <TabsContent value="listing" className="pt-2">
                            <ListingEditor product={product} units={units} />
                        </TabsContent>
                        <TabsContent value="regions" className="pt-2">
                            <RegionalPrices product={product} />
                        </TabsContent>
                    </>
                )}
                {canHistory && (
                    <TabsContent value="history" className="pt-2">
                        <AuditHistory kind="bundle" id={product.id} name={row.name} />
                    </TabsContent>
                )}
            </Tabs>
        </>
    );
}

/** Covers and deletion: occasional, so at the bottom. */
const productName = (product: Product) => (product.kind === "bundles" ? product.bundle.name : product.unit.name);

/** Has a PayNow product: a sold cosmetic, or a bundle that wasn't unlisted. */
const isSold = (product: Product) => product.kind === "cosmetics" || product.bundle.store_product_id !== null;

function RowMenu({ name, onUnlist }: { name: string; onUnlist: () => void }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" className="mr-2" aria-label={`More actions for ${name}`}>
                    <Ellipsis />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={onUnlist}>
                    <StoreIcon />
                    Unlist from store
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** Removes the PayNow product and takes it off sale; asks first and shows a failure in place. */
function UnlistDialog({ product, onClose, onDone }: { product: Product; onClose: () => void; onDone: () => void }) {
    const unlist = useAdminMutation<void>(() => ({
        method: "POST",
        // Any variant id stands for its whole group.
        path: `/v1/admin/${product.kind}/${product.id}/unlist`,
    }));
    const name = productName(product);
    const bundle = product.kind === "bundles";
    const impact = useImpact("unlistProduct", [product.kind, product.id], () => ({ kind: product.kind, id: product.id }), bundle);
    const subscriptions = impact.number("active_subscriptions");
    return (
        <AlertDialog open onOpenChange={(next) => !next && !unlist.isPending && onClose()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Unlist "{name}" from the store?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This deletes its PayNow product and takes it off sale. Players who own it keep it, and the{" "}
                        {product.kind === "bundles" ? "bundle" : "cosmetic"} stays in the library. Pricing it again later
                        creates a new PayNow product.
                        {bundle &&
                            (impact.counting
                                ? " Counting its subscriptions."
                                : subscriptions !== undefined && ` It has ${plural(subscriptions, "active subscription", "active subscriptions")}.`)}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {impact.failed && <CountFailed label="Couldn't count its subscriptions." onRetry={impact.retry} />}
                <ErrorBanner error={unlist.error} />
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={unlist.isPending}>Cancel</AlertDialogCancel>
                    <Button
                        variant="destructive"
                        disabled={unlist.isPending || impact.counting || impact.failed}
                        onClick={() =>
                            unlist.mutate(undefined, {
                                onSuccess: () => {
                                    toast.success(`Unlisted "${name}"`);
                                    onDone();
                                },
                            })
                        }
                    >
                        {unlist.isPending ? "Unlisting…" : "Unlist"}
                    </Button>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}

function ProductTools({
    product,
    canManage,
    onDeleted,
}: {
    product: Product;
    canManage: boolean;
    onDeleted: () => void;
}) {
    const canUnlist = has(useRequiredMe().permissions, Perm.MANAGE_STORE) && isSold(product);
    const [unlisting, setUnlisting] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const remove = useAdminMutation<number>((id) => ({
        method: "POST",
        path: "/bundles/manage/delete",
        body: { bundle_id: id },
    }));
    const impact = useImpact("deleteBundle", product.id, () => ({ body: { bundle_id: product.id } }), deleting && product.kind === "bundles");
    const buyers = impact.number("buyers");
    const bundled = impact.number("cosmetics");
    // Every variant has its own cover, so a group re-renders each in turn.
    const makeCover = useCoverMaker();
    const unit = product.kind === "cosmetics" ? product.unit : null;
    const [presetPicked, setPreset] = useState<string | null>(null);
    const preset = presetPicked ?? defaultPreset(unit?.type ?? "", unit?.first.slots?.[0]);
    const [covers, setCovers] = useState<CoverRun | null>(null);
    const rendering = covers !== null && covers.done < covers.total;
    const renderCovers = async (variants: CatalogCosmetic[]) => {
        const run: CoverRun = { done: 0, total: variants.length, made: 0, failed: [] };
        setCovers({ ...run });
        for (const variant of variants) {
            try {
                await makeCover(variant, preset);
                run.made++;
            } catch (error) {
                run.failed.push(`${variant.variant_name ?? variant.name ?? `#${variant.id}`}: ${(error as Error).message}`);
            }
            run.done++;
            setCovers({ ...run, failed: [...run.failed] });
        }
        if (run.failed.length) toast.warning(`Made ${run.made} of ${run.total} covers`);
        else toast.success(`Made ${run.made} cover${run.made === 1 ? "" : "s"}`);
    };

    return (
        <div className="mt-6 flex flex-col gap-3 border-t pt-4">
            <h3 className="text-sm font-semibold">Other actions</h3>
            {canUnlist && (
                <>
                    <Button variant="destructive" className="w-fit" onClick={() => setUnlisting(true)}>
                        <StoreIcon />
                        Unlist from store
                    </Button>
                    <p className="text-xs text-muted-foreground">
                        Removes the PayNow product and takes it off sale. Owners keep it.
                    </p>
                    {unlisting && (
                        <UnlistDialog
                            product={product}
                            onClose={() => setUnlisting(false)}
                            onDone={() => {
                                setUnlisting(false);
                                onDeleted();
                            }}
                        />
                    )}
                </>
            )}
            {!canManage ? null : product.kind === "cosmetics" ? (
                <>
                    <div className="max-w-xs">
                        <PresetPicker type={product.unit.type} slot={product.unit.first.slots?.[0]} value={preset} onChange={setPreset} custom={false} />
                    </div>
                    <Button
                        variant="outline"
                        className="w-fit"
                        onClick={() => void renderCovers(product.unit.variants)}
                        disabled={rendering}
                    >
                        <ImageUp className={rendering ? "animate-pulse" : undefined} />
                        {rendering ? "Making covers…" : "Make covers again"}
                    </Button>
                    <p className="text-xs text-muted-foreground">Renders each variant's cover from its file.</p>
                    {covers && <CoverProgress run={covers} />}
                </>
            ) : (
                <div className="flex items-center gap-2 text-sm">
                    <DeleteButton label="Delete bundle" pending={remove.isPending} onDelete={() => setDeleting(true)} />
                    <ConfirmDialog
                        open={deleting}
                        onCancel={() => setDeleting(false)}
                        title={`Delete ${product.bundle.name}?`}
                        description={
                            impact.counting
                                ? "Checking how many players own it."
                                : buyers !== undefined && bundled !== undefined
                                  ? `Nobody can buy it after this. ${plural(buyers, "player", "players")} bought it and keep its ${plural(bundled, "cosmetic", "cosmetics")}. Its PayNow product stays until you unlist it.`
                                  : "Turns the bundle off so nobody can buy it. Players who bought it keep its cosmetics. Its PayNow product stays until you unlist it."
                        }
                        action="Delete bundle"
                        pending={impact.counting || impact.failed}
                        onConfirm={() => {
                            setDeleting(false);
                            remove.mutate(product.id, {
                                onSuccess: () => {
                                    toast.success(`Deleted "${product.bundle.name}"`);
                                    onDeleted();
                                },
                                onError: (error) => toast.error(errorMessage(error)),
                            });
                        }}
                    >
                        {impact.counting && <Counting label="Counting owners…" />}
                        {impact.failed && <CountFailed label="Couldn't count who bought it." onRetry={impact.retry} />}
                    </ConfirmDialog>
                    <span className="text-muted-foreground">Delete this bundle</span>
                </div>
            )}
        </div>
    );
}

interface CoverRun {
    done: number;
    total: number;
    made: number;
    failed: string[];
}

function CoverProgress({ run }: { run: CoverRun }) {
    return (
        <div className="flex flex-col gap-1 text-sm" aria-live="polite">
            <p className="text-muted-foreground">
                {run.done < run.total
                    ? `Making covers: ${run.done} of ${run.total} done…`
                    : `Made ${run.made} of ${run.total}${run.failed.length ? `, ${run.failed.length} failed` : ""}.`}
            </p>
            {run.failed.length > 0 && (
                <ul className="list-disc pl-5 text-destructive">
                    {run.failed.map((line) => (
                        <li key={line}>{line}</li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function ProductDetails({
    product,
    units,
    collections,
    canManage,
}: {
    product: Product;
    units: CosmeticUnit[];
    collections: Collection[];
    canManage: boolean;
}) {
    const items = useCosmeticItems("key");
    const source =
        product.kind === "bundles"
            ? product.bundle
            : {
                  name: product.unit.name,
                  description: product.unit.description,
                  base_price: product.unit.base_price,
                  collection: product.unit.collection,
                  enabled: product.unit.enabled,
              };
    const initialContents = product.kind === "bundles" ? bundleUnits(product.bundle, units).map((unit) => unit.key) : [];

    const [name, setName] = useState(source.name);
    const [description, setDescription] = useState(source.description ?? "");
    const [price, setPrice] = useState(String(source.base_price ?? ""));
    const [collection, setCollection] = useState(source.collection == null ? "" : String(source.collection));
    const [enabled, setEnabled] = useState(source.enabled);
    const [contents, setContents] = useState(initialContents);

    const priceChanged = Number(price) !== source.base_price;
    const contentsChanged = [...contents].sort().join() !== [...initialContents].sort().join();

    // Only what changed goes out: a price or visibility change is also a
    // PayNow call, and there is no reason to make one for nothing.
    const body = {
        ...(product.kind === "bundles" ? { bundle_id: product.id } : { cosmetic_id: product.id }),
        ...(name !== source.name && { name }),
        ...(description !== (source.description ?? "") && {
            description: description.trim() || null,
        }),
        ...(collection !== String(source.collection ?? "") && {
            collection: collection ? Number(collection) : null,
        }),
        ...(priceChanged && { new_price: Number(price) }),
        ...(enabled !== source.enabled && { enabled }),
        ...(product.kind === "bundles" &&
            contentsChanged && {
                cosmetic_ids: units
                    .filter((unit) => contents.includes(unit.key))
                    .flatMap((unit) => unit.variants.map((v) => v.id)),
            }),
    };

    const save = useAdminMutation<void>(() => ({
        method: "POST",
        path: `/${product.kind}/manage/update`,
        body,
    }));

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                save.mutate(undefined, { onSuccess: () => toast.success("Saved") });
            }}
            className="flex flex-col gap-4"
        >
            {/* Every field saves through a MANAGE_COSMETICS endpoint. */}
            <fieldset disabled={!canManage} className="contents">
                {product.kind === "cosmetics" && product.unit.group_id !== null && (
                    <p className="text-xs text-muted-foreground">
                        A variant group: the name and visibility apply to the group, the price and description to every variant.
                    </p>
                )}
                <Toggle
                    label="Listed in store"
                    description="Off hides it from the store; owners keep it"
                    checked={enabled}
                    onChange={setEnabled}
                />
                <div className="flex flex-wrap gap-3">
                    <Field label="Name">
                        <Input value={name} onChange={(event) => setName(event.target.value)} required />
                    </Field>
                    <Field label="Price (USD)" className="max-w-40">
                        <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={price}
                            onChange={(event) => setPrice(event.target.value)}
                            required
                        />
                    </Field>
                </div>
                {product.kind === "bundles" && (
                    <div className="flex flex-col gap-1.5 text-sm">
                        <span className="font-medium">Contents</span>
                        <CosmeticPicker
                            items={items.items}
                            value={contents}
                            onChange={setContents}
                            title="Bundle contents"
                            invalid={!contents.length}
                        />
                    </div>
                )}
                <Field label="Collection">
                    <CollectionSelect collections={collections} value={collection} onChange={setCollection} />
                </Field>
                <Field label="Description">
                    <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} />
                </Field>
                <PayloadPreview body={body} />
                <ErrorBanner error={save.error} />
                {canManage && (
                    <Button type="submit" className="w-fit" disabled={Object.keys(body).length === 1 || save.isPending}>
                        {save.isPending ? "Saving…" : "Save details"}
                    </Button>
                )}
            </fieldset>
        </form>
    );
}

interface Listing {
    for_sale: boolean;
    available_from: string | null;
    available_until: string | null;
    stock_limit: number | null;
    stock_remaining: number | null;
    customer_limit: number | null;
    customer_limit_days: number | null;
    gifting_disabled: boolean;
    coupons_disabled: boolean;
    requires: number[];
    requires_all: boolean;
    expires_after_days: number | null;
    /** Bundles only; absent on older backends. */
    subscription_months?: number | null;
}

const PLAN_PRESETS = ["1", "3", "6", "12"] as const;
type Billing = "once" | (typeof PLAN_PRESETS)[number] | "custom";

const BILLING_OPTIONS: { value: Billing; label: string }[] = [
    { value: "once", label: "One-time purchase" },
    ...PLAN_PRESETS.map((months) => ({ value: months, label: `Subscription, ${planInterval(Number(months)).toLowerCase()}` })),
    { value: "custom", label: "Subscription, every N months" },
];

function billingOf(months: number | null | undefined): Billing {
    if (months == null) return "once";
    return PLAN_PRESETS.find((preset) => Number(preset) === months) ?? "custom";
}

function ListingEditor({ product, units }: { product: Product; units: CosmeticUnit[] }) {
    const path = `/v1/admin/${product.kind}/${product.id}/listing`;
    const listing = useAdminQuery<Listing | null>(path);

    if (listing.isPending) return <ListSkeleton rows={3} />;
    if (listing.error) return <ErrorBanner error={listing.error} />;

    return (
        <ListingForm
            // Remount on refetch so the form shows what was saved.
            key={JSON.stringify(listing.data)}
            path={path}
            listing={listing.data ?? null}
            units={units}
            bundle={product.kind === "bundles"}
        />
    );
}

function ListingForm({
    path,
    listing,
    units,
    bundle,
}: {
    path: string;
    listing: Listing | null;
    units: CosmeticUnit[];
    bundle: boolean;
}) {
    const firstItems = useCosmeticItems("first");
    const text = (value: number | null | undefined) => (value == null ? "" : String(value));

    const [from, setFrom] = useState(toLocalInput(listing?.available_from));
    const [until, setUntil] = useState(toLocalInput(listing?.available_until));
    const [stock, setStock] = useState(text(listing?.stock_limit));
    const [perPlayer, setPerPlayer] = useState(text(listing?.customer_limit));
    const [perPlayerDays, setPerPlayerDays] = useState(text(listing?.customer_limit_days));
    const [rentalDays, setRentalDays] = useState(text(listing?.expires_after_days));
    const [forSale, setForSale] = useState(listing?.for_sale ?? true);
    const [giftingDisabled, setGiftingDisabled] = useState(listing?.gifting_disabled ?? false);
    const [couponsDisabled, setCouponsDisabled] = useState(listing?.coupons_disabled ?? false);
    // `requires` holds cosmetic ids; owning any variant means owning the unit,
    // so each is shown as (and saved as) its unit's first variant.
    const [requires, setRequires] = useState(
        units.filter((unit) => unit.variants.some((v) => listing?.requires.includes(v.id))).map((unit) => unit.first.id),
    );
    const [requiresAll, setRequiresAll] = useState(listing?.requires_all ?? true);
    const savedMonths = listing?.subscription_months ?? null;
    const [billing, setBilling] = useState<Billing>(billingOf(savedMonths));
    const [customMonths, setCustomMonths] = useState(text(savedMonths));
    const plan = billing !== "once";
    const months = billing === "once" ? null : billing === "custom" ? optionalNumber(customMonths) : Number(billing);
    const monthsInvalid = plan && (months == null || !Number.isInteger(months) || months < 1);

    // A plan can't be gifted, rented or limited; the backend rejects those together.
    const chooseBilling = (next: Billing) => {
        setBilling(next);
        if (next === "once") return;
        setGiftingDisabled(true);
        setStock("");
        setRentalDays("");
        setPerPlayer("");
        setPerPlayerDays("");
    };

    const body = {
        for_sale: forSale,
        available_from: fromLocalInput(from),
        available_until: fromLocalInput(until),
        stock_limit: optionalNumber(stock),
        customer_limit: optionalNumber(perPlayer),
        customer_limit_days: optionalNumber(perPlayerDays),
        gifting_disabled: plan || giftingDisabled,
        coupons_disabled: couponsDisabled,
        requires,
        requires_all: requiresAll,
        expires_after_days: optionalNumber(rentalDays),
        ...(bundle && { subscription_months: months }),
    };

    const save = useAdminMutation<void>(() => ({ method: "PUT", path, body }));

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                // The refetch remounts this form with what was saved.
                save.mutate(undefined, { onSuccess: () => toast.success("Listing rules saved") });
            }}
            className="flex flex-col gap-4"
        >
            <p className="text-xs text-muted-foreground">Enforced at checkout. Empty fields mean no limit.</p>
            {bundle && (
                <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-3">
                        <Field label="Subscription" help="A plan bills its price every interval and is sold only that way">
                            <OptionSelect aria-label="Subscription" value={billing} onChange={chooseBilling} options={BILLING_OPTIONS} />
                        </Field>
                        {billing === "custom" && (
                            <Field label="Every how many months" className="max-w-40">
                                <Input
                                    type="number"
                                    min="1"
                                    step="1"
                                    value={customMonths}
                                    onChange={(event) => setCustomMonths(event.target.value)}
                                    aria-invalid={monthsInvalid}
                                    required
                                />
                            </Field>
                        )}
                    </div>
                    {plan && (
                        <Alert>
                            <AlertDescription>
                                Plans can't be gifted, rented or limited, so gifting is off and rental days, stock and per-player
                                limits are cleared. Leave plans out of sales and coupons. Don't switch a plan back to a one-time
                                purchase while people are subscribed.
                            </AlertDescription>
                        </Alert>
                    )}
                    {!plan && savedMonths != null && (
                        <Alert variant="destructive">
                            <AlertDescription>
                                This bundle is a subscription plan. Making it a one-time purchase while people are subscribed leaves
                                their renewals on a product that no longer sells as one.
                            </AlertDescription>
                        </Alert>
                    )}
                </div>
            )}
            <Toggle
                label="Listed in store"
                description="Off hides it from the store and disables it on PayNow"
                checked={forSale}
                onChange={setForSale}
            />
            <div className="flex flex-wrap gap-3">
                <Field label="Available from">
                    <Input type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} />
                </Field>
                <Field label="Available until">
                    <Input type="datetime-local" value={until} onChange={(event) => setUntil(event.target.value)} />
                </Field>
            </div>
            <More title="Limits" defaultOpen={Boolean(stock || perPlayer || rentalDays)}>
                {plan && <p className="text-xs text-muted-foreground">Off for subscription plans.</p>}
                <div className="flex flex-wrap gap-3">
                    <Field
                        label="Stock"
                        help={
                            listing?.stock_remaining != null
                                ? `${listing.stock_remaining} left`
                                : "Units ever sold, refunds excluded"
                        }
                    >
                        <Input type="number" min="1" value={stock} disabled={plan} onChange={(event) => setStock(event.target.value)} />
                    </Field>
                    <Field label="Rental days" help="Owned this long; buying again extends it">
                        <Input
                            type="number"
                            min="1"
                            value={rentalDays}
                            disabled={plan}
                            onChange={(event) => setRentalDays(event.target.value)}
                        />
                    </Field>
                </div>
                <div className="flex flex-wrap gap-3">
                    <Field label="Per player" help="Gifts included">
                        <Input
                            type="number"
                            min="1"
                            value={perPlayer}
                            disabled={plan}
                            onChange={(event) => setPerPlayer(event.target.value)}
                        />
                    </Field>
                    <Field label="Within days" help="Empty is forever">
                        <Input
                            type="number"
                            min="1"
                            value={perPlayerDays}
                            disabled={plan || !perPlayer}
                            onChange={(event) => setPerPlayerDays(event.target.value)}
                        />
                    </Field>
                </div>
            </More>
            <More title="Checkout rules" defaultOpen={giftingDisabled || couponsDisabled}>
                <Toggle
                    label="Gifting disabled"
                    description={plan ? "Always, for a subscription plan" : undefined}
                    checked={plan || giftingDisabled}
                    disabled={plan}
                    onChange={setGiftingDisabled}
                />
                <Toggle
                    label="Coupons never apply"
                    description="Sales still do"
                    checked={couponsDisabled}
                    onChange={setCouponsDisabled}
                />
            </More>
            <More title="Requirements" defaultOpen={requires.length > 0}>
                <div className="flex flex-col gap-1.5 text-sm">
                    <span className="font-medium">Requires owning</span>
                    <CosmeticPicker
                        items={firstItems.items}
                        value={requires}
                        onChange={setRequires}
                        title="Required cosmetics"
                        description="The recipient must already own these."
                        placeholder="No requirement"
                    />
                </div>
                {requires.length > 1 && (
                    <Toggle
                        label="Requires all of them"
                        description="Off: any one is enough"
                        checked={requiresAll}
                        onChange={setRequiresAll}
                    />
                )}
            </More>
            <PayloadPreview body={body} />
            <ErrorBanner error={save.error} />
            <Button type="submit" className="w-fit" disabled={save.isPending || monthsInvalid}>
                {save.isPending ? "Saving…" : "Save listing rules"}
            </Button>
        </form>
    );
}

/** What the product costs in each pricing region, with per-region overrides. */
function RegionalPrices({ product }: { product: Product }) {
    const path = `/v1/admin/pricing/${product.kind}/${product.id}/regions`;
    const prices = useAdminQuery<ProductRegionPrice[]>(path);
    const regions = useAdminQuery<PricingRegion[]>("/v1/admin/pricing/regions");
    const baseMinor = majorToMinor(product.kind === "bundles" ? product.bundle.base_price : product.unit.base_price);
    const multipliers = new Map(regions.data?.map((region) => [region.id, region.multiplier_bp]));

    return (
        <div className="flex flex-col gap-4">
            <p className="text-xs text-muted-foreground">
                Every price here is USD; PayNow shows buyers their local currency. A region's multiplier sets the price unless
                you override it. Changes reach PayNow in the background. Multipliers are on Store → Regions.
            </p>
            <ErrorBanner error={friendlyError(prices.error, "regional prices")} />
            {prices.isPending ? (
                <ListSkeleton rows={4} />
            ) : prices.error ? null : !prices.data?.length ? (
                <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                    No pricing regions yet. Sync them from Store → Regions.
                </p>
            ) : (
                <>
                    {baseMinor == null && (
                        <Alert>
                            <AlertDescription>This product has no base price, so nothing is charged anywhere yet.</AlertDescription>
                        </Alert>
                    )}
                    <Table headers={["Region", "From multiplier", "Override", "Charged"]} empty={false}>
                        {prices.data.map((row) => (
                            <RegionPriceRow
                                key={`${row.region}:${row.override_minor}`}
                                path={path}
                                row={row}
                                baseMinor={baseMinor}
                                bp={multipliers.get(row.region)}
                            />
                        ))}
                    </Table>
                </>
            )}
        </div>
    );
}

function RegionPriceRow({
    path,
    row,
    baseMinor,
    bp,
}: {
    path: string;
    row: ProductRegionPrice;
    baseMinor: number | null;
    bp: number | undefined;
}) {
    const regionPath = `${path}/${encodeURIComponent(row.region)}`;
    const [text, setText] = useState(row.override_minor == null ? "" : minorToDollars(row.override_minor));
    const parsed = dollarsToMinor(text);
    const error = text.trim() && "error" in parsed ? parsed.error : undefined;
    const set = useAdminMutation<number>((minor) => ({ method: "PUT", path: regionPath, body: { price_minor: minor } }));
    const clear = useAdminMutation<void>(() => ({ method: "DELETE", path: regionPath }));
    const pending = set.isPending || clear.isPending;
    const unchanged = "value" in parsed && parsed.value === row.override_minor;

    return (
        <tr>
            <td>
                {row.name}
                {!row.enabled && (
                    <div className="text-xs text-muted-foreground">Region off: charges the base price</div>
                )}
            </td>
            <td className="tabular-nums">
                {baseMinor != null && bp != null ? (
                    <>
                        {formatMinor(regionalMinor(baseMinor, bp), "USD")}
                        <div className="text-xs text-muted-foreground">{formatMultiplier(bp)}</div>
                    </>
                ) : (
                    <span className="text-muted-foreground">—</span>
                )}
            </td>
            <td>
                <form
                    className="flex flex-col gap-1"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (!("value" in parsed) || unchanged) return;
                        set.mutate(parsed.value, {
                            onSuccess: () => toast.success(`${row.name} price set`),
                            onError: (failure) => toast.error(`Couldn't set ${row.name}'s price: ${errorMessage(failure)}`),
                        });
                    }}
                >
                    <div className="flex items-center gap-1.5">
                        <div className="relative w-24">
                            <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">
                                $
                            </span>
                            <Input
                                type="number"
                                inputMode="decimal"
                                min={0}
                                step="0.01"
                                value={text}
                                onChange={(event) => setText(event.target.value)}
                                placeholder="None"
                                aria-label={`${row.name} override, USD`}
                                aria-invalid={!!error}
                                className="pl-6 tabular-nums"
                            />
                        </div>
                        <Button type="submit" size="sm" disabled={pending || !!error || !text.trim() || unchanged}>
                            Set
                        </Button>
                        {row.override_minor != null && (
                            <Button
                                variant="ghost"
                                size="sm"
                                disabled={pending}
                                onClick={() =>
                                    clear.mutate(undefined, {
                                        onSuccess: () => toast.success(`${row.name} follows its multiplier again`),
                                        onError: (failure) => toast.error(`Couldn't clear ${row.name}'s price: ${errorMessage(failure)}`),
                                    })
                                }
                            >
                                Clear
                            </Button>
                        )}
                    </div>
                    {error && <span className="text-xs text-destructive">{error}</span>}
                </form>
            </td>
            <td className="font-medium tabular-nums">{formatMinor(row.price_minor, "USD")}</td>
        </tr>
    );
}
