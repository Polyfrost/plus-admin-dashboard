import type { ReactNode } from "react";
import { CalendarRange, RefreshCw } from "lucide-react";
import {
    RANGE_PRESETS,
    rangeLabel,
    type Range,
    type RangeId,
} from "@/lib/analytics-range";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

/** The range every query shares and the load button, kept to one row. */
export function FilterBar({
    rangeId,
    setRangeId,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    range,
    spanDays,
    armed,
    fetching,
    onLoad,
    children,
}: {
    rangeId: RangeId;
    setRangeId: (id: RangeId) => void;
    customStart: string;
    setCustomStart: (day: string) => void;
    customEnd: string;
    setCustomEnd: (day: string) => void;
    range: Range;
    spanDays: number | null;
    armed: boolean;
    fetching: boolean;
    onLoad: () => void;
    /** Extra controls beside the load button. */
    children?: ReactNode;
}) {
    return (
        <div
            role="toolbar"
            aria-label="Analytics range"
            className="flex flex-wrap items-center gap-2"
        >
            <Select
                value={rangeId}
                onValueChange={(value) => setRangeId(value as RangeId)}
            >
                <SelectTrigger aria-label="Date range" className="min-w-40">
                    <CalendarRange className="text-muted-foreground" />
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {RANGE_PRESETS.map((preset) => (
                        <SelectItem key={preset.id} value={preset.id}>
                            {preset.label}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            {rangeId === "custom" && (
                <span className="flex items-center gap-2">
                    <Input
                        type="date"
                        aria-label="Start day (UTC)"
                        value={customStart}
                        max={customEnd || undefined}
                        onChange={(event) => setCustomStart(event.target.value)}
                        className="h-8 w-auto"
                    />
                    <span aria-hidden className="text-muted-foreground">
                        –
                    </span>
                    <Input
                        type="date"
                        aria-label="End day (UTC)"
                        value={customEnd}
                        min={customStart || undefined}
                        onChange={(event) => setCustomEnd(event.target.value)}
                        className="h-8 w-auto"
                    />
                </span>
            )}
            <span className="text-sm text-muted-foreground">
                {rangeLabel(range.start, range.end)}
                {spanDays !== null &&
                    ` · ${spanDays} ${spanDays === 1 ? "day" : "days"}`}
            </span>
            <span className="ml-auto" />
            {children}
            <Button onClick={onLoad} disabled={fetching}>
                <RefreshCw className={fetching ? "animate-spin" : ""} />
                {fetching ? "Loading…" : armed ? "Refresh" : "Load"}
            </Button>
        </div>
    );
}
