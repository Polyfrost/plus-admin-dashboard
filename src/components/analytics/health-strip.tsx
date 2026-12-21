import type { UseQueryResult } from "@tanstack/react-query";
import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import {
    formatDateTime,
    formatDayLabel,
    formatNumber,
    type HealthResponse,
    type RealtimeResponse,
} from "@/lib/analytics";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip";

export function HealthStrip({
    query,
    realtime,
}: {
    query: UseQueryResult<HealthResponse>;
    realtime: UseQueryResult<RealtimeResponse>;
}) {
    if (query.error) {
        return (
            <Alert variant="destructive">
                <CircleX />
                <AlertDescription>
                    Failed to load rollup health:{" "}
                    {(query.error as Error).message}
                </AlertDescription>
            </Alert>
        );
    }
    const data = query.data;
    if (!data) {
        return query.isFetching ? <Skeleton className="h-14 rounded-xl" /> : null;
    }

    const age = data.watermark_age_days ?? null;
    const status = data.last_error
        ? {
              icon: <CircleX size={16} />,
              label: "Rollup failing",
              color: "text-destructive",
          }
        : age !== null && age > 4
          ? {
                icon: <TriangleAlert size={16} />,
                label: "Rollup behind",
                color: "text-amber-500",
            }
          : {
                icon: <CircleCheck size={16} />,
                label: "Rollup healthy",
                color: "text-emerald-500",
            };

    return (
        <Card size="sm" className="gap-2 px-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                {/* Status is icon + label, never colour alone. */}
                <span
                    className={`flex items-center gap-2 font-semibold ${status.color}`}
                >
                    {status.icon}
                    {status.label}
                </span>
                {realtime.data?.players !== undefined && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <span tabIndex={0} className="rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
                                <Fact
                                    label="Online now"
                                    value={`${formatNumber(realtime.data.players)} players`}
                                />
                            </span>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs">
                            Players in game right now, each counted once, the
                            same way peak concurrent is counted. Refreshes every
                            15s.
                        </TooltipContent>
                    </Tooltip>
                )}
                {realtime.data && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <span tabIndex={0} className="rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
                                <Fact
                                    label="Live"
                                    value={`${formatNumber(realtime.data.game)} in game · ${formatNumber(realtime.data.other)} other`}
                                />
                            </span>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs">
                            Websockets open right now on the instance that
                            answered. Refreshes every 15s and resets when the
                            backend restarts.
                        </TooltipContent>
                    </Tooltip>
                )}
                <Fact
                    label="Rolled up days"
                    value={formatNumber(data.rolled_up_days)}
                />
                <Fact
                    label="Finalized through"
                    value={
                        data.finalized_through
                            ? formatDayLabel(data.finalized_through)
                            : "—"
                    }
                />
                <Fact
                    label="Watermark age"
                    value={age === null ? "—" : `${age} d`}
                />
                <Fact
                    label="Last run"
                    value={
                        data.last_run_at
                            ? formatDateTime(data.last_run_at)
                            : "never"
                    }
                />
                <Fact
                    label="Duration"
                    value={
                        data.last_run_ms === null ||
                        data.last_run_ms === undefined
                            ? "—"
                            : `${formatNumber(data.last_run_ms)} ms`
                    }
                />
            </div>
            {data.last_error && (
                <pre className="overflow-x-auto rounded-lg bg-destructive/10 px-3 py-2 font-mono text-xs whitespace-pre-wrap text-destructive">
                    {data.last_error}
                </pre>
            )}
        </Card>
    );
}

function Fact({ label, value }: { label: string; value: string }) {
    return (
        <span className="flex items-baseline gap-2">
            <span className="text-muted-foreground">{label}</span>
            <span className="tabular-nums">{value}</span>
        </span>
    );
}
