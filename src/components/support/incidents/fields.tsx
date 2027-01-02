import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { useInfiniteQuery, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useSession } from "@/lib/session";
import { SupportError, query, supportKey, supportRequest, useSupportQuery } from "@/lib/support/api";
import type { Incident, IncidentCandidate, Page, Project, RuleMatch, TicketSummary } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";

export interface IncidentView extends Incident {
    github_issue_state?: string | null;
    github_issue_closed_at?: string | null;
    fixed_mod_name?: string | null;
    suggested_version?: string | null;
}

export interface IncidentTicket extends TicketSummary {
    last_contact_message?: string | null;
}

export interface CandidateView extends IncidentCandidate {
    source?: "agent" | "issue" | string | null;
    title?: string | null;
    project_id?: string | null;
    issue_url?: string | null;
    issue_label?: string | null;
    suggested_title?: string | null;
    suggested_message?: string | null;
    match?: RuleMatch | null;
    matching_open?: number | null;
}

export interface IncidentUpdate {
    title?: string;
    project_id?: string | null;
    show_banner?: boolean;
    outage?: boolean;
    status_url?: string | null;
    public_message?: string;
    match?: RuleMatch;
    github_issue_url?: string | null;
    status?: "closed";
}

export interface IncidentFix {
    version?: string;
    mod_id?: string;
    fix_message: string;
}

export const CATEGORY_ONLY_NOTE = "A category alone never joins new tickets.";

export const matchHasProblem = (match: RuleMatch) =>
    !!match.keywords?.length || !!match.log_signatures?.length || !!match.log_mods?.length;

export const matchIsEmpty = (match: RuleMatch) => !match.categories?.length && !matchHasProblem(match);

export const matchIsCategoryOnly = (match: RuleMatch) => !!match.categories?.length && !matchHasProblem(match);

export function listFrom<T>(data: T[] | Page<T> | undefined): T[] {
    if (!data) return [];
    return Array.isArray(data) ? data : data.items ?? [];
}

export function useProjectList() {
    const result = useSupportQuery<Project[] | Page<Project>>(["projects"], "/admin/support/projects", {
        staleTime: 5 * 60_000,
    });
    return { ...result, projects: listFrom(result.data) };
}

export function useIncidentList() {
    const current = useSupportQuery<IncidentView[] | Page<IncidentView>>(["incidents", "all"], "/admin/support/incidents", {
        staleTime: 30_000,
    });
    const closed = useSupportQuery<IncidentView[] | Page<IncidentView>>(
        ["incidents", "closed"],
        `/admin/support/incidents${query({ status: "closed" })}`,
        { staleTime: 30_000 },
    );
    const incidents = useMemo(() => {
        const seen = new Set<string>();
        return [...listFrom(current.data), ...listFrom(closed.data)].filter((incident) => {
            if (seen.has(incident.id)) return false;
            seen.add(incident.id);
            return true;
        });
    }, [current.data, closed.data]);
    return {
        incidents,
        data: current.data && closed.data ? incidents : undefined,
        error: current.error ?? closed.error,
        isPending: current.isPending || closed.isPending,
        isSuccess: current.isSuccess && closed.isSuccess,
    };
}

type CandidatePage = CandidateView[] | { items: CandidateView[]; total?: number | null; next_cursor?: string | null };

export function useCandidates(enabled = true) {
    const session = useSession();
    const result = useInfiniteQuery<CandidatePage, Error, InfiniteData<CandidatePage>, QueryKey, string | null>({
        queryKey: supportKey(session.env, "incidents", "candidates"),
        queryFn: ({ pageParam }) =>
            supportRequest<CandidatePage>(session, "GET", `/admin/support/agent/incident-candidates${query({ cursor: pageParam ?? undefined })}`),
        initialPageParam: null,
        getNextPageParam: (last) => (Array.isArray(last) ? null : (last.next_cursor ?? null)),
        enabled,
        staleTime: 30_000,
        retry: (count, error) => !(error instanceof SupportError && error.status < 500) && count < 2,
    });
    const pages = result.data?.pages;
    const candidates = useMemo(() => {
        const seen = new Set<string>();
        return (pages ?? []).flatMap((page) => (Array.isArray(page) ? page : (page.items ?? []))).filter((candidate) => {
            if (candidate.resolved_at || seen.has(candidate.id)) return false;
            seen.add(candidate.id);
            return true;
        });
    }, [pages]);
    const first = pages?.[0];
    const total = first && !Array.isArray(first) && typeof first.total === "number" ? first.total : candidates.length;
    return { ...result, candidates, total };
}

