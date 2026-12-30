import { resolutionLabel } from "@/lib/support/copy";
import type { FlagKind, Review, ReviewSource, ReviewVerdict } from "@/lib/support/types";

export type ReviewItem = Review & {
    category?: string | null;
    subject?: string | null;
    persona?: string | null;
    arm?: string | null;
    model?: string | null;
    prompt_version?: string | null;
    resolution?: string | null;
    resolution_detail?: string | null;
    rating?: number | null;
    created_by_name?: string | null;
    reviewed_by_name?: string | null;
};

export interface ReviewSampling {
    category: string;
    full_until: string;
}

export type ReviewsResponse =
    | ReviewItem[]
    | {
          items?: ReviewItem[];
          reviews?: ReviewItem[];
          total?: number;
          next_cursor?: string | null;
          sampling?: ReviewSampling[];
          facets?: ReviewFacets;
      };

export interface ReviewFacets {
    category: string[];
    persona: string[];
    model: string[];
    prompt_version: string[];
}

export function reviewsOf(data: ReviewsResponse | undefined): ReviewItem[] {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return data.items ?? data.reviews ?? [];
}

export function reviewCount(data: ReviewsResponse | undefined): number {
    if (!data) return 0;
    if (!Array.isArray(data) && typeof data.total === "number") return data.total;
    return reviewsOf(data).length;
}

export function samplingOf(data: ReviewsResponse | undefined): ReviewSampling[] {
    if (!data || Array.isArray(data)) return [];
    return data.sampling ?? [];
}

export function facetsOf(data: ReviewsResponse | undefined): ReviewFacets | undefined {
    if (!data || Array.isArray(data)) return undefined;
    return data.facets;
}

export type StatusFilter = "open" | "reviewed" | "all";

export const STATUS_LABELS: Record<StatusFilter, string> = {
    open: "Not reviewed",
    reviewed: "Reviewed",
    all: "All",
};

export const SOURCE_LABELS: Record<ReviewSource, string> = {
    sample: "Sample",
    flag: "Flagged",
    thumbs_down: "Thumbs down",
    reopen: "Reopened",
    canary: "Canary",
};

export const FLAG_LABELS: Record<FlagKind, string> = {
    wrong: "wrong",
    tone: "tone",
    unsafe: "unsafe",
};

export const VERDICT_LABELS: Record<ReviewVerdict, string> = {
    good: "Good",
    wrong: "Wrong",
    harmful: "Harmful",
};

export const FIX_KINDS = ["Macro edit", "KB article", "Rule", "Prompt change"] as const;

export function sourceText(item: ReviewItem): string {
    if (item.source === "flag") return item.flag_kind ? `Flag: ${FLAG_LABELS[item.flag_kind]}` : "Flagged";
    return SOURCE_LABELS[item.source];
}

export function sourceTone(item: ReviewItem): "red" | "amber" | "gray" | "blue" {
    if (item.source === "flag") return "red";
    if (item.source === "sample") return "gray";
    if (item.source === "canary") return "blue";
    return "amber";
}

export function resolvedText(item: ReviewItem): string | null {
    if (!item.resolution) return null;
    const label = resolutionLabel(item.resolution);
    return item.resolution_detail ? `${label} · ${item.resolution_detail}` : label;
}

export function ratingText(item: ReviewItem): string | null {
    if (item.rating == null) return null;
    if (item.rating <= 0) return "player said thumbs down";
    return item.source === "thumbs_down" ? "player later changed it to thumbs up" : "player said thumbs up";
}

export function subline(item: ReviewItem): string {
    if (item.source === "flag") {
        if (!item.note) return "No note";
        return item.created_by_name ? `${item.created_by_name}: ${item.note}` : item.note;
    }
    if (item.source === "reopen" || item.source === "thumbs_down") {
        if (item.note) return `Player: ${item.note}`;
        if (item.source === "reopen") return "The player reopened it";
        return (item.rating ?? 0) > 0 ? "The player later changed it to thumbs up" : "No comment from the player";
    }
    const resolved = resolvedText(item);
    return resolved ? `Resolved: ${resolved}` : (item.note ?? "");
}
