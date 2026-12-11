import { useState, type KeyboardEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Lightbulb, Lock, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { query, useSupportQuery, projectsOf } from "@/lib/support/api";
import { RULE_RESOLUTIONS, REQUEST_KINDS, REQUEST_LABELS, resolutionLabel } from "@/lib/support/copy";
import type { SupportAccess } from "@/lib/support/access";
import type { KbArticle, KbArticles, Macro, Project, RequestKind, Resolution, Rule } from "@/lib/support/types";
import { Label } from "@/components/ui/label";
import { Chip } from "@/components/support/shared";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export const NONE = "__none";

export const SET_RESOLUTIONS: Resolution[] = RULE_RESOLUTIONS.filter(
    (value) => value !== "bug_filed" && value !== "duplicate" && value !== "known_issue" && value !== "no_reply",
);

export const AUTO_REPLY_LINE = "A person will still read this if you reply.";

export type MacroRow = Macro & {
    owner_name?: string | null;
    reviewed_by_name?: string | null;
    stale_mentions?: string[];
};

export type RuleRow = Rule & {
    updated_by_name?: string | null;
    hits_by_week?: number[];
    known_conflict?: boolean;
};

export const LOG_BUDGET_MS = 50;

export function useMacros(filters: { q?: string; category?: string } = {}) {
    const path = `/admin/support/macros${query({ q: filters.q?.trim(), category: filters.category })}`;
    return useSupportQuery<MacroRow[]>(
        filters.q?.trim() || filters.category ? ["macros", filters] : ["macros"],
        path,
        { staleTime: 30_000 },
    );
}

export function useRules() {
    return useSupportQuery<RuleRow[]>(["rules"], "/admin/support/rules", { staleTime: 30_000 });
}

export function useProjects() {
    return useSupportQuery<Project[]>(["projects"], "/admin/support/projects", { staleTime: 5 * 60_000, select: projectsOf });
}

export function useArticles(enabled: boolean) {
    return useSupportQuery<KbArticles>(["kb", "articles"], enabled ? "/admin/support/kb/articles" : null, {
        staleTime: 5 * 60_000,
    });
}

function normalUrl(url: string): string {
    return url.replace(/\/+$/, "").toLowerCase();
}

export function articleFor(macro: Pick<Macro, "kb_url">, articles: KbArticle[] | undefined): KbArticle | undefined {
    if (!macro.kb_url || !articles) return undefined;
    const target = normalUrl(macro.kb_url);
    return articles.find((item) => item.url && normalUrl(item.url) === target);
}

export function articleChanged(macro: Pick<Macro, "reviewed_at">, article: KbArticle | undefined): boolean {
    if (!article?.last_commit_at) return false;
    if (!macro.reviewed_at) return true;
    return new Date(article.last_commit_at) > new Date(macro.reviewed_at);
}

export function reviewedDays(macro: Pick<Macro, "reviewed_at">): number | null {
    if (!macro.reviewed_at) return null;
    return Math.floor(Math.max(0, Date.now() - new Date(macro.reviewed_at).getTime()) / 86_400_000);
}

export function daysAgoText(iso: string | null | undefined): string {
    if (!iso) return "Never";
    const days = Math.floor(Math.max(0, Date.now() - new Date(iso).getTime()) / 86_400_000);
    return days === 0 ? "Today" : `${days} d ago`;
}

const NUMBER_WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

export function numberWord(value: number): string {
    return NUMBER_WORDS[value] ?? value.toLocaleString();
}

export function joinNames(names: string[]): string {
    if (names.length <= 1) return names.join("");
    const last = names[names.length - 1];
    const head = names.slice(0, -1).join(", ");
    return names.some((name) => / and /i.test(name)) ? `${head}, and ${last}` : `${head} and ${last}`;
}

export function ownerName(macro: MacroRow, access: SupportAccess): string {
    if (macro.owner_name) return macro.owner_name;
    return ownerLabel(macro.owner_id, access);
}

export function mayAuto(access: SupportAccess): boolean {
    return access.rules || access.admin;
}

export function isKnownConflict(rule: Pick<Rule, "mode" | "match"> & { set?: Rule["set"] }): boolean {
    return rule.mode === "auto_reply" && (rule.match.log_mods?.length ?? 0) > 0 && (rule.set === undefined || rule.set?.resolution === "third_party_mod");
}

export function percent(part: number, whole: number): string {
    if (whole <= 0) return "0%";
    const value = (part / whole) * 100;
    return `${value >= 10 || value === 0 ? Math.round(value) : value.toFixed(1)}%`;
}

export function share(value: number | null | undefined): string {
    if (value === null || value === undefined) return "No data";
    const scaled = value * 100;
    return `${scaled.toFixed(scaled >= 10 ? 0 : 1)}%`;
}

export function money(value: number | null | undefined): string {
    if (value === null || value === undefined) return "No data";
    return `$${value.toFixed(2)}`;
}

export function ownerLabel(id: number | null | undefined, access: SupportAccess): string {
    if (id === null || id === undefined) return "Nobody";
    if (access.userId !== null && id === access.userId) return access.username ?? "You";
    return `User #${id}`;
}

export function useEditParam(param: string): [string | undefined, (value: string | undefined) => void] {
    const search = useLocation().search as unknown as Record<string, unknown>;
    const navigate = useNavigate();
    const raw = search[param];
    const value = typeof raw === "string" && raw ? raw : undefined;
    const set = (next: string | undefined) => {
        void navigate({
            search: (next ? { [param]: next } : {}) as never,
        });
    };
    return [value, set];
}

export function AcceptBar({ accepted, hits, className }: { accepted: number; hits: number; className?: string }) {
    const ratio = hits > 0 ? Math.min(1, accepted / hits) : 0;
    const low = hits > 0 && ratio < 0.25;
    return (
        <div className={cn("flex min-w-0 items-center gap-2 text-sm tabular-nums", className)}>
            <span className="shrink-0">
                {accepted.toLocaleString()} of {hits.toLocaleString()}
            </span>
            <span className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span
                    className={cn("block h-full rounded-full", low ? "bg-amber-500" : "bg-primary")}
                    style={{ width: `${ratio * 100}%` }}
                />
            </span>
            <span className="shrink-0 text-muted-foreground">{percent(accepted, hits)}</span>
        </div>
    );
}

export function TagInput({
    id,
    value,
    onChange,
    placeholder = "Add…",
    mono = false,
    lowercase = false,
    disabled = false,
    invalid = false,
    labelFor,
}: {
    id?: string;
    value: string[];
    onChange: (next: string[]) => void;
    placeholder?: string;
    mono?: boolean;
    lowercase?: boolean;
    disabled?: boolean;
    invalid?: boolean;
    labelFor?: (item: string) => string;
}) {
    const [draft, setDraft] = useState("");
    const commit = (text: string) => {
        const parts = text
            .split(",")
            .map((part) => (lowercase ? part.trim().toLowerCase() : part.trim()))
            .filter(Boolean);
        if (parts.length === 0) return;
        const next = [...value];
        for (const part of parts) if (!next.includes(part)) next.push(part);
        onChange(next);
        setDraft("");
    };
    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            commit(draft);
        } else if (event.key === "Backspace" && !draft && value.length > 0) {
            onChange(value.slice(0, -1));
        }
    };
    return (
        <div
            aria-invalid={invalid || undefined}
            className={cn(
                "flex min-h-8 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input px-2 py-1.5 text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
                invalid && "border-destructive",
                disabled && "opacity-60",
            )}
        >
            {value.map((item) => (
                <span
                    key={item}
                    className={cn(
                        "inline-flex h-[22px] max-w-full items-center gap-1 rounded-md bg-muted pr-1.5 pl-2 text-xs",
                        mono && "font-mono",
                    )}
                >
                    <span className="truncate">{labelFor ? labelFor(item) : item}</span>
                    {!disabled && (
                        <button
                            type="button"
                            aria-label={`Remove ${labelFor ? labelFor(item) : item}`}
                            className="rounded-sm text-muted-foreground hover:text-foreground"
                            onClick={() => onChange(value.filter((other) => other !== item))}
                        >
                            <X className="size-3" />
                        </button>
                    )}
                </span>
            ))}
            {!disabled && (
                <input
                    id={id}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={onKeyDown}
                    onBlur={() => commit(draft)}
                    placeholder={value.length === 0 ? placeholder : "Add…"}
                    className={cn(
                        "h-[22px] min-w-16 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground",
                        mono && "font-mono text-xs",
                    )}
                />
            )}
        </div>
    );
}

