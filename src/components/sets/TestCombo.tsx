import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import { apiFetch, useSession } from "@/lib/session";
import { Badge, ErrorBanner, inputClass } from "@/components/store/shared";
import { CosmeticPicker } from "@/components/cosmetics/CosmeticPicker";
import { useVariantItems } from "@/components/sets/RequirementEditor";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
    MAX_ACTIVE_BONUSES,
    MAX_PREVIEW_ITEMS,
    comboForSet,
    cosmeticLabel,
    previewBonuses,
    type BonusRef,
    type CatalogWithKeys,
    type SetInfo,
} from "@/lib/sets-api";

export function TestCombo({ sets, catalog }: { sets: SetInfo[]; catalog: CatalogWithKeys | undefined }) {
    const session = useSession();
    const [selected, setSelected] = useState<number[]>([]);
    const [fillError, setFillError] = useState<string | null>(null);
    const [tested, setTested] = useState<{ ids: number[]; bonuses: BonusRef[] } | null>(null);

    const test = useMutation({
        mutationFn: (ids: number[]) => previewBonuses((path, init) => apiFetch(session, path, init), ids),
        onSuccess: (bonuses, ids) => setTested({ ids, bonuses }),
    });

    const items = useVariantItems(catalog);
    const setName = (id: number) => sets.find((set) => set.id === id)?.name ?? `Set #${id}`;

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
                <select
                    value=""
                    onChange={(event) => {
                        const set = sets.find((item) => item.id === Number(event.target.value));
                        if (!set) return;
                        const combo = comboForSet(set, catalog);
                        if (combo.ok) {
                            setSelected(combo.ids);
                            setFillError(null);
                        } else {
                            setFillError(`Couldn't fill from ${set.name}. ${combo.error}`);
                        }
                    }}
                    className={cn(inputClass, "w-auto")}
                    aria-label="Fill from a set"
                >
                    <option value="">Fill from a set…</option>
                    {sets.map((set) => (
                        <option key={set.id} value={set.id}>
                            {set.name}
                        </option>
                    ))}
                </select>
                <Button
                    type="button"
                    variant="ghost"
                    disabled={!selected.length}
                    onClick={() => {
                        setSelected([]);
                        setFillError(null);
                    }}
                >
                    Clear
                </Button>
            </div>
            <CosmeticPicker
                items={items}
                value={selected}
                onChange={(next) => {
                    setFillError(null);
                    setSelected(next);
                }}
                max={MAX_PREVIEW_ITEMS}
                title="Cosmetics to test"
                description="Each variant is listed on its own. They have to fit one per slot."
                placeholder="No cosmetics chosen"
            />
            {fillError && <p className="text-sm text-amber-400">{fillError}</p>}
            <Button type="button" className="w-fit" disabled={!selected.length || test.isPending} onClick={() => test.mutate(selected)}>
                <FlaskConical />
                {test.isPending ? "Testing…" : "Test"}
            </Button>
            <ErrorBanner error={test.error} />
            {tested && (
                <div className="flex flex-col gap-2 rounded-xl border bg-muted/40 p-3 text-sm" aria-live="polite">
                    <div className="text-muted-foreground">
                        {tested.ids.map((id) => cosmeticLabel(catalog, id)).join(", ")}
                    </div>
                    {tested.bonuses.length ? (
                        <ul className="flex flex-col gap-1">
                            {tested.bonuses.map((bonus, index) => (
                                <li key={bonus.id} className="flex items-center gap-2">
                                    <Badge tone="green">{index + 1}</Badge>
                                    {setName(bonus.id)}
                                    {!bonus.url && <Badge tone="amber">no effect</Badge>}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p>No set fires with these.</p>
                    )}
                    {tested.bonuses.length >= MAX_ACTIVE_BONUSES && (
                        <p className="text-xs text-muted-foreground">
                            Only {MAX_ACTIVE_BONUSES} sets apply at once, so others may match too.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
