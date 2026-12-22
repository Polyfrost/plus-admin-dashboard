import { buildSetCoverForm } from "@/lib/cosmetics-api";
import { useAdminMutation, type CatalogCosmetic } from "@/lib/store-api";
import { makeCoverFile } from "./autoCover";

export function useCoverUpload() {
    return useAdminMutation<{ id: number; file: File; clearPreview?: boolean }>(({ id, file, clearPreview = false }) => ({
        method: "POST",
        path: "/cosmetics/manage/set-cover",
        body: buildSetCoverForm(id, { blob: file, name: file.name }, clearPreview),
    }));
}

export const variantCoverRequest = (variant: CatalogCosmetic) => ({
    type: variant.type,
    variantKey: variant.variant_key ?? null,
    bodySlot: variant.slots?.[0] ?? null,
    slim: variant.model_variant === "slim",
});

/** Draws a variant's cover from its uploaded file and stores it. */
export function useCoverMaker() {
    const upload = useCoverUpload();

    return async (variant: CatalogCosmetic, preset: string, seconds: number | null = null, skipPlayer?: boolean): Promise<void> => {
        if (!variant.url) throw new Error("It has no file to make a cover from.");
        const file = await makeCoverFile({ source: variant.url, ...variantCoverRequest(variant), seconds, skipPlayer, preset });
        await upload.mutateAsync({ id: variant.id, file, clearPreview: true });
    };
}
