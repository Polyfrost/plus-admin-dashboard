import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { parseScaled } from "@/lib/pricing";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface Unit {
    label: string;
    /** How many of the base unit one of these is. */
    factor: number;
    /** Plural, for the hint. */
    name: string;
}

export const BYTE_UNITS: Unit[] = [
    { label: "B", factor: 1, name: "bytes" },
    { label: "KB", factor: 1024, name: "kilobytes" },
    { label: "MB", factor: 1024 ** 2, name: "megabytes" },
    { label: "GB", factor: 1024 ** 3, name: "gigabytes" },
];

const TIME_UNITS: Unit[] = [
    { label: "ms", factor: 1, name: "milliseconds" },
    { label: "seconds", factor: 1_000, name: "seconds" },
    { label: "minutes", factor: 60_000, name: "minutes" },
    { label: "hours", factor: 3_600_000, name: "hours" },
    { label: "days", factor: 86_400_000, name: "days" },
];

/** Durations stored in `base`; smaller units can't be stored, so aren't offered. */
function durationUnits(base: string): Unit[] {
    const from = TIME_UNITS.findIndex((unit) => unit.label === base);
    return TIME_UNITS.slice(from).map((unit) => ({ ...unit, factor: unit.factor / TIME_UNITS[from].factor }));
}

export const COUNT_UNITS: Unit[] = [{ label: "", factor: 1, name: "" }];

/** The unit suffix of a field name like `max_payload_bytes` or `ttl_secs`. */
export const UNIT_SUFFIX = /_(bytes|ms|millis|secs|seconds|mins|minutes|hours|days)$/;

const SUFFIX_BASE: Record<string, string> = {
    ms: "ms",
    millis: "ms",
    secs: "seconds",
    seconds: "seconds",
    mins: "minutes",
    minutes: "minutes",
    hours: "hours",
    days: "days",
};

export function unitsForKey(key: string): Unit[] {
    const suffix = UNIT_SUFFIX.exec(key)?.[1];
    if (!suffix) return COUNT_UNITS;
    return suffix === "bytes" ? BYTE_UNITS : durationUnits(SUFFIX_BASE[suffix]);
}

const amount = (value: number, unit: Unit) => Math.round((value / unit.factor) * 100) / 100;

/** The largest unit that shows `value` exactly in at most two decimals, like 5368709120 as 5 GB. */
export function pickUnit(value: number, units: Unit[]): number {
    for (let index = units.length - 1; index > 0; index--) {
        const unit = units[index];
        if (value >= unit.factor && Math.round(amount(value, unit) * unit.factor) === value) return index;
    }
    return 0;
}

export function formatWithUnit(value: number, units: Unit[]): string {
    const unit = units[pickUnit(value, units)];
    const n = amount(value, unit);
    // "1 hour"; "ms" and byte units stay as they are.
    const label = n === 1 && unit.label.length > 2 ? unit.label.replace(/s$/, "") : unit.label;
    return label ? `${n.toLocaleString()} ${label}` : n.toLocaleString();
}

/** What `text` of `unit` is in the base unit, or why it can't be stored. */
export function toBase(text: string, unit: Unit, base: Unit): { value: number } | { error: string } {
    return parseScaled(text, unit.factor, base.name ? `Has to be a whole number of ${base.name}` : "Has to be a whole number");
}

interface Typed {
    text: string;
    unit: number;
    /** What `text` means in the base unit; null while it isn't valid. */
    value: number | null;
}

function typedFrom(value: number, units: Unit[]): Typed {
    const unit = pickUnit(value, units);
    return { text: String(amount(value, units[unit])), unit, value };
}

/**
 * A whole number in a chosen unit, stored in `units[0]`. Switching the unit
 * keeps what was typed, so 5 GB becomes 5 MB. Reports null while the text
 * can't be stored, and shows a new `value` when it changes from outside.
 */
export function UnitInput({
    value,
    onChange,
    units,
    id,
    className,
    "aria-label": ariaLabel,
}: {
    value: number | null;
    onChange: (next: number | null) => void;
    units: Unit[];
    id?: string;
    className?: string;
    "aria-label"?: string;
}) {
    const [typed, setTyped] = useState<Typed>(() =>
        value === null ? { text: "", unit: 0, value: null } : typedFrom(value, units),
    );
    const [seen, setSeen] = useState(value);
    if (value !== seen) {
        setSeen(value);
        if (value !== null && value !== typed.value) setTyped(typedFrom(value, units));
    }

    const hintId = useId();
    const base = units[0];
    const parsed = toBase(typed.text, units[typed.unit], base);
    const error = "error" in parsed ? parsed.error : undefined;

    const update = (text: string, unit: number) => {
        const next = toBase(text, units[unit], base);
        const stored = "value" in next ? next.value : null;
        setTyped({ text, unit, value: stored });
        onChange(stored);
    };

    let hint: string | undefined;
    if (!error && base.name && typed.value !== null) {
        hint = `= ${typed.value.toLocaleString()} ${base.name}`;
        const best = units[pickUnit(typed.value, units)];
        if (typed.unit === 0 && best !== base) hint += ` · ${formatWithUnit(typed.value, units)}`;
    }

    return (
        <div className={cn("flex flex-col gap-1", className)}>
            <div className="flex">
                <Input
                    id={id}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    value={typed.text}
                    onChange={(event) => update(event.target.value, typed.unit)}
                    aria-label={ariaLabel}
                    aria-invalid={!!error}
                    aria-describedby={hint || error ? hintId : undefined}
                    className={cn("tabular-nums", units.length > 1 && "rounded-r-none")}
                />
                {units.length > 1 && (
                    <Select value={String(typed.unit)} onValueChange={(unit) => update(typed.text, Number(unit))}>
                        <SelectTrigger aria-label="Unit" className="w-28 shrink-0 rounded-l-none border-l-0">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {units.map((unit, index) => (
                                <SelectItem key={unit.label} value={String(index)}>
                                    {unit.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}
            </div>
            {(hint || error) && (
                <p id={hintId} className={cn("text-xs tabular-nums", error ? "text-destructive" : "text-muted-foreground")}>
                    {error ?? hint}
                </p>
            )}
        </div>
    );
}
