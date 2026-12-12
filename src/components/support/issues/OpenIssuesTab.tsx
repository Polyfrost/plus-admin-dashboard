import { useMemo } from "react";
import { CircleDot, Ellipsis, ExternalLink, GitPullRequest, Github, Hourglass, Lock } from "lucide-react";
import type { SupportAccess } from "@/lib/support/access";
import type { Project } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { QueryState } from "@/components/support/shared";
import { DraftsCard } from "@/components/support/issues/DraftsTab";
import { GithubDownNotice, Notice, Panel, PanelHead, TicketLinks } from "@/components/support/issues/parts";
import { PhoneRow } from "@/components/support/tools/mobile";
import {
    atCap,
    findProject,
    prNumber,
    ticketCount,
    useGithubDown,
    useIssues,
    type IssueRow,
    type IssueSort,
} from "@/components/support/issues/data";

interface Group {
    key: string;
    name: string;
    project: Project | undefined;
    issues: IssueRow[];
    tickets: number;
}

function groupNote(group: Group): string {
    const project = group.project;
    const parts = [`${project?.open_issues ?? group.issues.length} open`];
    if (project?.agent_mode === "shadow" || project?.agent_mode === "draft") parts.push(`drafts while in ${project.agent_mode} mode`);
    else if (project && project.agent_mode !== "off" && typeof project.filed_today === "number") {
        parts.push(
            atCap(project)
                ? `Frost filed ${project.filed_today} of ${project.daily_cap} today`
                : `Frost filed ${project.filed_today} today`,
        );
    }
    return parts.join(" · ");
}

