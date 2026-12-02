/** Shared by every analytics section. */

import type { UseQueryResult } from "@tanstack/react-query";
import { Component, type ReactNode } from "react";
import { formatNumber } from "@/lib/analytics";
import { rangeLabel } from "@/lib/analytics-range";
import type { ChartSeries, TableData } from "@/components/viz";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";

/** A figure the API may not report at all, as opposed to reporting a zero. */
export function optional(
    value: number | null | undefined,
    format: (value: number) => string = formatNumber,
): string {
    return value === null || value === undefined ? "—" : format(value);
}

/**
 * The comparison period's data, once it and the current period have both
 * settled on fresh ranges rather than holding a previous answer on screen.
 */
export function previousData<T>(
    current: UseQueryResult<unknown>,
    previous?: UseQueryResult<T>,
): T | undefined {
    if (!previous || current.isPlaceholderData || previous.isPlaceholderData) {
        return undefined;
    }
    return previous.data;
}

/** Hover text for a percent change. */
export function versusLabel(start?: string | null, end?: string | null): string {
    return `Change vs ${rangeLabel(start, end)}`;
}

/**
 * Error, pending, and loaded. `dimmed` is true while a fresh range is in
 * flight over data that is already on screen.
 */
export function SectionBody<T>({
    query,
    what,
    children,
}: {
    query: UseQueryResult<T>;
    what: string;
    children: (data: T, dimmed: boolean) => ReactNode;
}) {
    if (query.error) {
        return (
            <Alert variant="destructive">
                <CircleAlert />
                <AlertDescription>
                    Failed to load {what}: {(query.error as Error).message}
                </AlertDescription>
            </Alert>
        );
    }
    if (!query.data) {
        return (
            query.isFetching ? (
                <SectionSkeleton what={what} />
            ) : (
                <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                    Press Load to fetch {what}.
                </p>
            )
        );
    }
    return (
        // An older deployment can answer a shape this dashboard no longer
        // expects; that should cost one section, not the whole page.
        <SectionErrorBoundary what={what} resetKey={query.dataUpdatedAt}>
            <SectionContent
                data={query.data}
                dimmed={query.isFetching}
                render={children}
            />
        </SectionErrorBoundary>
    );
}

/**
 * The render prop has to run one level below the boundary — a call made while
 * building the boundary's own element throws before it can catch anything.
 */
function SectionContent<T>({
    data,
    dimmed,
    render,
}: {
    data: T;
    dimmed: boolean;
    render: (data: T, dimmed: boolean) => ReactNode;
}) {
    return <>{render(data, dimmed)}</>;
}

class SectionErrorBoundary extends Component<
    { what: string; resetKey: number; children: ReactNode },
    { error: Error | null }
> {
    state: { error: Error | null } = { error: null };

    static getDerivedStateFromError(error: Error) {
        return { error };
    }

    componentDidUpdate(previous: { resetKey: number }) {
        // A fresh answer deserves a fresh attempt at rendering it.
        if (previous.resetKey !== this.props.resetKey && this.state.error) {
            this.setState({ error: null });
        }
    }

    render() {
        if (!this.state.error) return this.props.children;
        return (
            <Alert>
                <TriangleAlert />
                <AlertDescription>
                    Could not render {this.props.what}:{" "}
                    {this.state.error.message}. This environment may be
                    running an API older than this dashboard.
                </AlertDescription>
            </Alert>
        );
    }
}

/** A chart's data as a table: one row per x value, one column per series. */
export function seriesTable(
    firstColumn: string,
    labels: string[],
    series: ChartSeries[],
    format: (value: number) => string = formatNumber,
): TableData {
    return {
        columns: [firstColumn, ...series.map((one) => one.name)],
        rows: labels.map((label, index) => [
            label,
            ...series.map((one) => {
                const value = one.values[index];
                return value === null || value === undefined
                    ? "—"
                    : format(value);
            }),
        ]),
    };
}

export const TileGrid = ({ children }: { children: ReactNode }) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {children}
    </div>
);

/** Placeholder shaped like a row of tiles over a chart. */
export function SectionSkeleton({ what }: { what: string }) {
    return (
        <div role="status" aria-busy className="flex flex-col gap-4">
            <span className="sr-only">Loading {what}…</span>
            <TileGrid>
                {[0, 1, 2, 3].map((index) => (
                    <Skeleton key={index} className="h-24 rounded-xl" />
                ))}
            </TileGrid>
            <Skeleton className="h-64 rounded-xl" />
        </div>
    );
}
