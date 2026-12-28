import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Github, Lock, Plus, Search } from "lucide-react";
import { useSupportAccess } from "@/lib/support/access";
import type { ReleaseSource } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QueryState } from "@/components/support/shared";
import { StaffAvatar } from "@/components/support/incidents/parts";
import { ProjectEditor, type ProjectPart, type ProjectTarget } from "@/components/support/settings/projects/ProjectEditor";
import { useHeaderButtonShown, useNewProjectRequests } from "@/components/support/settings/projects/NewProjectButton";
import { ShippedDialog, canShip } from "@/components/support/settings/projects/ShippedDialog";
import { ReleaseCheck } from "@/components/support/settings/projects/ReleaseCheck";
import { RELEASE_SOURCES, SOURCE_LABELS, repoListError } from "@/components/support/settings/projects/sources";
import { useServerSettings } from "@/components/support/settings/agent/data";
import { Card, Head, Pill } from "@/components/support/settings/agent/ui";
import { ListEditor } from "@/components/support/settings/limits/ListEditor";
import {
    FilterChip,
    KIND_LABELS,
    ModeBadge,
    maintainersOf,
    projectKind,
    repoName,
    useProjectViews,
    type ProjectKind,
    type ProjectView,
} from "@/components/support/settings/projects/parts";

const KIND_OPTIONS = (Object.keys(KIND_LABELS) as ProjectKind[]).map((id) => ({ id, label: KIND_LABELS[id] }));
const SOURCE_OPTIONS = RELEASE_SOURCES.map((source) => ({ id: source.id, label: source.label }));
const SHOW_OPTIONS = [{ id: "archived" as const, label: "Archived" }];

