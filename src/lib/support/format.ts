const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function since(iso: string | null | undefined, now = Date.now()): number {
    if (!iso) return 0;
    return Math.max(0, now - new Date(iso).getTime());
}

export function duration(ms: number, precise = false): string {
    if (ms < MINUTE) return "now";
    if (ms < HOUR) return `${Math.floor(ms / MINUTE)} m`;
    if (ms < DAY) {
        const hours = Math.floor(ms / HOUR);
        const minutes = Math.floor((ms % HOUR) / MINUTE);
        return precise && minutes && hours < 10 ? `${hours} h ${minutes} m` : `${hours} h`;
    }
    return `${Math.floor(ms / DAY)} d`;
}

export function age(iso: string | null | undefined, now = Date.now()): string {
    return duration(since(iso, now));
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
    if (!iso) return "never";
    const ms = since(iso, now);
    return ms < MINUTE ? "just now" : `${duration(ms)} ago`;
}

export function until(iso: string | null | undefined, now = Date.now()): string {
    if (!iso) return "";
    const ms = new Date(iso).getTime() - now;
    return ms <= 0 ? "now" : duration(ms, true);
}

export function clock(iso: string | null | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    const today = new Date();
    const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    if (date.toDateString() === today.toDateString()) return time;
    const days = Math.round((new Date(today.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / DAY);
    if (days === 1) return `Yesterday ${time}`;
    if (days > 1 && days < 7) return `${date.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
    return `${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

export function clockInline(iso: string | null | undefined): string {
    const text = clock(iso);
    return text.startsWith("Yesterday") ? `y${text.slice(1)}` : text;
}

export function atClock(iso: string | null | undefined): string {
    const text = clockInline(iso);
    if (!text) return "";
    if (/^\d/.test(text)) return `at ${text}`;
    const split = text.lastIndexOf(" ");
    const when = text.slice(0, split).replace(/,$/, "");
    return when === "yesterday" ? `yesterday at ${text.slice(split + 1)}` : `on ${when} at ${text.slice(split + 1)}`;
}

export function dateTime(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        hourCycle: "h23",
        minute: "2-digit",
    });
}

export function day(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function seconds(value: number | null | undefined): string {
    if (value === null || value === undefined) return "No data";
    return duration(value * 1000, true);
}

export function bytes(size: number): string {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
    const mb = size / (1024 * 1024);
    return `${Number.isInteger(Number(mb.toFixed(1))) ? mb.toFixed(0) : mb.toFixed(1)} MB`;
}

export type WaitTone = "normal" | "warn" | "overdue";

export function waitTone(ms: number, handedOff: boolean): WaitTone {
    if (ms >= 24 * HOUR || (handedOff && ms >= 4 * HOUR)) return "overdue";
    if (ms >= 4 * HOUR) return "warn";
    return "normal";
}

export function toLocalInput(iso: string | null | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    const offset = date.getTimezoneOffset() * MINUTE;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function fromLocalInput(value: string): string | null {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export { MINUTE, HOUR, DAY };

export function suspectedLabel(
    log: { suspected?: { id: string; name?: string | null; version?: string | null } | null; suspected_mod?: string | null } | null | undefined,
): string | null {
    const suspected = log?.suspected;
    if (suspected?.name) return [suspected.name, suspected.version].filter(Boolean).join(" ");
    return suspected?.id || log?.suspected_mod || null;
}
