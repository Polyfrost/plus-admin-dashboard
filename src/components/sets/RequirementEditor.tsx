import { useMemo } from "react";
import { X } from "lucide-react";
import { inputClass } from "@/components/store/shared";
import { CosmeticPicker, type PickerItem } from "@/components/cosmetics/CosmeticPicker";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { cosmeticLabel, hiddenNote, variantKeys, type CatalogWithKeys, type RequirementDraft } from "@/lib/sets-api";

const KINDS: { value: RequirementDraft["kind"]; label: string }[] = [
    { value: "cosmetic", label: "One cosmetic" },
    { value: "group", label: "Any variant of a group" },
    { value: "variant", label: "One variant of a group" },
];

function switchKind(current: RequirementDraft, kind: RequirementDraft["kind"]): RequirementDraft {
    const groupId = current.kind === "cosmetic" ? null : current.groupId;
    if (kind === "cosmetic") return { kind, cosmeticId: null };
    if (kind === "group") return { kind, groupId };
    return { kind, groupId, variantKey: current.kind === "variant" ? current.variantKey : "" };
}

/** Every cosmetic, each variant on its own: sets and combos ask for exact ids. */
export function useVariantItems(catalog: CatalogWithKeys | undefined): PickerItem<number>[] {
    return useMemo(
        () =>
            (catalog?.cosmetics ?? []).map((cosmetic) => {
                const note = hiddenNote(catalog, cosmetic);
                return {
                    id: cosmetic.id,
                    name: cosmeticLabel(catalog, cosmetic.id),
                    type: cosmetic.type,
                    cover: cosmetic.cover_url,
                    preview: cosmetic.preview_url,
                    hint: [`#${cosmetic.id}`, note].filter(Boolean).join(" · "),
                    muted: note !== null,
                };
            }),
        [catalog],
    );
}

function useGroupItems(catalog: CatalogWithKeys | undefined): PickerItem<number>[] {
    return useMemo(
        () =>
            (catalog?.groups ?? []).map((group) => {
                const variants = (catalog?.cosmetics ?? []).filter((cosmetic) => cosmetic.group_id === group.id);
                return {
                    id: group.id,
                    name: group.name,
                    type: group.type,
                    cover: variants.find((variant) => variant.cover_url)?.cover_url,
                    hint: [`${variants.length} variant${variants.length === 1 ? "" : "s"}`, `#${group.id}`, group.enabled ? null : "hidden"]
                        .filter(Boolean)
                        .join(" · "),
                    muted: !group.enabled,
                };
            }),
        [catalog],
    );
}

export function RequirementEditor({
    index,
    value,
    catalog,
    invalid = false,
    onChange,
    onRemove,
}: {
    index: number;
    value: RequirementDraft;
    catalog: CatalogWithKeys | undefined;
    invalid?: boolean;
    onChange: (next: RequirementDraft) => void;
    onRemove?: () => void;
}) {
    const cosmetics = useVariantItems(catalog);
    const groups = useGroupItems(catalog);
    const keys = value.kind === "variant" ? variantKeys(catalog, value.groupId) : [];
    const listId = `set-variant-keys-${index}`;
    const label = `Requirement ${index + 1}`;

    return (
        <div role="group" aria-label={label} className="flex flex-col gap-2 rounded-xl border p-3">
            <div className="flex items-center gap-2">
                <span className="text-sm font-medium">{label}</span>
                <select
                    value={value.kind}
                    onChange={(event) => onChange(switchKind(value, event.target.value as RequirementDraft["kind"]))}
                    className={cn(inputClass, "w-auto")}
                    aria-label={`${label} kind`}
                >
                    {KINDS.map((kind) => (
                        <option key={kind.value} value={kind.value}>
                            {kind.label}
                        </option>
                    ))}
                </select>
                {onRemove && (
                    <Button type="button" variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Remove ${label.toLowerCase()}`} className="ml-auto">
                        <X />
                    </Button>
                )}
            </div>

            {value.kind === "cosmetic" ? (
                <CosmeticPicker
                    items={cosmetics}
                    value={value.cosmeticId == null ? [] : [value.cosmeticId]}
                    onChange={(next) => onChange({ kind: "cosmetic", cosmeticId: next[0] ?? null })}
                    multiple={false}
                    title={`${label}: choose a cosmetic`}
                    description="Each variant is listed on its own. To accept any variant of a group, change the kind."
                    invalid={invalid && value.cosmeticId == null}
                />
            ) : (
                <CosmeticPicker
                    items={groups}
                    value={value.groupId == null ? [] : [value.groupId]}
                    onChange={(next) => onChange({ ...value, groupId: next[0] ?? null })}
                    multiple={false}
                    title={`${label}: choose a group`}
                    placeholder="No group chosen"
                    invalid={invalid && value.groupId == null}
                />
            )}

            {value.kind === "variant" && (
                <>
                    <input
                        value={value.variantKey}
                        onChange={(event) => onChange({ ...value, variantKey: event.target.value })}
                        placeholder="Variant key, e.g. red"
                        maxLength={64}
                        list={keys.length ? listId : undefined}
                        className={cn(inputClass, "max-w-60 font-mono")}
                        aria-label={`${label} variant key`}
                    />
                    {keys.length > 0 && (
                        <datalist id={listId}>
                            {keys.map((key) => (
                                <option key={key} value={key} />
                            ))}
                        </datalist>
                    )}
                </>
            )}
        </div>
    );
}
