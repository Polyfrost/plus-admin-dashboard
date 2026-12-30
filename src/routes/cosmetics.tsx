import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ListChecks, Plus, Search } from "lucide-react";
import { cosmeticUnits, formatPrice, useCatalog, type CosmeticUnit } from "@/lib/store-api";
import { SORTS, groupByKind, isAnimated, kindLabel, kindPlural, matchesSearch, sortUnits, type SortKey } from "@/lib/cosmetics";
import { toggleRange } from "@/lib/selection";
import { cn } from "@/lib/utils";
import { Page, PageHeader } from "@/components/page";
import { Badge, ErrorBanner, OptionSelect, Thumb, inputClass } from "@/components/store/shared";
import { Chip, Count } from "@/components/cosmetics/CosmeticPicker";
import { BulkBar } from "@/components/cosmetics/BulkBar";
import { CosmeticEditorSheet } from "@/components/cosmetics/CosmeticEditor";
import { CreateWizard } from "@/components/cosmetics/CreateWizard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type Status = "enabled" | "disabled" | "all";
type Sale = "all" | "sold" | "unsold";
type Motion = "all" | "animated" | "still";

interface Filters {
    q?: string;
    kind?: string;
    status?: Status;
    sale?: Sale;
    motion?: Motion;
    sort?: SortKey;
    /** The open cosmetic's unit key, e.g. `g12`. */
    open?: string;
}

const pick = <T extends string>(value: unknown, options: readonly T[]): T | undefined =>
    options.includes(value as T) ? (value as T) : undefined;

export const Route = createFileRoute("/cosmetics")({
    component: CosmeticsRoute,
    // Filters live in the URL so a filtered view or an open cosmetic can be linked to.
    validateSearch: (search: Record<string, unknown>): Filters => ({
        q: typeof search.q === "string" && search.q ? search.q : undefined,
        kind: typeof search.kind === "string" && search.kind ? search.kind : undefined,
        status: pick(search.status, ["enabled", "disabled", "all"] as const),
        sale: pick(search.sale, ["all", "sold", "unsold"] as const),
        motion: pick(search.motion, ["all", "animated", "still"] as const),
        sort: pick(search.sort, ["name", "newest", "popular"] as const),
        open: typeof search.open === "string" && search.open ? search.open : undefined,
    }),
});

