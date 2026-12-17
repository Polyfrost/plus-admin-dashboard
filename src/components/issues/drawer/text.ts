import { ago } from "@/lib/support/format";
import type { Provenance } from "@/lib/issues-api";

export const GUESS_HINT = "Haiku's guess from the title, description, labels and linked tickets. Override it if it's wrong.";

export function readable(text: string | null | undefined): string {
    const plain = (text ?? "").trim().replace(/`([^`]*)`/g, "“$1”");
    return plain ? plain[0].toUpperCase() + plain.slice(1) : "";
}

export function provenanceText(provenance: Provenance | null | undefined): string {
    if (!provenance) return "Not detected";
    const detail = readable(provenance.detail) || null;
    switch (provenance.origin) {
        case "override": {
            const who = `Set by ${provenance.by_name ?? "someone"}`;
            return provenance.at ? `${who} ${ago(provenance.at)}` : who;
        }
        case "guess":
            return "Haiku's guess";
        case "label":
            return detail ?? "From a label";
        case "template":
            return detail ?? "Steps in the support form";
        case "steps_section":
            return detail ?? "Steps in the description";
        case "release_window":
            return detail ?? "Reported soon after a release";
        case "after_fix":
            return detail ?? "Reports after the fix";
        case "none":
            return detail ?? "Not detected";
    }
}

export function points(value: number): string {
    const rounded = Math.round(value * 10) / 10;
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    return rounded < 0 ? `−${text.slice(1)}` : text;
}

export function plural(count: number, one: string, many = `${one}s`): string {
    return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}
