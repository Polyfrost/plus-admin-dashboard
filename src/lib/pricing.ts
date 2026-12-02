/** Mirrors the backend's `UNIT_MULTIPLIER_BP`: 10000 basis points is 1×. */
const UNIT_BP = 10_000;

/** `GET /v1/admin/pricing/regions`. */
export interface PricingRegion {
    id: string;
    name: string;
    countries: string[];
    multiplier_bp: number;
    enabled: boolean;
    /** A $9.99 product there, without an override, in USD cents. */
    example_price_minor: number;
    updated_at: string;
}

/** `GET /v1/admin/pricing/{kind}/{id}/regions`. */
export interface ProductRegionPrice {
    region: string;
    name: string;
    enabled: boolean;
    override_minor: number | null;
    price_minor: number | null;
}

type Parsed = { value: number } | { error: string };

/** Typed text times `scale` as a whole number, refusing more precision than that. */
export function parseScaled(text: string, scale: number, whole = "At most two decimals"): Parsed {
    const trimmed = text.trim();
    if (!trimmed) return { error: "Enter a number" };
    const number = Number(trimmed);
    if (!Number.isFinite(number)) return { error: "Enter a number" };
    if (number < 0) return { error: "Can't be negative" };
    const raw = number * scale;
    const value = Math.round(raw);
    // Slack for float noise, as in 1.1 × 1000.
    if (Math.abs(raw - value) > Math.max(1, raw) * 1e-9) return { error: whole };
    if (!Number.isSafeInteger(value)) return { error: "Too large" };
    return { value };
}

export function bpToPercent(bp: number): string {
    return String(bp / 100);
}

export function formatMultiplier(bp: number): string {
    return `${(bp / UNIT_BP).toLocaleString(undefined, { maximumFractionDigits: 4 })}×`;
}

export function percentToBp(text: string): Parsed {
    const parsed = parseScaled(text.replace(/%\s*$/, ""), 100);
    if ("value" in parsed && (parsed.value < 1 || parsed.value > 100_000)) return { error: "Between 0.01% and 1000%" };
    return parsed;
}

/** Mirrors the backend's `regional_minor`: an override wins, otherwise halves round up. */
export function regionalMinor(baseMinor: number, bp: number, overrideMinor: number | null = null): number {
    return overrideMinor ?? Math.floor((baseMinor * bp + UNIT_BP / 2) / UNIT_BP);
}

export function majorToMinor(price: number | null | undefined): number | null {
    return price == null ? null : Math.round(price * 100);
}

export function minorToDollars(minor: number): string {
    return (minor / 100).toFixed(2);
}

export function dollarsToMinor(text: string): Parsed {
    return parseScaled(text.trim().replace(/^\$/, ""), 100);
}
