import { Pin } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tag, type TagTone } from "@/components/support/shared";
import { GUESS_HINT } from "@/components/issues/drawer/text";
import type { Band, DataLossKind, IssueKind, IssueRow, PrState, Severity, ValueOrigin } from "@/lib/issues-api";

export const BAND_LABELS: Record<Band, string> = { p0: "P0", p1: "P1", p2: "P2", p3: "P3" };

export const UNSCORED = "—";

const BAND_TONES: Record<Band, TagTone> = { p0: "red", p1: "amber", p2: "blue", p3: "gray" };

export const SEVERITY_LABELS: Record<Severity, string> = {
    game_breaking: "Game breaking",
    experience_breaking: "Experience breaking",
    minor: "Minor",
    unknown: "Unknown",
};

export const DATA_LOSS_LABELS: Record<DataLossKind, string> = {
    worlds: "worlds",
    purchases: "purchases and cosmetics",
    configs: "configs",
};

export const KIND_LABELS: Record<IssueKind, string> = { crash: "Crash", bug: "Bug", other: "Other" };

export const PR_LABELS: Record<PrState, string> = { open: "Open PR", draft: "Draft PR", merged: "Merged", closed: "PR closed" };

export const ORIGIN_LABELS: Record<ValueOrigin, string> = {
    guess: "Guess",
    override: "Set by hand",
    label: "From a label",
    template: "From the support form",
    steps_section: "From steps in the description",
    release_window: "From a release",
    after_fix: "Reports after the fix",
    none: "Not set",
};

export const SORT_LABELS = {
    score: "Score",
    newest: "Newest",
    last_activity: "Last activity",
    oldest: "Oldest",
} as const;

export function issueRef(issue: Pick<IssueRow, "repo" | "number">): string {
    const name = issue.repo.split("/").pop() ?? issue.repo;
    return `${name}#${issue.number}`;
}

export function BandChip({
    band,
    pinned,
    manual,
    muted,
    className,
    title,
}: {
    band: Band | null;
    pinned?: boolean;
    manual?: boolean;
    muted?: boolean;
    className?: string;
    title?: string;
}) {
    if (!band) {
        return (
            <Tag
                square
                tone="gray"
                icon={pinned ? <Pin /> : undefined}
                title={[title ?? (pinned ? "Pinned" : null), "Not scored yet"].filter(Boolean).join(" · ")}
                className={className}
            >
                {UNSCORED}
            </Tag>
        );
    }
    return (
        <Tag
            square
            tone={muted ? "gray" : BAND_TONES[band]}
            icon={pinned ? <Pin /> : undefined}
            title={title ?? ([pinned ? "Pinned" : null, manual ? "Set by hand" : null].filter(Boolean).join(" · ") || undefined)}
            className={className}
        >
            {BAND_LABELS[band]}
            {manual ? "*" : ""}
        </Tag>
    );
}

export function DataLossChip({ kinds, className }: { kinds: DataLossKind[]; className?: string }) {
    if (!kinds.length) return null;
    return (
        <Tag tone="red" className={className}>
            Data loss: {kinds.map((kind) => DATA_LOSS_LABELS[kind]).join(", ")}
        </Tag>
    );
}

export function GuessTag({ reason, className }: { reason?: string | null; className?: string }) {
    const detail = reason?.trim();
    return (
        <span title={detail ? `${GUESS_HINT}\n\n${detail}` : GUESS_HINT} className="inline-flex shrink-0 cursor-help">
            <Tag tone="outline" square className={className}>
                Guess
            </Tag>
        </span>
    );
}

export function AiSummaryTag({ className }: { className?: string }) {
    return (
        <Tag tone="violet" square className={cn("h-4 px-1 text-[11px]", className)}>
            AI summary
        </Tag>
    );
}