function CosmeticsRoute() {
    const filters = Route.useSearch();
    const navigate = Route.useNavigate();
    // resetScroll: false, or every search change (opening a cosmetic included) jumps the grid back to the top.
    const set = (patch: Partial<Filters>) => navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true, resetScroll: false });
    const { q = "", kind, status = "enabled", sale = "all", motion = "all", sort = "name" } = filters;

    const catalog = useCatalog();
    const units = useMemo(() => cosmeticUnits(catalog.data), [catalog.data]);
    const [creating, setCreating] = useState(false);
    const [selecting, setSelecting] = useState(false);
    const [picked, setPicked] = useState<string[]>([]);
    const anchor = useRef<string | null>(null);

    // Kind counts follow every filter but the kind itself.
    const filtered = units.filter(
        (unit) =>
            (status === "all" || unit.enabled === (status === "enabled")) &&
            (sale === "all" || !!unit.store_product_id === (sale === "sold")) &&
            (motion === "all" || isAnimated(unit) === (motion === "animated")) &&
            matchesSearch(unit, q.trim()),
    );
    const kinds = groupByKind(filtered);
    const sections = groupByKind(sortUnits(filtered, sort)).filter((section) => !kind || section.type === kind);
    // Only what's on screen is acted on, so a filter never hides part of a bulk change.
    const shown = sections.flatMap((section) => section.items);
    const selected = shown.filter((unit) => picked.includes(unit.key));
    const toggle = (key: string, shift: boolean) => {
        setPicked(toggleRange(shown.map((unit) => unit.key), picked, key, shift, anchor.current));
        anchor.current = key;
    };
    const stopSelecting = () => {
        setSelecting(false);
        setPicked([]);
        anchor.current = null;
    };
    // Looked up from every unit, so disabling one doesn't close it.
    const openUnit = units.find((unit) => unit.key === filters.open);
    const disabledCount = units.filter((unit) => !unit.enabled).length;
    // Arriving through a link to an open cosmetic, bring its tile into view once.
    const scrolled = useRef(!filters.open);
    useEffect(() => {
        if (scrolled.current || !openUnit) return;
        scrolled.current = true;
        document.getElementById(`cosmetic-${openUnit.key}`)?.scrollIntoView({ block: "center" });
    }, [openUnit]);
    const filtering = !!(q || kind || status !== "enabled" || sale !== "all" || motion !== "all");

    return (
        <Page>
            <PageHeader
                title="Cosmetics"
                description="Every cosmetic and emote, by kind. Open one to preview it, change its cover, edit its variants, disable or delete it."
                actions={
                    <>
                        {!selecting && (
                            <Button variant="outline" onClick={() => setSelecting(true)} disabled={!units.length}>
                                <ListChecks />
                                Select
                            </Button>
                        )}
                        <Button onClick={() => setCreating(true)}>
                            <Plus />
                            New cosmetic
                        </Button>
                    </>
                }
            />

            <div className="sticky top-12 z-[5] -mx-4 flex flex-col gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-56 flex-1">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                        <input
                            type="search"
                            value={q}
                            onChange={(event) => set({ q: event.target.value || undefined })}
                            placeholder="Search by name, variant or ID…"
                            aria-label="Search cosmetics"
                            className={cn(inputClass, "pl-8")}
                        />
                    </div>
                    <OptionSelect
                        aria-label="Status"
                        value={status}
                        onChange={(value) => set({ status: value === "enabled" ? undefined : (value as Status) })}
                        options={[
                            { value: "enabled", label: "Enabled" },
                            { value: "disabled", label: `Disabled (${disabledCount})` },
                            { value: "all", label: "Enabled and disabled" },
                        ]}
                        className="w-auto"
                    />
                    <OptionSelect
                        aria-label="Store"
                        value={sale}
                        onChange={(value) => set({ sale: value === "all" ? undefined : (value as Sale) })}
                        options={[
                            { value: "all", label: "Sold or not" },
                            { value: "sold", label: "On sale" },
                            { value: "unsold", label: "Not on sale" },
                        ]}
                        className="w-auto"
                    />
                    <OptionSelect
                        aria-label="Animation"
                        value={motion}
                        onChange={(value) => set({ motion: value === "all" ? undefined : (value as Motion) })}
                        options={[
                            { value: "all", label: "Animated or not" },
                            { value: "animated", label: "Animated" },
                            { value: "still", label: "No animated preview" },
                        ]}
                        className="w-auto"
                    />
                    <OptionSelect
                        aria-label="Sort"
                        value={sort}
                        onChange={(value) => set({ sort: value === "name" ? undefined : (value as SortKey) })}
                        options={SORTS.map((option) => ({ value: option.id, label: `Sort: ${option.label}` }))}
                        className="w-auto"
                    />
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind">
                    <Chip active={!kind} onClick={() => set({ kind: undefined })}>
                        All <Count>{filtered.length}</Count>
                    </Chip>
                    {kinds.map((group) => (
                        <Chip key={group.type} active={kind === group.type} onClick={() => set({ kind: kind === group.type ? undefined : group.type })}>
                            {kindPlural(group.type)} <Count>{group.items.length}</Count>
                        </Chip>
                    ))}
                </div>
                {selecting && (
                    <BulkBar
                        units={selected}
                        total={shown.length}
                        onSelectAll={() => setPicked(shown.map((unit) => unit.key))}
                        onClear={() => setPicked([])}
                        onClose={stopSelecting}
                    />
                )}
            </div>

            <ErrorBanner error={catalog.error} />
            {catalog.isPending && (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3" aria-busy="true" aria-label="Loading the catalogue">
                    {Array.from({ length: 12 }, (_, i) => (
                        <Skeleton key={i} className="aspect-[4/5] rounded-xl" />
                    ))}
                </div>
            )}
            {!catalog.isPending && !sections.length && (
                <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">
                    {units.length ? (
                        <>
                            Nothing matches these filters.{" "}
                            {filtering && (
                                <button
                                    type="button"
                                    className="rounded text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                    onClick={() => set({ q: undefined, kind: undefined, status: undefined, sale: undefined, motion: undefined })}
                                >
                                    Clear filters
                                </button>
                            )}
                        </>
                    ) : (
                        "No cosmetics yet. Make the first one with New cosmetic."
                    )}
                </div>
            )}

            {sections.map((section) => (
                <section key={section.type} aria-labelledby={`kind-${section.type}`} className="flex flex-col gap-3">
                    <h2 id={`kind-${section.type}`} className="flex items-baseline gap-2 text-lg font-semibold">
                        {kindPlural(section.type)}
                        <span className="text-sm font-normal text-muted-foreground">{section.items.length}</span>
                    </h2>
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
                        {section.items.map((unit) => (
                            <li key={unit.key} id={`cosmetic-${unit.key}`}>
                                <Tile
                                    unit={unit}
                                    selected={selecting ? picked.includes(unit.key) : undefined}
                                    onClick={(shift) => (selecting ? toggle(unit.key, shift) : set({ open: unit.key }))}
                                />
                            </li>
                        ))}
                    </ul>
                </section>
            ))}

            <CosmeticEditorSheet unit={openUnit} onClose={() => set({ open: undefined })} />
            <CreateWizard open={creating} onClose={() => setCreating(false)} />
        </Page>
    );
}