function IssueMenu({ issue }: { issue: IssueRow }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" className="[&_svg:not([class*='size-'])]:size-4" aria-label={`Actions for ${issue.title}`}>
                    <Ellipsis />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                {issue.url && !issue.gone_at && (
                    <DropdownMenuItem asChild>
                        <a href={issue.url} target="_blank" rel="noreferrer">
                            <ExternalLink />
                            Open on GitHub
                        </a>
                    </DropdownMenuItem>
                )}
                {issue.pr_url && (
                    <DropdownMenuItem asChild>
                        <a href={issue.pr_url} target="_blank" rel="noreferrer">
                            <GitPullRequest />
                            Open the PR
                        </a>
                    </DropdownMenuItem>
                )}
                {(issue.ticket_ids?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap gap-2 px-2 py-1.5 text-xs text-muted-foreground">
                        Tickets: <TicketLinks issue={issue} />
                    </div>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function OpenIssuesCard({
    projects,
    project,
    sort,
    mine,
    bare,
}: {
    projects: Project[] | undefined;
    project: string | null;
    sort: IssueSort;
    mine: (project: Project | undefined) => boolean;
    bare?: boolean;
}) {
    const issues = useIssues({ state: "open", project: project ?? undefined });

    const groups = useMemo<Group[]>(() => {
        const map = new Map<string, Group>();
        for (const issue of issues.data ?? []) {
            if (issue.state !== "open") continue;
            const key = issue.project_id ?? "";
            const found = findProject(projects, key);
            const group = map.get(key) ?? { key, name: found?.name ?? issue.repo, project: found, issues: [], tickets: 0 };
            group.issues.push(issue);
            group.tickets += ticketCount(issue) ?? 0;
            map.set(key, group);
        }
        const list = [...map.values()];
        const newest = (a: IssueRow, b: IssueRow) => (b.filed_at ?? b.created_at).localeCompare(a.filed_at ?? a.created_at);
        for (const group of list) {
            group.issues.sort((a, b) => (sort === "tickets" ? (ticketCount(b) ?? 0) - (ticketCount(a) ?? 0) || newest(a, b) : newest(a, b)));
        }
        return list.sort((a, b) => Number(mine(b.project)) - Number(mine(a.project)) || b.tickets - a.tickets || a.name.localeCompare(b.name));
    }, [issues.data, projects, sort]);

    return (
        <Panel className={bare ? "overflow-hidden p-0" : undefined}>
            {!bare && <PanelHead icon={<Github />} title="Open support issues" right={<span className="text-xs text-muted-foreground">Labels support and bug</span>} />}
            <div className={bare ? undefined : "-mx-4 mt-2.5 -mb-4"}>
                <QueryState query={issues} what="Support issues" isEmpty={groups.length === 0} empty="No open support issues.">
                    <table className="w-full table-fixed border-collapse text-[13px]">
                        <colgroup>
                            <col />
                            <col className="w-[70px]" />
                            <col className="w-[120px]" />
                            <col className="w-[44px]" />
                        </colgroup>
                        <thead>
                            <tr className="border-b text-xs text-muted-foreground">
                                <th className="h-8 px-2 pl-3.5 text-left font-medium">Issue</th>
                                <th className="h-8 px-2 text-right font-medium">Tickets</th>
                                <th className="h-8 px-2 text-left font-medium">Open PR</th>
                                <th className="h-8 px-2 pr-3.5">
                                    <span className="sr-only">Actions</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {groups.flatMap((group) => [
                                <tr key={`g-${group.key}`} className="border-b">
                                    <td colSpan={4} className="bg-muted/50 px-3.5 py-[7px]">
                                        <span className="flex items-center gap-2 text-[13px] leading-[18px]">
                                            <span className="font-semibold">{group.name}</span>
                                            <span className="text-xs text-muted-foreground">{groupNote(group)}</span>
                                        </span>
                                    </td>
                                </tr>,
                                ...group.issues.map((issue) => (
                                    <tr key={issue.id} className="border-b last:border-b-0">
                                        <td className="px-2 py-1.5 pl-3.5">
                                            <div className="flex min-w-0 flex-col gap-px">
                                                <span className="truncate">{issue.title}</span>
                                                <span className="text-xs text-muted-foreground">{issue.number ? `#${issue.number}` : issue.repo}</span>
                                            </div>
                                        </td>
                                        <td className="px-2 py-1.5 text-right tabular-nums">{ticketCount(issue) ?? ""}</td>
                                        <td className="px-2 py-1.5 text-right whitespace-nowrap">
                                            {issue.pr_url ? (
                                                <a href={issue.pr_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-[5px] text-xs hover:underline">
                                                    <GitPullRequest className="size-3 text-emerald-600 dark:text-emerald-400" />
                                                    PR {prNumber(issue.pr_url) ?? ""} {issue.pr_state ?? "open"}
                                                </a>
                                            ) : (
                                                <span className="text-xs text-muted-foreground">None yet</span>
                                            )}
                                        </td>
                                        <td className="px-2 py-1.5 pr-3.5 text-right">
                                            <IssueMenu issue={issue} />
                                        </td>
                                    </tr>
                                )),
                            ])}
                        </tbody>
                    </table>
                </QueryState>
            </div>
        </Panel>
    );
}

export function PhoneOpenIssues({ projects }: { projects: Project[] | undefined }) {
    const issues = useIssues({ state: "open" });
    const list = (issues.data ?? [])
        .filter((issue) => issue.state === "open")
        .sort((a, b) => (ticketCount(b) ?? 0) - (ticketCount(a) ?? 0));
    return (
        <QueryState query={issues} what="Support issues" isEmpty={list.length === 0} empty="No open support issues.">
            <ul className="flex flex-col">
                {list.map((issue) => {
                    const count = ticketCount(issue);
                    const pr = prNumber(issue.pr_url);
                    return (
                        <PhoneRow key={issue.id} lead={<CircleDot className="mt-px size-4 shrink-0 text-muted-foreground" />}>
                            {issue.url ? (
                                <a href={issue.url} target="_blank" rel="noreferrer" className="font-medium break-words hover:underline">
                                    {issue.title}
                                </a>
                            ) : (
                                <span className="font-medium break-words">{issue.title}</span>
                            )}
                            <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                {findProject(projects, issue.project_id)?.name ?? issue.repo}
                                {issue.number ? ` · #${issue.number}` : ""}
                                {count !== null && ` · ${count} ${count === 1 ? "ticket" : "tickets"}`}
                            </span>
                            {pr && (
                                <span className="flex items-center gap-[5px] text-xs">
                                    <GitPullRequest className="size-3 text-emerald-600 dark:text-emerald-400" />
                                    PR {pr} {issue.pr_state ?? "open"}
                                </span>
                            )}
                        </PhoneRow>
                    );
                })}
            </ul>
        </QueryState>
    );
}

export function MaintainedOnly({ names }: { names: string[] }) {
    if (names.length === 0) return null;
    return (
        <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-input/30 px-2.5 text-[13px] font-medium whitespace-nowrap [&>svg]:size-3.5">
                <Lock />
                Project
                <span className="border-l pl-1.5 font-normal">{names.join(", ")}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="size-3 shrink-0" />
                Only the projects you maintain
            </span>
        </div>
    );
}

export function OpenIssuesTab({
    access,
    projects,
    project,
    sort,
}: {
    access: SupportAccess;
    projects: Project[] | undefined;
    project: string | null;
    sort: IssueSort;
}) {
    const mine = (item: Project | undefined) =>
        !!item && access.userId !== null && item.maintainer_ids.includes(access.userId);
    const capped = (projects ?? []).filter((item) => atCap(item) && (!project || item.id === project) && (!access.devOnly || mine(item)));
    const showDrafts = !access.devOnly;
    const github = useGithubDown(showDrafts);

    return (
        <>
            {access.devOnly && <MaintainedOnly names={(projects ?? []).filter((item) => mine(item)).map((item) => item.name)} />}
            {showDrafts && github && <GithubDownNotice health={github} />}
            {capped.map((item) => (
                <Notice
                    key={item.id}
                    tone="warn"
                    icon={<Hourglass />}
                    title={`${item.name} hit today's cap: ${item.filed_today} of ${item.daily_cap} issues Frost filed`}
                    description={`New ${item.name} issues wait here as drafts until 00:00 UTC. Filing one by hand still works.`}
                />
            ))}
            <div className={showDrafts ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_600px]" : "grid items-start gap-4"}>
                {showDrafts && <DraftsCard access={access} projects={projects} project={project} />}
                <OpenIssuesCard projects={projects} project={project} sort={sort} mine={mine} bare={access.devOnly} />
            </div>
        </>
    );
}
