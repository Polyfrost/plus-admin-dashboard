import { useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Package, Plus, Search, X } from "lucide-react";
import { cosmeticUnits, useCatalog } from "@/lib/store-api";
import { groupByKind, kindPlural } from "@/lib/cosmetics";
import { toggleRange } from "@/lib/selection";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Thumb } from "@/components/store/shared";

export interface PickerItem<K> {
    id: K;
    name: string;
    /** A cosmetic kind, or "bundle". */
    type: string;
    cover?: string | null;
    preview?: string | null;
    /** A short note under the name, e.g. "3 variants · not sold". */
    hint?: string;
    /** Shown dimmed, still pickable. */
    muted?: boolean;
}

const groupLabel = (type: string) => (type === "bundle" ? "Bundles" : kindPlural(type));

/**
 * Catalogue entries as picker items. `by` picks the id the caller's API wants:
 * `first` is a variant id that stands for its group, `key` is `g12`/`c34`
 * (and `b5` for bundles).
 */
export function useCosmeticItems<B extends "first" | "key">(
    by: B,
    { bundles = false }: { bundles?: boolean } = {},
): { items: PickerItem<B extends "first" ? number : string>[]; isPending: boolean; error: unknown } {
    const catalog = useCatalog();
    const items = useMemo(() => {
        const units = cosmeticUnits(catalog.data).map((unit) => ({
            id: by === "first" ? unit.first.id : unit.key,
            name: unit.name,
            type: unit.type,
            cover: unit.cover_url,
            preview: unit.preview_url,
            hint: [
                unit.variants.length > 1 ? `${unit.variants.length} variants` : null,
                unit.store_product_id ? null : "not sold",
                unit.enabled ? null : "disabled",
            ]
                .filter(Boolean)
                .join(" · "),
            muted: !unit.enabled,
        }));
        const bundleItems =
            bundles && by === "key"
                ? (catalog.data?.bundles ?? []).map((bundle) => ({
                      id: `b${bundle.id}`,
                      name: bundle.name,
                      type: "bundle",
                      cover: bundle.cover_url,
                      hint: `${bundle.cosmetic_ids.length} items`,
                      muted: !bundle.enabled,
                  }))
                : [];
        return [...units, ...bundleItems];
    }, [catalog.data, by, bundles]);
    return { items: items as never, isPending: catalog.isPending, error: catalog.error };
}

/**
 * A compact summary of what's picked that opens a full picker: a searchable
 * grid grouped by kind, with previews. Shift-click picks a range.
 */
