import type { BreakdownEntry } from "@/lib/issues-api";
import { cn } from "@/lib/utils";
import { points, readable } from "@/components/issues/drawer/text";

const SIGNAL_LABELS: Record<string, string> = {
    severity: "Severity",
    data_loss: "Data loss",
    kind: "Kind",
    players: "Players",
    tickets_7d: "Tickets, last 7 days",
    trend: "Trend",
    incident: "Incident",
    reach: "Reach",
    repro: "Repro steps",
    regression: "Regression",
    age: "Age",
    idle: "Idle",
    floor: "Floor",
};

function signalLabel(signal: string): string {
    return SIGNAL_LABELS[signal] ?? readable(signal.replace(/_/g, " "));
}

function isCapped(entry: BreakdownEntry): boolean {
    if (entry.capped !== undefined) return entry.capped;
    return typeof entry.cap === "number" && entry.cap > 0 && entry.points >= entry.cap;
}

function weightTitle(entry: BreakdownEntry): string | undefined {
    const parts = [
        typeof entry.weight === "number" ? `Weight ${points(entry.weight)}` : null,
        typeof entry.cap === "number" ? `cap ${points(entry.cap)}` : null,
    ].filter(Boolean);
    return parts.length ? parts.join(", ") : undefined;
}

export function BreakdownTable({ entries, score, compact = false }: { entries: BreakdownEntry[]; score: number; compact?: boolean }) {
    const total = Math.round(entries.reduce((sum, entry) => sum + Math.round(entry.points * 10) / 10, 0) * 10) / 10;
    const off = Math.abs(total - score) > 0.05;
    const pad = compact ? "px-2 first:pl-2.5 last:pr-2.5" : "px-2 first:pl-3 last:pr-3";

    return (
        <div className={cn("min-w-0", !compact && "overflow-hidden rounded-[10px] border")}>
            <table className={cn("w-full border-collapse", compact ? "text-xs" : "text-[13px]")}>
                <thead>
                    <tr>
                        <th className={cn(pad, "border-b text-left text-xs font-medium text-muted-foreground", compact ? "h-7" : "h-8")}>Signal</th>
                        <th className={cn(pad, "border-b text-left text-xs font-medium text-muted-foreground", compact ? "h-7" : "h-8")}>Input</th>
                        <th className={cn(pad, "border-b text-right text-xs font-medium text-muted-foreground", compact ? "h-7" : "h-8")}>Points</th>
                    </tr>
                </thead>
                <tbody>
                    {entries.map((entry, index) => {
                        const capped = isCapped(entry);
                        const zero = Math.abs(entry.points) < 0.05;
                        return (
                            <tr key={`${entry.signal}-${index}`} className={cn("align-top", zero && "text-muted-foreground")} title={weightTitle(entry)}>
                                <td className={cn(pad, "border-b", compact ? "py-1 leading-4" : "py-1.5 leading-[18px]")}>
                                    <span className={cn("block", !zero && "font-medium")}>{signalLabel(entry.signal)}</span>
                                    {!compact && entry.source && <span className="block text-xs text-muted-foreground">{readable(entry.source)}</span>}
                                </td>
                                <td className={cn(pad, "border-b break-words", compact ? "py-1 leading-4" : "py-1.5 leading-[18px]")}>
                                    {entry.input}
                                    {compact && entry.source && <span className="block text-muted-foreground">{readable(entry.source)}</span>}
                                </td>
                                <td className={cn(pad, "border-b text-right whitespace-nowrap tabular-nums", compact ? "py-1 leading-4" : "py-1.5 leading-[18px]")}>
                                    <span className={cn("block", !zero && "font-medium")}>{points(entry.points)}</span>
                                    {capped && typeof entry.cap === "number" && (
                                        <span className="block text-xs font-normal text-muted-foreground">
                                            {typeof entry.raw === "number" ? `${points(entry.raw)} capped at ${points(entry.cap)}` : `capped at ${points(entry.cap)}`}
                                        </span>
                                    )}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
                <tfoot>
                    <tr className={cn(!compact && "bg-muted/50")}>
                        <td colSpan={2} className={cn(pad, "font-medium", compact ? "py-1.5" : "py-2")}>
                            Score
                        </td>
                        <td className={cn(pad, "text-right font-semibold tabular-nums", compact ? "py-1.5" : "py-2")}>{points(score)}</td>
                    </tr>
                </tfoot>
            </table>
            {off && (
                <p className={cn("text-xs text-amber-700 dark:text-amber-400", compact ? "px-2.5 pb-1.5" : "border-t px-3 py-2")}>
                    The rows add up to {points(total)}. The score may be mid-update.
                </p>
            )}
        </div>
    );
}