export function ProjectsTab() {
    const access = useSupportAccess();
    const list = useProjectViews();
    const [search, setSearch] = useState("");
    const [kind, setKind] = useState<ProjectKind | null>(null);
    const [source, setSource] = useState<ReleaseSource | null>(null);
    const [show, setShow] = useState<"archived" | null>(null);
    const [target, setTarget] = useState<ProjectTarget | null>(null);
    const [shipping, setShipping] = useState<ProjectView | null>(null);
    const canEdit = access.rules;
    const requests = useNewProjectRequests();
    const headerButton = useHeaderButtonShown();
    const seenRequests = useRef(requests);

    useEffect(() => {
        if (requests === seenRequests.current) return;
        seenRequests.current = requests;
        setTarget({ kind: "new" });
    }, [requests]);

    const shown = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return list.projects
            .filter((project) => show === "archived" || !project.archived)
            .filter((project) => !kind || projectKind(project) === kind)
            .filter((project) => !source || project.release_source === source)
            .filter(
                (project) =>
                    !needle ||
                    project.name.toLowerCase().includes(needle) ||
                    project.slug.includes(needle) ||
                    (project.github_repo ?? "").toLowerCase().includes(needle) ||
                    project.mod_ids.some((mod) => mod.toLowerCase().includes(needle)),
            )
            .sort((a, b) => Number(a.archived) - Number(b.archived));
    }, [list.projects, search, kind, source, show]);

    const selectedId = target?.kind === "edit" ? target.project.id : null;
    const sheetOpen = target !== null && !(target.kind === "edit" && target.part && canEdit);

    return (
        <div className="flex flex-col gap-4">
            {!canEdit && (
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex h-5 items-center gap-1 rounded-full bg-muted px-2 font-medium">
                        <Lock className="size-3" aria-hidden />
                        Read only
                    </span>
                    Editing projects needs Manage support rules.
                </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-60">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    <Input
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search projects"
                        aria-label="Search projects"
                        className="pl-8"
                    />
                </div>
                <FilterChip label="Kind" options={KIND_OPTIONS} value={kind} onChange={setKind} />
                <FilterChip label="Release source" options={SOURCE_OPTIONS} value={source} onChange={setSource} />
                <FilterChip label="Show" options={SHOW_OPTIONS} value={show} onChange={setShow} />
                {canEdit && !headerButton && (
                    <Button className="ml-auto" onClick={() => setTarget({ kind: "new" })}>
                        <Plus />
                        New project
                    </Button>
                )}
            </div>
            <QueryState
                query={list}
                what="Projects"
                isEmpty={shown.length === 0}
                empty={list.projects.length === 0 ? "No projects yet." : "No projects match."}
            >
                <div className={cn("overflow-x-auto rounded-xl border bg-card", sheetOpen && "xl:mr-[460px]")}>
                    <table className="w-full min-w-[820px] table-fixed border-collapse text-sm">
                        <colgroup>
                            <col className="w-[200px]" />
                            <col className="w-[150px]" />
                            <col className="w-[130px]" />
                            <col className="w-[130px]" />
                            <col className="w-[120px]" />
                            <col />
                        </colgroup>
                        <thead>
                            <tr className="border-b text-left text-[13px] whitespace-nowrap [&>th]:h-10 [&>th]:px-2 [&>th]:font-medium [&>th:first-child]:pl-4 [&>th:last-child]:pr-4">
                                <th>Project</th>
                                <th>Repo</th>
                                <th>Release source</th>
                                <th>Maintainers</th>
                                <th>Mode override</th>
                                <th className="text-right">Tickets, 30 d</th>
                            </tr>
                        </thead>
                        <tbody>
                            {shown.map((project) => (
                                <ProjectRow
                                    key={project.id}
                                    project={project}
                                    selected={project.id === selectedId}
                                    onOpen={(part) => setTarget({ kind: "edit", project, part: canEdit ? part : undefined })}
                                />
                            ))}
                        </tbody>
                    </table>
                </div>
            </QueryState>
            {access.admin ? (
                <RepoAllowlist />
            ) : (
                canEdit && <p className="text-xs text-muted-foreground">Repo missing from the GitHub allowlist? Ask an admin to add it.</p>
            )}
            <ReleaseCheck projects={list.projects} />
            <ProjectEditor
                target={target}
                canEdit={canEdit}
                projects={list.projects}
                onClose={() => setTarget(null)}
                onShip={target?.kind === "edit" && canShip(target.project, access) ?() => setShipping(target.project) : undefined}
            />
            <ShippedDialog project={shipping} onClose={() => setShipping(null)} />
        </div>
    );
}

function RepoAllowlist() {
    const server = useServerSettings(true);
    const repos = server.data?.support?.github_repos;
    return (
        <Card>
            <Head
                icon={<Github />}
                title="GitHub allowlist"
                right={
                    <Pill tone="gray" icon={<Lock />}>
                        Needs Administrator
                    </Pill>
                }
            />
            <div className="mt-3">
                <QueryState query={server} what="GitHub allowlist" rows={1}>
                    {repos && (
                        <ListEditor
                            title="Allowed repos"
                            path="support.github_repos"
                            server
                            values={repos}
                            canEdit
                            validate={repoListError}
                            mono
                            description="These repos can be picked for projects, and Frost can search and file issues in them. The support GitHub App also has to be installed on each repo, or searching and filing fail. Removing a repo here doesn't cut Frost off while a project still uses it."
                        />
                    )}
                </QueryState>
            </div>
        </Card>
    );
}

function ProjectRow({ project, selected, onOpen }: { project: ProjectView; selected: boolean; onOpen: (part?: ProjectPart) => void }) {
    const maintainers = maintainersOf(project);
    const outside = maintainers.some((maintainer) => maintainer.outside);
    const sub = project.note ?? null;
    const mod = sub ? null : project.mod_ids[0] ?? null;

    return (
        <tr
            onClick={() => onOpen()}
            className={cn(
                "cursor-pointer border-b last:border-b-0 hover:bg-muted/50 [&>td]:overflow-hidden [&>td]:px-2 [&>td]:py-1.5 [&>td]:align-middle [&>td]:text-ellipsis [&>td]:whitespace-nowrap [&>td:first-child]:pl-4 [&>td:last-child]:pr-4",
                selected && "bg-muted hover:bg-muted",
                project.archived && "[&>td]:opacity-55",
            )}
        >
            <td>
                <div className="flex min-w-0 flex-col gap-px">
                    <button
                        type="button"
                        onClick={(event) => {
                            event.stopPropagation();
                            onOpen();
                        }}
                        className="flex min-w-0 items-center gap-1.5 text-left font-medium outline-none focus-visible:underline"
                    >
                        <span className="truncate">{project.name}</span>
                        {project.archived && (
                            <span className="inline-flex h-5 shrink-0 items-center rounded-md bg-muted px-1.5 text-xs font-medium text-muted-foreground">
                                Archived
                            </span>
                        )}
                    </button>
                    {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
                    {mod && <span className="truncate font-mono text-xs text-muted-foreground">{mod}</span>}
                </div>
            </td>
            <td>
                <CellButton label={`Change the repo for ${project.name}`} onClick={() => onOpen("repo")}>
                    {project.github_repo ? (
                        <>
                            <Github className="size-3.5 shrink-0" aria-hidden />
                            <span className="truncate">{repoName(project.github_repo)}</span>
                        </>
                    ) : (
                        <span className="text-muted-foreground">No repo</span>
                    )}
                </CellButton>
            </td>
            <td>
                <CellButton label={`Change the release source for ${project.name}`} onClick={() => onOpen("release")}>
                    <span className="truncate">{SOURCE_LABELS[project.release_source] ?? project.release_source}</span>
                </CellButton>
            </td>
            <td>
                {maintainers.length > 0 ? (
                    <span className="flex items-center gap-1">
                        {maintainers.map((maintainer) => (
                            <span key={maintainer.id} title={maintainer.name ?? `User ${maintainer.id}`}>
                                <StaffAvatar name={maintainer.name ?? String(maintainer.id)} />
                            </span>
                        ))}
                        {outside && (
                            <span className="inline-flex h-5 shrink-0 items-center rounded-md bg-violet-500/15 px-1.5 text-xs font-medium text-violet-700 dark:text-violet-300">
                                Outside
                            </span>
                        )}
                    </span>
                ) : (
                    <span className="text-muted-foreground">None</span>
                )}
            </td>
            <td>{project.agent_mode ? <ModeBadge mode={project.agent_mode} /> : <span className="text-xs text-muted-foreground">None</span>}</td>
            <td className="text-right tabular-nums">
                {typeof project.ticket_count_30d === "number" ? project.ticket_count_30d.toLocaleString("en-US") : "–"}
            </td>
        </tr>
    );
}

function CellButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            aria-label={label}
            onClick={(event) => {
                event.stopPropagation();
                onClick();
            }}
            className="flex max-w-full min-w-0 items-center gap-1.5 rounded-sm text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
        >
            {children}
        </button>
    );
}
