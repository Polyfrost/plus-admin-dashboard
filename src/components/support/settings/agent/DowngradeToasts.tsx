import { Link } from "@tanstack/react-router";
import { ArrowDown } from "lucide-react";
import { toast } from "sonner";
import { MODE_LABELS, categoryLabel } from "@/lib/support/copy";
import { useSupportAccess } from "@/lib/support/access";
import { useStreamEvent } from "@/lib/support/events";
import type { AgentMode } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { CATEGORY_NAMES, METRIC_LABELS } from "@/components/support/settings/agent/ui";

const ALERT_KIND = "agent_auto_downgrade";

function share(value: unknown): number | null {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    return Math.round((value > 1 ? value : value * 100) * 10) / 10;
}

function DowngradeToast({ id, title, text }: { id: string | number; title: string; text: string }) {
    return (
        <div className="flex w-[356px] items-start gap-2.5 rounded-lg border bg-popover px-4 py-3.5 text-[13px] text-popover-foreground shadow-lg">
            <ArrowDown className="mt-px size-4 shrink-0 text-destructive" />
            <div className="min-w-0 grow">
                <div className="font-medium">{title}</div>
                <div className="mt-0.5 text-muted-foreground">{text}</div>
            </div>
            <div className="ml-auto flex self-center">
                <Button variant="outline" size="sm" asChild>
                    <Link to="/support/tickets" search={{ tab: "review" } as never} onClick={() => toast.dismiss(id)}>
                        Review
                    </Link>
                </Button>
            </div>
        </div>
    );
}

const LIMITS: Record<string, number> = { thumbs_down: 0.1, flags: 0.02 };

type Drop = { category: string | null; to: AgentMode; metric: string | null; value: number | null; limit: number | null };

function drops(info: Record<string, unknown>): Drop[] {
    const rows = Array.isArray(info.categories) ? (info.categories as unknown[]) : [info];
    return rows
        .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
        .map((row) => {
            const metric = typeof row.reason === "string" ? row.reason : typeof row.metric === "string" ? row.metric : null;
            const value = row.value ?? (metric ? row[metric] : undefined);
            const limit = row.limit ?? (metric === "reopens" ? row.staff_reopens : metric ? LIMITS[metric] : undefined);
            return {
                category: typeof row.category === "string" ? row.category : null,
                to: typeof row.to === "string" && row.to in MODE_LABELS ? (row.to as AgentMode) : "draft",
                metric,
                value: share(value),
                limit: share(limit),
            };
        });
}

export function DowngradeToasts() {
    const access = useSupportAccess();
    useStreamEvent((event, data) => {
        if (!access.admin || event !== "feed_upsert" || data.kind !== "alert") return;
        const alert = data.alert as { id?: unknown; kind?: unknown; data?: Record<string, unknown> } | undefined;
        if (!alert || alert.kind !== ALERT_KIND || typeof alert.id !== "string") return;
        const alertId = alert.id;
        drops(alert.data ?? {}).forEach((drop, index) => {
            const name = drop.category ? (CATEGORY_NAMES[drop.category] ?? categoryLabel(drop.category)) : "A category";
            const metric = drop.metric ? (METRIC_LABELS[drop.metric] ?? drop.metric.replace(/_/g, " ")) : null;
            const why =
                metric && drop.value !== null ? `${metric} ${drop.value}% over 24 h${drop.limit !== null ? `, limit ${drop.limit}%` : ""}. ` : "";
            const id = index === 0 ? alertId : `${alertId}:${index}`;
            toast.custom(
                () => (
                    <DowngradeToast
                        id={id}
                        title={`${name} dropped to ${MODE_LABELS[drop.to].toLowerCase()}`}
                        text={`${why}Turn send back on when the cause is fixed.`}
                    />
                ),
                { id, duration: 30_000 },
            );
        });
    });
    return null;
}
