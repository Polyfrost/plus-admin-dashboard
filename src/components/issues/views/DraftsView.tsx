import { Lock } from "lucide-react";
import { projectsOf, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import type { Project } from "@/lib/support/types";
import { useIsMobile } from "@/hooks/use-mobile";
import { EmptyState } from "@/components/support/shared";
import { DraftsCard, PhoneDrafts } from "@/components/support/issues/DraftsTab";
import { findProject, type IssueRow } from "@/components/support/issues/data";
import { splitList, type IssuesSearch } from "@/components/issues/search";

export function DraftsView({ search }: { search: IssuesSearch }) {
    const access = useSupportAccess();
    const mobile = useIsMobile();
    const reads = access.view || access.dev;
    const projects = useSupportQuery<Project[]>(["projects"], reads ? "/admin/support/projects" : null, {
        staleTime: 5 * 60_000,
        select: projectsOf,
    });

    if (!reads) {
        return (
            <EmptyState
                icon={<Lock />}
                title="Drafts are part of support"
                description="Draft issues come from support tickets, so seeing them needs View support or Support developer."
            />
        );
    }

    const slugs = splitList(search.project);
    const repos = splitList(search.repo);
    const q = search.q?.trim().toLowerCase();
    const match = (issue: IssueRow) => {
        if (slugs.length > 0) {
            const slug = findProject(projects.data, issue.project_id)?.slug;
            if (!slug || !slugs.includes(slug)) return false;
        }
        if (repos.length > 0 && !repos.includes(issue.repo)) return false;
        if (q && !`${issue.title} ${issue.fields.summary ?? ""}`.toLowerCase().includes(q)) return false;
        return true;
    };
    const filtered = slugs.length > 0 || repos.length > 0 || !!q;

    if (mobile) return <PhoneDrafts access={access} projects={projects.data} match={filtered ? match : undefined} />;
    return <DraftsCard access={access} projects={projects.data} project={null} match={filtered ? match : undefined} />;
}
