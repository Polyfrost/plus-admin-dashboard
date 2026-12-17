import type { BreakdownEntry } from "@/lib/issues-api";
import { cn } from "@/lib/utils";
import { points, readable } from "@/components/issues/drawer/text";
import { UNSCORED } from "@/components/issues/parts";

const SIGNAL_LABELS: Record<string, string> = {
    severity: "Severity",
    data_loss: "Data loss",
    kind: "Type",
    players: "Players affected",
    tickets_7d: "Tickets, 7 days",
    trend: "Trend",
    incident: "Incident",
    reach: "Project reach",
    upvotes: "Upvotes",
    repro: "Has a repro",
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

function numberCell(value: number | null | undefined): string {
    return typeof value === "number" ? points(value) : UNSCORED;
}

export function BreakdownTable({ entries, score, compact = false }: { entries: BreakdownEntry[]; score: number; compact?: boolean }) {
    const total = Math.round(entries.reduce((sum, entry) => sum + Math.round(entry.points * 10) / 10, 0) * 10) / 10;
    const off = Math.abs(total - score) > 0.05;
    const pad = compact ? "px-2 first:pl-2.5 last:pr-2.5" : "px-2 first:pl-3 last:pr-3";
    const head = cn(pad, "border-b text-xs font-medium text-muted-foreground", compact ? "h-7" : "h-8");
    const cell = cn(pad, "border-b", compact ? "py-1 leading-4" : "py-1.5 leading-[18px]");

    return (
        <div className={cn("min-w-0", !compact && "overflow-x-auto rounded-[10px] border")}>
            <table className={cn("w-full border-collapse", compact ? "text-xs" : "text-[13px]")}>
                <thead>
                    <tr>
                        <th className={cn(head, "text-left")}>Signal</th>
                        <th className={cn(head, "text-left")}>Input</th>
                        <th className={cn(head, "text-left")}>Source</th>
                        <th className={cn(head, "text-right")}>Weight</th>
                        <th className={cn(head, "text-right")}>Cap</th>
                        <th className={cn(head, "text-right")}>Points</th>
                    </tr>
                </thead>
                <tbody>
                    {entries.map((entry, index) => {
                        const capped = isCapped(entry);
                        const zero = Math.abs(entry.points) < 0.05;
                        return (
                            <tr key={`${entry.signal}-${index}`} className={cn("align-top", zero && "text-muted-foreground")}>
                                <td className={cell}>
                                    <span className={cn("block", !zero && "font-medium")}>{signalLabel(entry.signal)}</span>
                                </td>
                                <td className={cn(cell, "break-words")}>{entry.input}</td>
                                <td className={cn(cell, "break-words text-muted-foreground")}>{entry.source ? readable(entry.source) : UNSCORED}</td>
                                <td className={cn(cell, "text-right whitespace-nowrap tabular-nums")}>{numberCell(entry.weight)}</td>
                                <td className={cn(cell, "text-right whitespace-nowrap tabular-nums")}>{numberCell(entry.cap)}</td>
                                <td className={cn(cell, "text-right whitespace-nowrap tabular-nums")}>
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
                        <td colSpan={5} className={cn(pad, "font-medium", compact ? "py-1.5" : "py-2")}>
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

export function oneDecimal(value: number): string {
    const text = (Math.round(value * 10) / 10).toFixed(1);
    return text.startsWith("-") ? `−${text.slice(1)}` : text;
}

export function breakdownTotal(entries: BreakdownEntry[]): number {
    return Math.round(entries.reduce((sum, entry) => sum + Math.round(entry.points * 10) / 10, 0) * 10) / 10;
}

export function DrawerBreakdown({ entries, score }: { entries: BreakdownEntry[]; score: number }) {
    const off = Math.abs(breakdownTotal(entries) - score) > 0.05;
    const head = "h-8 border-b px-2 text-xs font-medium text-muted-foreground first:pl-3 last:pr-3";
    const cell = "border-b px-2 py-1.5 leading-[18px] first:pl-3 last:pr-3";
    return (
        <div className="min-w-0 overflow-hidden rounded-[10px] border">
            <table className="w-full table-fixed border-collapse text-[13px]">
                <colgroup>
                    <col className="w-[118px]" />
                    <col />
                    <col className="w-[56px]" />
                </colgroup>
                <thead>
                    <tr>
                        <th className={cn(head, "text-left")}>Signal</th>
                        <th className={cn(head, "text-left")}>Input</th>
                        <th className={cn(head, "text-right")}>Points</th>
                    </tr>
                </thead>
                <tbody>
                    {entries.map((entry, index) => {
                        const zero = Math.abs(entry.points) < 0.05;
                        const capped = isCapped(entry) && typeof entry.cap === "number";
                        const sub = [entry.source ? readable(entry.source) : null, capped ? `Capped at ${points(entry.cap!)}` : null].filter(Boolean).join(" · ");
                        return (
                            <tr key={`${entry.signal}-${index}`} className="align-middle last:[&>td]:border-b-0">
                                <td className={cn(cell, zero && "text-muted-foreground")}>{signalLabel(entry.signal)}</td>
                                <td className={cn(cell, "break-words")}>
                                    <span className={cn("block", zero && !sub && "text-muted-foreground")}>{entry.input}</span>
                                    {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
                                </td>
                                <td className={cn(cell, "text-right whitespace-nowrap tabular-nums", zero ? "text-muted-foreground" : "font-medium")}>{oneDecimal(entry.points)}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            {off && <p className="border-t px-3 py-2 text-xs text-amber-700 dark:text-amber-400">The rows add up to {points(breakdownTotal(entries))}. The score may be mid-update.</p>}
        </div>
    );
}
