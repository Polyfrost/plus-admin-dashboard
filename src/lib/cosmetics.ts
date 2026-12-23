import type { CosmeticUnit } from "@/lib/store-api";

/**
 * Display names for every cosmetic kind, in wardrobe order: worn items head
 * to toe, then the extras, then emotes. Kinds come from `COSMETIC_TYPES` in
 * cosmetics-api; one missing here still shows, just last and unpluralised.
 */
export const KINDS = [
    { id: "cape", label: "Cape", plural: "Capes" },
    { id: "hat", label: "Hat", plural: "Hats" },
    { id: "glasses", label: "Glasses", plural: "Glasses" },
    { id: "wings", label: "Wings", plural: "Wings" },
    { id: "backpack", label: "Backpack", plural: "Backpacks" },
    { id: "shoulder", label: "Shoulder", plural: "Shoulder buddies" },
    { id: "glove", label: "Glove", plural: "Gloves" },
    { id: "boots", label: "Boots", plural: "Boots" },
    { id: "aura", label: "Aura", plural: "Auras" },
    { id: "pet", label: "Pet", plural: "Pets" },
    { id: "effect", label: "Effect", plural: "Effects" },
    { id: "nameplate", label: "Nameplate", plural: "Nameplates" },
    { id: "emote", label: "Emote", plural: "Emotes" },
] as const;

const BY_ID = new Map<string, (typeof KINDS)[number]>(KINDS.map((kind) => [kind.id, kind]));

export const kindLabel = (type: string) => BY_ID.get(type)?.label ?? type;
export const kindPlural = (type: string) => BY_ID.get(type)?.plural ?? type;
const kindRank = (type: string) => {
    const index = KINDS.findIndex((kind) => kind.id === type);
    return index < 0 ? KINDS.length : index;
};

export type SortKey = "name" | "newest" | "popular";
export const SORTS: { id: SortKey; label: string }[] = [
    { id: "name", label: "Name" },
    { id: "newest", label: "Newest" },
    { id: "popular", label: "Most owned" },
];

export function sortUnits<T extends Pick<CosmeticUnit, "name" | "created_at" | "purchase_count">>(units: T[], sort: SortKey): T[] {
    const sorted = [...units];
    if (sort === "name") sorted.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "newest") sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (sort === "popular") sorted.sort((a, b) => b.purchase_count - a.purchase_count);
    return sorted;
}

/** Splits items into kind sections in wardrobe order, keeping each section's order. */
export function groupByKind<T extends { type: string }>(items: T[]): { type: string; items: T[] }[] {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        const list = groups.get(item.type);
        if (list) list.push(item);
        else groups.set(item.type, [item]);
    }
    return [...groups.entries()]
        .sort(([a], [b]) => kindRank(a) - kindRank(b) || a.localeCompare(b))
        .map(([type, items]) => ({ type, items }));
}

/** Whether any variant has an animated preview. */
export const isAnimated = (unit: Pick<CosmeticUnit, "variants">) => unit.variants.some((variant) => variant.preview_url);

/** Every word must appear in the unit's name, kind, variant labels or ids. */
export function matchesSearch(unit: CosmeticUnit, needle: string): boolean {
    if (!needle) return true;
    const haystack = [unit.name, unit.type, ...unit.variants.flatMap((v) => [String(v.id), v.variant_name ?? ""])]
        .join(" ")
        .toLowerCase();
    return needle
        .toLowerCase()
        .split(/\s+/)
        .every((word) => haystack.includes(word));
}