export function CosmeticPicker<K extends string | number>({
    items,
    value,
    onChange,
    multiple = true,
    title = multiple ? "Choose cosmetics" : "Choose a cosmetic",
    description,
    max,
    placeholder = multiple ? "No cosmetics chosen" : "No cosmetic chosen",
    invalid,
}: {
    items: PickerItem<K>[];
    value: K[];
    onChange: (next: K[]) => void;
    multiple?: boolean;
    title?: string;
    description?: ReactNode;
    max?: number;
    placeholder?: string;
    invalid?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const byId = new Map(items.map((item) => [item.id, item]));
    const picked = value.map((id) => byId.get(id) ?? { id, name: `#${id}`, type: "" });
    const shown = picked.slice(0, 8);

    return (
        <div
            className={cn(
                "flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-input p-1.5 dark:bg-input/30",
                invalid && "border-destructive",
            )}
        >
            {shown.map((item) => (
                <span key={item.id} className="flex items-center gap-1.5 rounded-md bg-muted py-0.5 pr-1 pl-0.5 text-sm">
                    <Thumb cover={item.cover} className="size-6 rounded" />
                    <span className="max-w-40 truncate">{item.name}</span>
                    <button
                        type="button"
                        onClick={() => onChange(value.filter((id) => id !== item.id))}
                        aria-label={`Remove ${item.name}`}
                        className="rounded text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                    >
                        <X className="size-3.5" />
                    </button>
                </span>
            ))}
            {picked.length > shown.length && (
                <span className="px-1 text-sm text-muted-foreground">+{picked.length - shown.length} more</span>
            )}
            {!picked.length && <span className="px-1.5 text-sm text-muted-foreground">{placeholder}</span>}
            <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={() => setOpen(true)}>
                <Plus />
                {picked.length ? "Change" : "Choose"}
            </Button>
            {open && (
                <PickerDialog
                    items={items}
                    initial={value}
                    multiple={multiple}
                    title={title}
                    description={description}
                    max={max}
                    onClose={() => setOpen(false)}
                    onDone={(next) => {
                        onChange(next);
                        setOpen(false);
                    }}
                />
            )}
        </div>
    );
}

function PickerDialog<K extends string | number>({
    items,
    initial,
    multiple,
    title,
    description,
    max,
    onClose,
    onDone,
}: {
    items: PickerItem<K>[];
    initial: K[];
    multiple: boolean;
    title: string;
    description?: ReactNode;
    max?: number;
    onClose: () => void;
    onDone: (next: K[]) => void;
}) {
    const [draft, setDraft] = useState(initial);
    const [search, setSearch] = useState("");
    const [kind, setKind] = useState<string | null>(null);
    const [onlyPicked, setOnlyPicked] = useState(false);
    const anchor = useRef<K | null>(null);

    const needle = search.trim().toLowerCase();
    const matching = items.filter(
        (item) =>
            (!needle || `${item.name} ${item.type} ${item.id}`.toLowerCase().includes(needle)) &&
            (!onlyPicked || draft.includes(item.id)),
    );
    const kinds = groupByKind(matching);
    const sections = kind ? kinds.filter((group) => group.type === kind) : kinds;
    // The range a shift-click covers runs in on-screen order.
    const order = sections.flatMap((section) => section.items.map((item) => item.id));
    const over = max !== undefined && draft.length > max;

    const pick = (id: K, shift: boolean) => {
        if (!multiple) return onDone([id]);
        setDraft(toggleRange(order, draft, id, shift, anchor.current));
        anchor.current = id;
    };

    return (
        <Dialog open onOpenChange={(next) => !next && onClose()}>
            <DialogContent className="flex h-[min(52rem,90vh)] flex-col gap-0 p-0 sm:max-w-5xl">
                <DialogHeader className="border-b p-4">
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>
                        {description ??
                            (multiple ? "Click to pick, shift-click to pick everything in between." : "Click one to pick it.")}
                    </DialogDescription>
                    <div className="mt-2 flex flex-col gap-2">
                        <div className="relative">
                            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                            <input
                                type="search"
                                autoFocus
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder={`Search ${items.length} items…`}
                                aria-label="Search"
                                className="h-9 w-full rounded-lg border border-input bg-transparent pr-3 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                            />
                        </div>
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kind">
                            <Chip active={kind === null} onClick={() => setKind(null)}>
                                All <Count>{matching.length}</Count>
                            </Chip>
                            {kinds.map((group) => (
                                <Chip key={group.type} active={kind === group.type} onClick={() => setKind(group.type)}>
                                    {groupLabel(group.type)} <Count>{group.items.length}</Count>
                                </Chip>
                            ))}
                            {multiple && (
                                <Chip active={onlyPicked} onClick={() => setOnlyPicked(!onlyPicked)} className="ml-auto">
                                    Picked only <Count>{draft.length}</Count>
                                </Chip>
                            )}
                        </div>
                    </div>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto p-4">
                    {!sections.length && (
                        <p className="py-12 text-center text-sm text-muted-foreground">Nothing matches.</p>
                    )}
                    {sections.map((section) => {
                        const ids = section.items.map((item) => item.id);
                        const all = ids.every((id) => draft.includes(id));
                        return (
                            <section key={section.type} className="mb-6" aria-labelledby={`picker-${section.type}`}>
                                <div className="sticky -top-4 z-10 -mx-4 mb-2 flex items-center gap-2 bg-popover/95 px-4 py-1.5 backdrop-blur">
                                    <h3 id={`picker-${section.type}`} className="text-sm font-semibold">
                                        {groupLabel(section.type)}
                                    </h3>
                                    <span className="text-xs text-muted-foreground">{section.items.length}</span>
                                    {multiple && (
                                        <button
                                            type="button"
                                            className="ml-auto text-xs text-primary hover:underline"
                                            onClick={() =>
                                                setDraft(all ? draft.filter((id) => !ids.includes(id)) : [...new Set([...draft, ...ids])])
                                            }
                                        >
                                            {all ? "Unpick all" : "Pick all"} {groupLabel(section.type).toLowerCase()}
                                        </button>
                                    )}
                                </div>
                                <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
                                    {section.items.map((item) => {
                                        const on = draft.includes(item.id);
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                role={multiple ? "checkbox" : "radio"}
                                                aria-checked={on}
                                                onClick={(event) => pick(item.id, event.shiftKey)}
                                                className={cn(
                                                    "group/tile relative flex flex-col overflow-hidden rounded-lg border bg-card text-left transition select-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                                                    on ? "border-primary ring-1 ring-primary" : "hover:border-foreground/40",
                                                    item.muted && !on && "opacity-60",
                                                )}
                                            >
                                                {item.type === "bundle" && !item.cover ? (
                                                    <div className="flex aspect-square items-center justify-center bg-muted">
                                                        <Package className="size-8 text-muted-foreground" />
                                                    </div>
                                                ) : (
                                                    <Thumb cover={item.cover} preview={item.preview} className="aspect-square size-auto w-full rounded-none" />
                                                )}
                                                <span className="truncate px-2 pt-1.5 text-sm font-medium">{item.name}</span>
                                                <span className="h-5 truncate px-2 pb-1.5 text-xs text-muted-foreground">{item.hint}</span>
                                                <span
                                                    aria-hidden
                                                    className={cn(
                                                        "absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full border",
                                                        on ? "border-white bg-primary text-primary-foreground dark:border-primary" : "border-foreground/40 bg-background dark:bg-background/70",
                                                    )}
                                                >
                                                    {on && <Check className="size-3.5" />}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>
                        );
                    })}
                </div>

                {multiple && (
                    <DialogFooter className="items-center border-t p-4 sm:justify-between">
                        <span className={cn("text-sm", over ? "text-destructive" : "text-muted-foreground")} aria-live="polite">
                            {draft.length} picked{max !== undefined && ` (up to ${max})`}
                        </span>
                        <div className="flex gap-2">
                            <Button type="button" variant="ghost" onClick={() => setDraft([])} disabled={!draft.length}>
                                Clear
                            </Button>
                            <Button type="button" variant="outline" onClick={onClose}>
                                Cancel
                            </Button>
                            <Button type="button" onClick={() => onDone(draft)} disabled={over}>
                                Done
                            </Button>
                        </div>
                    </DialogFooter>
                )}
            </DialogContent>
        </Dialog>
    );
}

function Chip({
    active,
    className,
    children,
    ...props
}: { active: boolean } & React.ComponentProps<"button">) {
    return (
        <button
            type="button"
            aria-pressed={active}
            className={cn(
                "flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                active ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:text-foreground",
                className,
            )}
            {...props}
        >
            {children}
        </button>
    );
}

function Count({ children }: { children: ReactNode }) {
    return <span className="text-muted-foreground tabular-nums">{children}</span>;
}

export { Chip, Count };