export function ToggleChips<T extends string>({
    options,
    value,
    onChange,
    labelFor,
    disabled = false,
    label,
}: {
    options: readonly T[];
    value: T[];
    onChange: (next: T[]) => void;
    labelFor: (option: T) => string;
    disabled?: boolean;
    label: string;
}) {
    return (
        <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
            {options.map((option) => {
                const on = value.includes(option);
                return (
                    <button
                        key={option}
                        type="button"
                        disabled={disabled}
                        aria-pressed={on}
                        onClick={() => onChange(on ? value.filter((item) => item !== option) : [...value, option])}
                        className={cn(
                            "inline-flex h-7 items-center rounded-md border px-2 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                            on
                                ? "border-primary/50 bg-primary/10 text-foreground"
                                : "border-border text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {labelFor(option)}
                    </button>
                );
            })}
        </div>
    );
}

export function RequestChips({
    value,
    onChange,
    disabled,
}: {
    value: RequestKind[];
    onChange: (next: RequestKind[]) => void;
    disabled?: boolean;
}) {
    return (
        <ToggleChips
            label="Requests"
            options={REQUEST_KINDS}
            value={value}
            onChange={onChange}
            labelFor={(kind) => REQUEST_LABELS[kind]}
            disabled={disabled}
        />
    );
}

export function FormField({
    label,
    htmlFor,
    hint,
    error,
    children,
    className,
    aside,
}: {
    label: ReactNode;
    htmlFor?: string;
    hint?: ReactNode;
    error?: string | null;
    children: ReactNode;
    className?: string;
    aside?: ReactNode;
}) {
    return (
        <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
            <div className="flex items-center justify-between gap-2">
                <Label htmlFor={htmlFor}>{label}</Label>
                {aside}
            </div>
            {children}
            {error ? (
                <p className="text-xs text-destructive">{error}</p>
            ) : hint ? (
                <p className="text-xs text-muted-foreground">{hint}</p>
            ) : null}
        </div>
    );
}

export function ReadOnlyBar({ children }: { children: ReactNode }) {
    return (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-muted px-2 text-xs leading-none font-medium text-muted-foreground">
                <Lock className="size-3" />
                Read only
            </span>
            <span>{children}</span>
        </div>
    );
}

export function EmptyState({
    icon,
    title,
    description,
    action,
}: {
    icon: ReactNode;
    title: string;
    description?: ReactNode;
    action?: ReactNode;
}) {
    return (
        <Empty className="border border-dashed">
            <EmptyHeader>
                <EmptyMedia variant="icon">{icon}</EmptyMedia>
                <EmptyTitle>{title}</EmptyTitle>
                {description && <EmptyDescription>{description}</EmptyDescription>}
            </EmptyHeader>
            {action && <EmptyContent>{action}</EmptyContent>}
        </Empty>
    );
}

export function resolutionText(resolution: Resolution | undefined, detail: string | undefined): string {
    if (!resolution) return "";
    const label = resolutionLabel(resolution);
    return resolution === "third_party_mod" && detail?.trim() ? `${label}: ${detail.trim()}` : label;
}

export function checkTags(tags: string[]): string | null {
    if (tags.length > 20 || tags.some((tag) => !tag.trim() || tag.length > 32)) {
        return "At most 20 tags of 1 to 32 characters each.";
    }
    return null;
}

export interface MacroUse {
    hits: number;
    accepted: number;
    rules: Rule[];
}

export function macroUse(rules: Rule[] | undefined): Map<string, MacroUse> {
    const map = new Map<string, MacroUse>();
    for (const rule of rules ?? []) {
        if (!rule.macro_id) continue;
        const entry = map.get(rule.macro_id) ?? { hits: 0, accepted: 0, rules: [] };
        entry.hits += rule.hits;
        entry.accepted += rule.accepted;
        entry.rules.push(rule);
        map.set(rule.macro_id, entry);
    }
    return map;
}

export function ModeChip({ mode }: { mode: Rule["mode"] }) {
    return mode === "auto_reply" ? (
        <Chip tone="agent" icon={<Send />}>
            Auto reply
        </Chip>
    ) : (
        <Chip tone="muted" icon={<Lightbulb />}>
            Suggest
        </Chip>
    );
}

export function RuleMarks({ rule }: { rule: Rule }) {
    return (
        <>
            {isKnownConflict(rule) && <Chip tone="info">Known conflict</Chip>}
            {rule.low_accept_rate && (
                <Chip tone="warn" title="Under 25% of its suggestions were accepted">
                    Low accept rate
                </Chip>
            )}
        </>
    );
}
