import { DATA_LOSS_KINDS, SEVERITIES, type DataLossKind, type IssueKind, type IssueSettings, type Severity } from "@/lib/issues-api";
import { DATA_LOSS_LABELS, KIND_LABELS, SEVERITY_LABELS } from "@/components/issues/parts";

export interface NumSpec {
    path: string;
    label: string;
    suffix: string;
    min: number;
    help?: string;
    decimal?: boolean;
}

export interface WeightGroup {
    id: string;
    title: string;
    note?: string;
    fields: NumSpec[];
}

const pts = (path: string, label: string, help?: string): NumSpec => ({ path, label, suffix: "pts", min: 0, help, decimal: true });

const capped = (base: string, rate: string, rateHelp?: string): NumSpec[] => [
    pts(`weights.${base}.${rate}`, rateHelp ?? "Each"),
    pts(`weights.${base}.cap`, "Cap"),
];

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const KINDS: IssueKind[] = ["crash", "bug", "other"];

export const WEIGHT_GROUPS: WeightGroup[] = [
    {
        id: "severity",
        title: "Severity",
        fields: SEVERITIES.map((key: Severity) => pts(`weights.severity.${key}`, SEVERITY_LABELS[key])),
    },
    {
        id: "data_loss",
        title: "Data loss",
        note: "Only the worst kind counts. They don't add up.",
        fields: DATA_LOSS_KINDS.map((key: DataLossKind) => pts(`weights.data_loss.${key}`, upper(DATA_LOSS_LABELS[key]))),
    },
    {
        id: "kind",
        title: "Type",
        fields: KINDS.map((key) => pts(`weights.kind.${key}`, KIND_LABELS[key])),
    },
    {
        id: "players",
        title: "Players affected",
        note: "Points grow with each doubling of players, up to the cap.",
        fields: capped("players", "per_doubling", "Per doubling"),
    },
    {
        id: "tickets_7d",
        title: "Tickets in the last 7 days",
        fields: capped("tickets_7d", "each", "Per ticket"),
    },
    {
        id: "trend",
        title: "Trend",
        note: "Counts tickets above the 7 days before. A falling trend scores 0.",
        fields: capped("trend", "each", "Per extra ticket"),
    },
    {
        id: "reach",
        title: "Project reach",
        note: "Points grow with each tenfold of the project's players.",
        fields: capped("reach", "per_decade", "Per tenfold"),
    },
    {
        id: "age",
        title: "Age",
        note: "Keeps old issues from sinking for good.",
        fields: capped("age", "per_30_days", "Per 30 days"),
    },
    {
        id: "flags",
        title: "Flags",
        fields: [pts("weights.incident", "Active incident"), pts("weights.repro", "Has a reproduction"), pts("weights.regression", "Regression after a release")],
    },
];

export const IDLE_FIELDS: NumSpec[] = [
    { path: "weights.idle.days_1", label: "First step after", suffix: "days", min: 1 },
    { path: "weights.idle.points_1", label: "First step takes off", suffix: "pts", min: 0, decimal: true },
    { path: "weights.idle.days_2", label: "Second step after", suffix: "days", min: 1, help: "Replaces the first step." },
    { path: "weights.idle.points_2", label: "Second step takes off", suffix: "pts", min: 0, decimal: true },
];

export const BAND_FIELDS: NumSpec[] = [
    { path: "bands.p0", label: "P0 from", suffix: "pts", min: 0, decimal: true },
    { path: "bands.p1", label: "P1 from", suffix: "pts", min: 0, decimal: true },
    { path: "bands.p2", label: "P2 from", suffix: "pts", min: 0, decimal: true },
];

export const WINDOW_FIELD: NumSpec = {
    path: "regression_window_days",
    label: "Regression window",
    suffix: "days",
    min: 1,
    help: "An issue reported this soon after a release counts as a regression.",
};

export const AI_FIELDS: NumSpec[] = [
    { path: "ai.daily_cap", label: "Guesses per day", suffix: "per day", min: 0, help: "Over the cap, guesses wait for 00:00 UTC." },
    { path: "ai.debounce_minutes", label: "Wait after an edit", suffix: "min", min: 0, help: "Edits and label changes in this time share one guess." },
    { path: "ai.ticket_reguess_hours", label: "Guess again after a ticket", suffix: "hours", min: 1, help: "New tickets cause at most one guess per issue in this time." },
];

export const LABEL_LISTS: { key: keyof IssueSettings["labels"]; title: string; help: string }[] = [
    { key: "crash", title: "Crash", help: "Issues with any of these labels count as a crash." },
    { key: "bug", title: "Bug", help: "Issues with any of these labels count as a bug." },
    { key: "other", title: "Other", help: "Labels for everything that isn't a crash or a bug." },
    { key: "regression", title: "Regression", help: "Marks an issue as a regression after a release." },
    { key: "repro", title: "Has a reproduction", help: "Marks an issue as having steps to reproduce it." },
];

const ALL: NumSpec[] = [
    ...WEIGHT_GROUPS.flatMap((group) => group.fields.map((field) => ({ ...field, label: `${group.title}: ${field.label}` }))),
    ...IDLE_FIELDS.map((field) => ({ ...field, label: `Idle: ${field.label}` })),
    ...BAND_FIELDS,
    WINDOW_FIELD,
    ...AI_FIELDS,
];

export const NUMERIC_SPECS: NumSpec[] = ALL;
