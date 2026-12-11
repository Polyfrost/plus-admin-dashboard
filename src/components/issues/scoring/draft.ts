import { useMemo, useState } from "react";
import type { IssueSettings, ReachSource } from "@/lib/issues-api";
import { LABEL_LISTS, NUMERIC_SPECS } from "@/components/issues/scoring/specs";

export type ReachMode = "oneclient_active" | "polyplus_active" | "manual";
export interface ReachDraft {
    mode: ReachMode;
    text: string;
}

export interface Change {
    label: string;
    before: string;
    after: string;
}

export const REACH_LABELS: Record<ReachMode, string> = {
    oneclient_active: "OneClient (not counted yet)",
    polyplus_active: "PolyPlus active users",
    manual: "Set by hand",
};

type LabelKey = keyof IssueSettings["labels"];

export function getPath(source: unknown, path: string): unknown {
    return path.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined), source);
}

function setPath(target: Record<string, unknown>, path: string, value: unknown) {
    const parts = path.split(".");
    const last = parts.pop()!;
    const parent = parts.reduce<Record<string, unknown>>((node, part) => node[part] as Record<string, unknown>, target);
    parent[last] = value;
}

function toDraft(source: ReachSource | undefined): ReachDraft {
    if (source === "oneclient_active" || source === "polyplus_active") return { mode: source, text: "" };
    return { mode: "manual", text: source === undefined ? "" : String(source) };
}

function parseWhole(text: string): number {
    return /^\d+$/.test(text) ? Number(text) : Number.NaN;
}

function parseDecimal(text: string): number {
    return /^(\d+(\.\d*)?|\.\d+)$/.test(text) ? Number(text) : Number.NaN;
}

const DECIMAL_PATHS = new Set(NUMERIC_SPECS.filter((spec) => spec.decimal).map((spec) => spec.path));

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((item, index) => item === b[index]);

export function useScoringDraft(settings: IssueSettings) {
    const [texts, setTexts] = useState<Record<string, string>>({});
    const [lists, setLists] = useState<Partial<Record<LabelKey, string[]>>>({});
    const [reachDraft, setReachDraft] = useState<Record<string, ReachDraft>>({});
    const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);

    const text = (path: string) => texts[path] ?? String(getPath(settings, path) ?? "");
    const list = (key: LabelKey) => lists[key] ?? settings.labels[key];
    const reach = (slug: string) => reachDraft[slug] ?? toDraft(settings.reach[slug]);
    const enabled = aiEnabled ?? settings.ai.enabled;

    const state = useMemo(() => {
        const next = structuredClone(settings) as IssueSettings;
        for (const [path, value] of Object.entries(texts)) setPath(next as unknown as Record<string, unknown>, path, DECIMAL_PATHS.has(path) ? parseDecimal(value) : parseWhole(value));
        for (const [key, value] of Object.entries(lists)) next.labels[key as LabelKey] = value;
        if (aiEnabled !== null) next.ai.enabled = aiEnabled;
        const slugs = [...Object.keys(settings.reach), ...Object.keys(reachDraft).filter((slug) => !(slug in settings.reach))];
        const nextReach: Record<string, ReachSource> = {};
        for (const slug of slugs) {
            const draft = reachDraft[slug] ?? toDraft(settings.reach[slug]);
            nextReach[slug] = draft.mode === "manual" ? parseWhole(draft.text) : draft.mode;
        }
        next.reach = nextReach;

        const errors: Record<string, string> = {};
        for (const spec of NUMERIC_SPECS) {
            const value = Number(getPath(next, spec.path));
            const valid = spec.decimal ? Number.isFinite(value) : Number.isInteger(value);
            if (!valid || value < spec.min) errors[spec.path] = `${spec.decimal ? "A number" : "Whole number"}, ${spec.min} or more.`;
        }
        const { p0, p1, p2 } = next.bands;
        if (!errors["bands.p1"] && !errors["bands.p0"] && p1 >= p0) errors["bands.p1"] = "Must be under P0.";
        if (!errors["bands.p2"] && !errors["bands.p1"] && p2 >= p1) errors["bands.p2"] = "Must be under P1.";
        const reachErrors: Record<string, string> = {};
        for (const [slug, value] of Object.entries(nextReach)) {
            if (typeof value === "number" && (!Number.isInteger(value) || value < 0)) reachErrors[slug] = "Enter a player count.";
        }

        const changes: Change[] = [];
        for (const spec of NUMERIC_SPECS) {
            const before = getPath(settings, spec.path);
            const after = getPath(next, spec.path);
            if (before !== after) changes.push({ label: spec.label, before: `${before} ${spec.suffix}`, after: Number.isNaN(after) ? "invalid" : `${after} ${spec.suffix}` });
        }
        for (const entry of LABEL_LISTS) {
            const before = settings.labels[entry.key];
            const after = next.labels[entry.key];
            if (sameList(before, after)) continue;
            const added = after.filter((item) => !before.includes(item));
            const removed = before.filter((item) => !after.includes(item));
            const parts = [...added.map((item) => `+ ${item}`), ...removed.map((item) => `− ${item}`)];
            changes.push({ label: `Labels: ${entry.title}`, before: `${before.length} labels`, after: parts.length ? parts.join(", ") : "New order" });
        }
        if (next.ai.enabled !== settings.ai.enabled) {
            changes.push({ label: "Guesses", before: settings.ai.enabled ? "On" : "Off", after: next.ai.enabled ? "On" : "Off" });
        }
        const describe = (value: ReachSource | undefined) =>
            value === undefined ? "Not set" : typeof value === "number" ? `${value.toLocaleString("en-US")} players` : REACH_LABELS[value];
        for (const slug of slugs) {
            const before = settings.reach[slug];
            const after = nextReach[slug];
            if (before !== after) changes.push({ label: `Reach: ${slug}`, before: describe(before), after: Number.isNaN(after) ? "invalid" : describe(after) });
        }
        return { next, errors, reachErrors, changes };
    }, [settings, texts, lists, reachDraft, aiEnabled]);

    return {
        text,
        setText: (path: string, value: string) => setTexts((previous) => ({ ...previous, [path]: value })),
        list,
        setList: (key: LabelKey, value: string[]) => setLists((previous) => ({ ...previous, [key]: value })),
        reach,
        setReach: (slug: string, value: ReachDraft) => setReachDraft((previous) => ({ ...previous, [slug]: value })),
        enabled,
        setEnabled: setAiEnabled,
        error: (path: string) => state.errors[path] ?? null,
        reachError: (slug: string) => state.reachErrors[slug] ?? null,
        next: state.next,
        changes: state.changes,
        dirty: state.changes.length > 0,
        invalid: Object.keys(state.errors).length > 0 || Object.keys(state.reachErrors).length > 0,
        reset: () => {
            setTexts({});
            setLists({});
            setReachDraft({});
            setAiEnabled(null);
        },
    };
}

export type ScoringDraft = ReturnType<typeof useScoringDraft>;
