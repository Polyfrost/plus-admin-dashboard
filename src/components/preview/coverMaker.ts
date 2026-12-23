import { buildSetCoverForm } from "@/lib/cosmetics-api";
import type { QueryKey } from "@tanstack/react-query";
import { useAdminMutation, type CatalogCosmetic } from "@/lib/store-api";
import { makeRenders, type PreviewView } from "./autoCover";

export function useCoverUpload(invalidate?: QueryKey) {
    return useAdminMutation<{ id: number; file?: File | null; preview?: File | null; clearPreview?: boolean }>(
        ({ id, file, preview, clearPreview = false }) => ({
            method: "POST",
            path: "/cosmetics/manage/set-cover",
            body: buildSetCoverForm(id, file ? { blob: file, name: file.name } : null, clearPreview, preview ? { blob: preview, name: preview.name } : null),
        }),
        invalidate,
    );
}

export const variantCoverRequest = (variant: CatalogCosmetic) => ({
    type: variant.type,
    variantKey: variant.variant_key ?? null,
    bodySlot: variant.slots?.[0] ?? null,
    slim: variant.model_variant === "slim",
});

export interface MakeOptions {
    preset: string;
    /** Draws from exactly this view instead of the preset. */
    view?: PreviewView;
    seconds?: number | null;
    skipPlayer?: boolean;
    parts?: "both" | "cover" | "preview";
    signal?: AbortSignal;
}

/** Draws a variant's cover and animated preview from its uploaded file and stores them. Says whether it moves. */
export function useCoverMaker(invalidate?: QueryKey) {
    const upload = useCoverUpload(invalidate);

    return async (variant: CatalogCosmetic, { view, parts = "both", ...options }: MakeOptions): Promise<{ animated: boolean }> => {
        if (!variant.url) throw new Error("It has no file to draw from.");
        const animate = parts !== "cover";
        const { cover, preview, previewError } = await makeRenders({ source: variant.url, ...variantCoverRequest(variant), ...options, ...view, animate });
        options.signal?.throwIfAborted();
        if (previewError && parts === "preview") throw new Error(previewError);
        await upload.mutateAsync({
            id: variant.id,
            file: parts === "preview" ? null : cover,
            preview,
            clearPreview: animate && !preview,
        });
        if (previewError) throw new Error(`The cover was saved without an animated preview. ${previewError}`);
        return { animated: preview !== null };
    };
}
