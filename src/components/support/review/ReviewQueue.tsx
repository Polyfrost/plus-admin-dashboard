import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { SupportError, query, supportKey, supportRequest, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { usePageBack, useTopBarItems } from "@/lib/support/crumbs";
import { useIsMobile } from "@/hooks/use-mobile";
import { categoryLabel } from "@/lib/support/copy";
import type { ReviewSource } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { ErrorNote, QueryState, Spinner, Tag } from "@/components/support/shared";
import { ReviewDetail } from "@/components/support/review/ReviewDetail";
import { ReviewFilterChip, type ChipOption } from "@/components/support/review/ReviewFilters";
import {
    SOURCE_LABELS,
    STATUS_LABELS,
    VERDICT_LABELS,
    resolvedText,
    facetsOf,
    reviewsOf,
    samplingOf,
    sourceText,
    sourceTone,
    type ReviewItem,
    type ReviewsResponse,
    type StatusFilter,
} from "@/components/support/review/types";

const ALL = "all";

type Facet = "category" | "persona" | "model" | "prompt_version";

const FACETS: { key: Facet; label: string }[] = [
    { key: "category", label: "Category" },
    { key: "persona", label: "Persona" },
    { key: "model", label: "Model" },
    { key: "prompt_version", label: "Prompt version" },
];

function subline(item: ReviewItem): string {
    if (item.source === "flag") {
        if (!item.note) return "No note";
        return item.created_by_name ? `${item.created_by_name}: ${item.note}` : item.note;
    }
    if (item.source === "reopen" || item.source === "thumbs_down") {
        if (item.note) return `Player: ${item.note}`;
        return item.source === "thumbs_down" ? "No comment from the player" : "The player reopened it";
    }
    const resolved = resolvedText(item);
    return resolved ? `Resolved: ${resolved}` : (item.note ?? "");
}

function facetLabel(key: Facet, value: string): string {
    return key === "category" ? categoryLabel(value) : value;
}

function sampleWhen(iso: string): string {
    return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function ReviewSamplingNote() {
    const reviews = useSupportQuery<ReviewsResponse>(["reviews", "open", "__all"], `/admin/support/reviews${query({ status: "open" })}`, {
        staleTime: 15_000,
    });
    const sampling = samplingOf(reviews.data).filter((entry) => new Date(entry.full_until).getTime() > Date.now() - 86_400_000);
    const text = sampling.length
        ? `Sampling: ${sampling.map((entry) => `${categoryLabel(entry.category)} 100% until ${sampleWhen(entry.full_until)}, its first week in send`).join(" · ")} · others 10%`
        : "Sampling: 100% for a category's first week in send, then 10%";
    return (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Info className="size-3 shrink-0" />
            {text}
        </span>
    );
}

export function ReviewQueue({ onDetail }: { onDetail?: (open: boolean) => void } = {}) {
    const access = useSupportAccess();
    const [status, setStatus] = useState<StatusFilter>("open");
    const [source, setSource] = useState<ReviewSource | typeof ALL>(ALL);
    const [facets, setFacets] = useState<Partial<Record<Facet, string>>>({});
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [showDetail, setShowDetail] = useState(false);
    const phoneDetail = useIsMobile() && showDetail;
    usePageBack(phoneDetail ? () => setShowDetail(false) : null);
    useTopBarItems(phoneDetail ? { live: false, status: false, search: false } : null);

    useEffect(() => {
        onDetail?.(showDetail);
        return () => onDetail?.(false);
    }, [showDetail, onDetail]);

    const session = useSession();
    const reviews = useInfiniteQuery<ReviewsResponse, Error, InfiniteData<ReviewsResponse>, QueryKey, string | null>({
        queryKey: supportKey(session.env, "reviews", "pages", status, source === ALL ? "__all" : source),
        queryFn: ({ pageParam }) =>
            supportRequest<ReviewsResponse>(
                session,
                "GET",
                `/admin/support/reviews${query({
                    status: status === "all" ? undefined : status,
                    source: source === ALL ? undefined : source,
                    cursor: pageParam ?? undefined,
                })}`,
            ),
        initialPageParam: null,
        getNextPageParam: (last) => (Array.isArray(last) ? null : (last.next_cursor ?? null)),
        enabled: true,
        staleTime: 15_000,
        retry: (count, error) => !(error instanceof SupportError && error.status < 500) && count < 2,
    });
    const all = useMemo(() => {
        const seen = new Set<string>();
        return (reviews.data?.pages ?? []).flatMap(reviewsOf).filter((item) => {
            if (seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
        });
    }, [reviews.data]);
    const filtered = FACETS.some(({ key }) => !!facets[key]);
    const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = reviews;
    useEffect(() => {
        if (filtered && hasNextPage && !isFetching && !isFetchNextPageError) void fetchNextPage();
    }, [filtered, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);
    const items = all.filter((item) => FACETS.every(({ key }) => !facets[key] || item[key] === facets[key]));
    const selected = items.find((item) => item.id === selectedId) ?? items[0] ?? null;

    const facetValues = facetsOf(reviews.data?.pages[0]);
    const options = useMemo(() => {
        const result = {} as Record<Facet, ChipOption[]>;
        for (const { key } of FACETS) {
            result[key] = (facetValues?.[key] ?? []).map((value) => ({ value, label: facetLabel(key, value) }));
        }
        return result;
    }, [facetValues]);

    const next = () => {
        if (!selected) return;
        const waiting = items
            .filter((item) => item.id !== selected.id && (status !== "open" || !item.verdict))
            .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        const following = waiting[0] ?? null;
        setSelectedId(following?.id ?? null);
        if (!following) setShowDetail(false);
    };

    const sourceOptions: ChipOption[] = [
        { value: ALL, label: "All" },
        ...(Object.keys(SOURCE_LABELS) as ReviewSource[]).map((value) => ({ value, label: SOURCE_LABELS[value] })),
    ];
    const statusOptions: ChipOption[] = (Object.keys(STATUS_LABELS) as StatusFilter[]).map((value) => ({ value, label: STATUS_LABELS[value] }));

    return (
        <div className="flex flex-col gap-4">
            <div className={cn("flex flex-wrap items-center gap-2", showDetail && "max-md:hidden")}>
                <ReviewFilterChip
                    label="Source"
                    always
                    value={source}
                    options={sourceOptions}
                    onChange={(value) => setSource(value as ReviewSource | typeof ALL)}
                    onClear={() => setSource(ALL)}
                />
                {FACETS.map(({ key, label }) => (
                    <ReviewFilterChip
                        key={key}
                        label={label}
                        value={facets[key]}
                        options={options[key]}
                        onChange={(value) => setFacets({ ...facets, [key]: value })}
                        onClear={() => setFacets({ ...facets, [key]: undefined })}
                    />
                ))}
                <ReviewFilterChip
                    label="Status"
                    always
                    value={status}
                    options={statusOptions}
                    onChange={(value) => setStatus(value as StatusFilter)}
                    onClear={() => setStatus("all")}
                />
            </div>
            <QueryState
                query={{ isPending: reviews.isPending, error: isFetchNextPageError ? null : reviews.error, data: reviews.data }}
                what="The review queue"
                isEmpty={items.length === 0}
                empty={
                    status === "open" && all.length === 0
                        ? "Nothing to review. Sampled, flagged, thumbs-down and reopened tickets land here."
                        : "No reviews match these filters."
                }
                rows={5}
            >
                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[480px_minmax(0,1fr)]">
                    <ul className={cn("flex min-w-0 flex-col divide-y overflow-hidden rounded-xl border bg-card", showDetail && "hidden lg:flex")}>
                        {items.map((item) => (
                            <li key={item.id}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedId(item.id);
                                        setShowDetail(true);
                                    }}
                                    aria-current={selected?.id === item.id ? "true" : undefined}
                                    className={cn(
                                        "flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                                        selected?.id === item.id && "bg-primary/9 hover:bg-primary/9",
                                    )}
                                >
                                    <Tag tone={sourceTone(item)} square>
                                        {sourceText(item)}
                                    </Tag>
                                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                        <span className="flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px]">
                                            <span className="font-medium tabular-nums">{item.number ? `#${item.number}` : "Ticket"}</span>
                                            {item.category && <span className="truncate text-muted-foreground">{categoryLabel(item.category)}</span>}
                                            <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                                                {item.verdict
                                                    ? VERDICT_LABELS[item.verdict]
                                                    : [item.persona, item.model, item.prompt_version].filter(Boolean).join(" · ")}
                                            </span>
                                        </span>
                                        <span className="truncate text-xs text-muted-foreground">{subline(item)}</span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    {selected && (
                        <div className={cn("min-w-0", !showDetail && "hidden lg:block")}>
                            <ReviewDetail item={selected} canReview={access.manage} onNext={next} onBack={() => setShowDetail(false)} />
                        </div>
                    )}
                </div>
            </QueryState>
            {reviews.hasNextPage && (
                <div className={cn("flex justify-center", showDetail && "max-lg:hidden")}>
                    <Button variant="outline" size="sm" disabled={reviews.isFetchingNextPage} onClick={() => void reviews.fetchNextPage()}>
                        {reviews.isFetchingNextPage && <Spinner />}
                        Load more
                    </Button>
                </div>
            )}
            {reviews.isFetchNextPageError && <ErrorNote error={reviews.error} />}
        </div>
    );
}
