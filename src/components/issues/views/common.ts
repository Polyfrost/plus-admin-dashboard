import { useMemo } from "react";
import { projectsOf, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import type { Project } from "@/lib/support/types";
import { useIssueViews, type Facets, type IssueAccess, type IssueFilters, type IssueSort, type SavedView } from "@/lib/issues-api";
import { filtersOf, hasExplicitFilters, type IssuesSearch } from "@/components/issues/search";

export const BUILT_IN_SLUGS = ["needs-you", "next", "all-open", "drafts"] as const;

export type BuiltInSlug = (typeof BUILT_IN_SLUGS)[number];

export const BUILT_IN_NAMES: Record<BuiltInSlug, string> = {
    "needs-you": "Needs you",
    next: "What to work on next",
    "all-open": "All open",
    drafts: "Drafts",
};

export const DEFAULT_VIEW: BuiltInSlug = "all-open";

const HIDDEN_KEYS = ["needs_you", "drafts", "no_open_pr", "my_projects"] as const;

export function isBuiltIn(slug: string | undefined): slug is BuiltInSlug {
    return !!slug && (BUILT_IN_SLUGS as readonly string[]).includes(slug);
}

export function viewLink(slug: string): string {
    const { origin, pathname } = window.location;
    return `${origin}${pathname}#/issues?view=${encodeURIComponent(slug)}`;
}

function filled(value: unknown): boolean {
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "string") return value.trim() !== "";
    return value === true;
}

export function hasOwnFilters(search: IssuesSearch): boolean {
    return hasExplicitFilters(search);
}

export function viewProjects(filters: IssueFilters, mine: readonly string[]): string[] {
    const own = filters.project ?? [];
    return filters.my_projects ? [...new Set([...own, ...mine])] : own;
}

export interface MyProject {
    slug: string;
    name: string;
}

export function useMyProjects(facets: Facets | undefined): MyProject[] {
    const support = useSupportAccess();
    const projects = useSupportQuery<Project[]>(["projects"], support.dev ? "/admin/support/projects" : null, {
        staleTime: 5 * 60_000,
        select: projectsOf,
    });
    return useMemo(() => {
        const found = new Map<string, MyProject>();
        for (const project of facets?.projects ?? []) {
            if (project.mine) found.set(project.slug, { slug: project.slug, name: project.name });
        }
        for (const project of projects.data ?? []) {
            if (support.userId !== null && project.maintainer_ids.includes(support.userId) && !found.has(project.slug)) {
                found.set(project.slug, { slug: project.slug, name: project.name });
            }
        }
        return [...found.values()];
    }, [facets, projects.data, support.userId]);
}

export function useActiveView(search: IssuesSearch, enabled = true) {
    const views = useIssueViews(enabled);
    const items = views.data?.items ?? [];
    const slug = search.view ?? (hasOwnFilters(search) ? undefined : DEFAULT_VIEW);
    const listed = slug ? items.find((view) => view.slug === slug) : undefined;
    const linked = useSupportQuery<SavedView>(
        ["issues", "views", "one", slug],
        views.data && slug && !listed && !isBuiltIn(slug) ? `/admin/issues/views/${encodeURIComponent(slug)}` : null,
        { staleTime: 30_000, retry: false },
    );
    return { views, items, slug, view: listed ?? linked.data };
}

export function savableFilters(
    view: SavedView | undefined,
    search: IssuesSearch,
    mine: readonly string[] = [],
): { filters: IssueFilters; sort: IssueSort } {
    const { view: _slug, sort, ...explicit } = filtersOf(search);
    const merged: Record<string, unknown> = { ...(view?.filters ?? {}) };
    if (view) merged.project = viewProjects(view.filters, mine);
    for (const [key, value] of Object.entries(explicit)) {
        if (value !== undefined) merged[key] = value;
    }
    for (const key of HIDDEN_KEYS) delete merged[key];
    for (const [key, value] of Object.entries(merged)) {
        if (!filled(value)) delete merged[key];
    }
    return { filters: merged as IssueFilters, sort: sort ?? view?.sort ?? "score" };
}

export function canEditView(view: SavedView | undefined, access: IssueAccess): boolean {
    if (!view || view.built_in || !access.canSave) return false;
    return view.can_edit;
}