/** `selected` is undefined outside multi-select, where a click opens the cosmetic. */
function Tile({ unit, selected, onClick }: { unit: CosmeticUnit; selected?: boolean; onClick: (shift: boolean) => void }) {
    const hidden = unit.type === "nameplate" ? "Hidden" : "Disabled";
    return (
        <button
            type="button"
            aria-pressed={selected}
            onClick={(event) => onClick(event.shiftKey)}
            className={cn(
                "group/tile relative flex w-full flex-col overflow-hidden rounded-xl border bg-card text-left transition hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                !unit.enabled && "opacity-60",
                selected !== undefined && "select-none",
                selected && "border-primary ring-2 ring-primary/50",
            )}
        >
            {/* Thumb is opaque and hides the cover while the animated preview plays. */}
            <Thumb cover={unit.cover_url} preview={unit.preview_url} className="aspect-square size-auto w-full rounded-none" />
            {isAnimated(unit) && (
                <span className="absolute top-2 left-2 rounded-md bg-background dark:bg-background/80 backdrop-blur">
                    <Badge tone="blue">Animated</Badge>
                </span>
            )}
            {selected !== undefined && (
                <span
                    aria-hidden
                    className={cn(
                        "absolute top-2 right-2 flex size-5 items-center justify-center rounded-md border",
                        selected ? "border-white bg-primary text-primary-foreground dark:border-primary" : "bg-background dark:bg-background/80",
                    )}
                >
                    {selected && <Check className="size-3.5" />}
                </span>
            )}
            <div className="flex flex-col gap-0.5 p-2.5">
                <span className="truncate text-sm font-medium">{unit.name}</span>
                <span className="flex flex-wrap gap-x-1.5 text-xs text-muted-foreground">
                    <span className="sr-only">{kindLabel(unit.type)}, </span>
                    {unit.variants.length > 1 && <span>{unit.variants.length} variants ·</span>}
                    <span className={unit.store_product_id ? "text-emerald-400" : undefined}>
                        {unit.store_product_id ? formatPrice(unit.base_price) : "Not sold"}
                    </span>
                    {!unit.enabled && <span className="text-amber-400">· {hidden}</span>}
                </span>
            </div>
        </button>
    );
}
