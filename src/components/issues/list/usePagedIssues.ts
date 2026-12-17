import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import { SupportError, supportKey, supportRequest } from "@/lib/support/api";
import { filterQuery, useIssues, type IssueFilters, type IssuePage, type IssueRow, type IssueSort } from "@/lib/issues-api";

type ListFilters = IssueFilters & { view?: string; sort?: IssueSort };

export function usePagedIssues(filters: ListFilters, enabled = true) {
    const session = useSession();
    const first = useIssues(filters, enabled);
    const key = JSON.stringify(filters);
    const [extra, setExtra] = useState<{ key: string; cursors: string[] }>({ key, cursors: [] });
    const cursors = extra.key === key ? extra.cursors : [];
    const more = useQueries({
        queries: cursors.map((cursor) => ({
            queryKey: supportKey(session.env, "issues", "list", { ...filters, cursor }),
            queryFn: () => supportRequest<IssuePage>(session, "GET", `/admin/issues${filterQuery({ ...filters, cursor })}`),
            enabled,
            refetchInterval: 60_000,
            refetchOnWindowFocus: true,
            retry: (count: number, error: Error) => !(error instanceof SupportError && error.status < 500) && count < 2,
        })),
    });

    const pages: IssuePage[] = [];
    if (first.data) {
        pages.push(first.data);
        for (const query of more) {
            if (!query.data) break;
            pages.push(query.data);
        }
    }
    const loadedAll = pages.length === cursors.length + 1;
    const next = loadedAll ? (pages[pages.length - 1]?.next ?? null) : null;
    const failed = more.find((query) => query.error);
    const seen = new Set<string>();
    const rows: IssueRow[] = [];
    for (const page of pages) {
        for (const row of page.items) {
            if (seen.has(row.id)) continue;
            seen.add(row.id);
            rows.push(row);
        }
    }

    return {
        rows,
        isPending: first.isPending,
        error: first.error,
        dataUpdatedAt: first.dataUpdatedAt,
        hasNextPage: !!next,
        nextCursor: next,
        isFetchingNextPage: !loadedAll && !failed,
        nextPageError: failed?.error ?? null,
        isRetryingNextPage: !!failed?.isFetching,
        retryNextPage: () => {
            if (failed && !failed.isFetching) void failed.refetch();
        },
        fetchNextPage: () => {
            if (!next) return;
            setExtra({ key, cursors: [...cursors, next] });
        },
        isRefetching: first.isFetching,
        refetch: () => first.refetch(),
    };
}
