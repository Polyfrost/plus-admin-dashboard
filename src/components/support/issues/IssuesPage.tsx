import { useMemo, useState } from "react";
import { Link, useSearch } from "@tanstack/react-router";
import { ChevronDown, ListFilter, Plus, Rocket, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSupportAccess } from "@/lib/support/access";
import { useTopBarItems } from "@/lib/support/crumbs";
import type { Project } from "@/lib/support/types";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useProjects } from "@/components/support/ticket/sidebar/common";
import { useProjectModes, withModes } from "@/components/support/settings/agent/data";
import { NeedsYouTab, PhoneNeedsYou } from "@/components/support/issues/NeedsYouTab";
import { OpenIssuesTab, PhoneOpenIssues } from "@/components/support/issues/OpenIssuesTab";
import { PhoneDrafts } from "@/components/support/issues/DraftsTab";
import { PhonePills, PhoneTopAction, type PhonePill } from "@/components/support/tools/mobile";
import { ShippedDialog, canShip } from "@/components/support/settings/projects/ShippedDialog";
import {
    ISSUE_TABS,
    useIssues,
    useNeedsYou,
    type IssueSort,
    type IssuesTab,
} from "@/components/support/issues/data";

function ProjectFilter({
    projects,
    value,
    onChange,
}: {
    projects: Project[];
    value: string | null;
    onChange: (value: string | null) => void;
}) {
    const picked = projects.find((project) => project.id === value);
    if (picked) {
        return (
            <button
                type="button"
                onClick={() => onChange(null)}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-input/30 px-2.5 text-[13px] font-medium whitespace-nowrap"
                aria-label="Clear the project filter"
            >
                <X className="size-3.5" />
                Project
                <span className="border-l pl-1.5 font-normal">{picked.name}</span>
            </button>
        );
    }
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-input px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground hover:text-foreground"
                >
                    <Plus className="size-3.5" />
                    Project
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                {projects.map((project) => (
                    <DropdownMenuItem key={project.id} onSelect={() => onChange(project.id)}>
                        {project.name}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function ShipButton({ projects, phone, onPick }: { projects: Project[]; phone?: boolean; onPick: (project: Project) => void }) {
    const button = phone ? (
        <Button variant="ghost" size="icon-sm" aria-label="Shipped now" onClick={projects.length === 1 ? () => onPick(projects[0]) : undefined}>
            <Rocket />
        </Button>
    ) : (
        <Button variant="outline" size="sm" onClick={projects.length === 1 ? () => onPick(projects[0]) : undefined}>
            <Rocket />
            Shipped now
            {projects.length > 1 && <ChevronDown />}
        </Button>
    );
    if (projects.length === 1) return button;
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                {projects.map((project) => (
                    <DropdownMenuItem key={project.id} onSelect={() => onPick(project)}>
                        {project.name}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export function IssuesPage() {
    const search = useSearch({ from: "/support/issues" });
    const access = useSupportAccess();
    useTopBarItems({ status: false });
    const projectQuery = useProjects();
    const modes = useProjectModes(!access.devOnly);
    const projects = useMemo(
        () => ({ data: projectQuery.data ? withModes(projectQuery.data as Project[], modes) : undefined }),
        [projectQuery.data, modes],
    );
    const needsYou = useNeedsYou();
    const drafts = useIssues({ state: "draft", project: undefined }, !access.devOnly);
    const [project, setProject] = useState<string | null>(null);
    const [sort, setSort] = useState<IssueSort>("tickets");
    const view = search.tab ?? "issues";
    const active: IssuesTab = view === "needs-you" ? "needs-you" : "issues";
    const count = needsYou.data?.length;
    const projectList = ((projects.data ?? []) as Project[]).filter((item) => !item.archived && item.github_repo);
    const maintainer = projectList.some((item) => access.userId !== null && item.maintainer_ids.includes(access.userId));
    const shippable = ((projects.data ?? []) as Project[]).filter((item) => canShip(item, access));
    const [shipping, setShipping] = useState<Project | null>(null);
    const [phonePick, setPhonePick] = useState<string | null>(null);
    const phoneView = phonePick ?? (view === "needs-you" ? "needs-you" : access.devOnly || view === "open" ? "open" : "drafts");
    const draftCount = drafts.data ? drafts.data.filter((issue) => issue.state === "draft").length : null;
    const pills: PhonePill[] = [
        ...(access.devOnly ? [{ id: "open", label: "Issues" }] : [{ id: "drafts", label: "Drafts", count: draftCount }, { id: "open", label: "Open" }]),
        ...(maintainer || shippable.length > 0 || (count ?? 0) > 0 || view === "needs-you" ? [{ id: "needs-you", label: "Needs you", count: count ?? null }] : []),
    ];

    return (
        <Page className="min-h-full max-w-none gap-0 p-0 md:gap-4 md:p-6">
            <div className="hidden md:block">
                <PageHeader
                    title="Issues"
                    description="Bugs filed from tickets to the project's GitHub repo."
                    actions={
                        active === "issues" ? (
                            <>
                                {!access.devOnly && <ProjectFilter projects={projectList} value={project} onChange={setProject} />}
                                <Select value={sort} onValueChange={(value) => setSort(value as IssueSort)}>
                                    <SelectTrigger size="sm" className="h-7 gap-1.5 text-[13px]" aria-label="Sort">
                                        <ListFilter className="size-3.5" />
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent align="end">
                                        <SelectItem value="tickets">Linked tickets, most first</SelectItem>
                                        <SelectItem value="newest">Newest first</SelectItem>
                                    </SelectContent>
                                </Select>
                            </>
                        ) : shippable.length > 0 ? (
                            <ShipButton projects={shippable} onPick={setShipping} />
                        ) : undefined
                    }
                />
            </div>
            <nav aria-label="Sections" className="hidden gap-1 overflow-x-auto border-b md:flex">
                {ISSUE_TABS.map((tab) => (
                    <Link
                        key={tab.id}
                        to="/support/issues"
                        search={{ tab: tab.id === "issues" ? undefined : tab.id }}
                        aria-current={tab.id === active ? "page" : undefined}
                        className={cn(
                            "-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                            tab.id === active
                                ? "border-primary text-foreground"
                                : "border-transparent text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {tab.label}
                        {tab.id === "needs-you" && count !== undefined && (
                            <span className="inline-flex h-[18px] items-center rounded-full bg-muted px-1.5 text-xs text-muted-foreground tabular-nums">
                                {count}
                            </span>
                        )}
                    </Link>
                ))}
            </nav>
            <div className="hidden md:contents">
                {active === "issues" && <OpenIssuesTab access={access} projects={projects.data as Project[] | undefined} project={project} sort={sort} />}
                {active === "needs-you" && <NeedsYouTab needsYou={needsYou} access={access} projects={projects.data as Project[] | undefined} />}
            </div>
            {phoneView === "needs-you" && shippable.length > 0 && (
                <PhoneTopAction>
                    <ShipButton projects={shippable} phone onPick={setShipping} />
                </PhoneTopAction>
            )}
            <div className="flex flex-col md:hidden">
                <PhonePills
                    pills={pills}
                    active={phoneView}
                    onPick={setPhonePick}
                />
                {phoneView === "needs-you" && <PhoneNeedsYou needsYou={needsYou} access={access} projects={projects.data as Project[] | undefined} />}
                {phoneView === "drafts" && <PhoneDrafts access={access} projects={projects.data as Project[] | undefined} />}
                {phoneView === "open" && <PhoneOpenIssues projects={projects.data as Project[] | undefined} />}
            </div>
            <ShippedDialog project={shipping} onClose={() => setShipping(null)} />
        </Page>
    );
}