export function useTicketPage(incidentId: string, cursor: string | null) {
    const params = new URLSearchParams({ incident: incidentId, sort: "unread" });
    if (cursor) params.set("cursor", cursor);
    return useSupportQuery<Page<IncidentTicket>>(
        ["tickets", { incident: incidentId, cursor }],
        `/admin/support/tickets?${params.toString()}`,
    );
}

export function findProject(projects: Project[], id: string | null | undefined): Project | undefined {
    if (!id) return undefined;
    return projects.find((project) => project.id === id);
}

export function projectLabel(projects: Project[], id: string | null | undefined): string {
    if (!id) return "No project";
    return findProject(projects, id)?.name ?? (id.length > 12 ? `${id.slice(0, 8)}…` : id);
}

export function isBundles(project: Project | undefined): boolean {
    return project?.release_source === "oneclient_bundles";
}

export function issueLabel(url: string | null | undefined): string | null {
    if (!url) return null;
    const match = /github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)/.exec(url);
    return match ? `${match[1]} #${match[2]}` : url;
}

export function FormField({
    label,
    htmlFor,
    help,
    error,
    children,
    className,
}: {
    label: ReactNode;
    htmlFor?: string;
    help?: ReactNode;
    error?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
            <Label htmlFor={htmlFor}>{label}</Label>
            {children}
            {error ? (
                <p role="alert" className="text-xs text-destructive">
                    {error}
                </p>
            ) : (
                help && <p className="text-xs text-muted-foreground">{help}</p>
            )}
        </div>
    );
}

export function TagInput({
    id,
    values,
    onChange,
    placeholder = "Add…",
    mono,
    disabled,
}: {
    id?: string;
    values: string[];
    onChange: (values: string[]) => void;
    placeholder?: string;
    mono?: boolean;
    disabled?: boolean;
}) {
    const [draft, setDraft] = useState("");

    const commit = () => {
        const next = draft
            .split(/[,\n]/)
            .map((part) => part.trim())
            .filter((part) => part && !values.includes(part));
        if (next.length > 0) onChange([...values, ...next]);
        setDraft("");
    };

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            commit();
        } else if (event.key === "Backspace" && !draft && values.length > 0) {
            onChange(values.slice(0, -1));
        }
    };

    return (
        <div
            className={cn(
                "flex min-h-8 w-full min-w-0 flex-wrap items-center gap-1 rounded-lg border border-input bg-transparent px-1.5 py-1 dark:bg-input/30",
                disabled && "opacity-60",
            )}
        >
            {values.map((value) => (
                <span
                    key={value}
                    className={cn(
                        "inline-flex h-6 max-w-full items-center gap-1 rounded-md bg-muted px-1.5 text-xs",
                        mono && "font-mono",
                    )}
                >
                    <span className="truncate">{value}</span>
                    {!disabled && (
                        <button
                            type="button"
                            onClick={() => onChange(values.filter((item) => item !== value))}
                            className="rounded-sm text-muted-foreground hover:text-foreground"
                            aria-label={`Remove ${value}`}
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
                    onBlur={commit}
                    placeholder={placeholder}
                    className={cn(
                        "h-6 min-w-20 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground",
                        mono && "font-mono",
                    )}
                />
            )}
        </div>
    );
}

export function shortDay(iso: string | null | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return date.toLocaleDateString(undefined, sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" });
}

export function Sparkline({ values, className }: { values: number[] | undefined; className?: string }) {
    if (!values || values.length < 2) return <span className="text-muted-foreground">–</span>;
    const width = 110;
    const height = 24;
    const max = Math.max(1, ...values);
    const step = width / (values.length - 1);
    const points = values.map((value, index) => [index * step, height - 2 - (value / max) * (height - 4)] as const);
    const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const area = `0,${height} ${line} ${width},${height}`;
    return (
        <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`Tickets per hour, last ${values.length} hours: ${values.join(", ")}`}
            className={cn("h-6 w-[110px] text-primary", className)}
        >
            <polygon points={area} className="fill-current opacity-[0.14]" />
            <polyline points={line} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </svg>
    );
}
