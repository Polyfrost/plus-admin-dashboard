import { useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Lock, Shield, Upload } from "lucide-react";
import { useInvalidateSupport, useSupportQuery, projectsOf } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { usePageCrumb } from "@/lib/support/crumbs";
import { useStreamEvent } from "@/lib/support/events";
import type { Page as ListPage, Project, TestBuild } from "@/lib/support/types";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QueryState } from "@/components/support/shared";
import { BuildGroup, ExpiredCards, PhoneBuildList, type BuildActions } from "@/components/support/test-builds/BuildGroup";
import { PhonePills, PhoneTopAction } from "@/components/support/tools/mobile";
import { FixVersionDialog, MarkBadDialog, UploadDialog, type UploadStart } from "@/components/support/test-builds/BuildDialogs";
import {
    TABS,
    buildState,
    endedAt,
    inTab,
    isOutstanding,
    joinNames,
    latestOutcome,
    maintains,
    outsideOnly,
    playerName,
    shortId,
    tabCount,
    ticketLabel,
    type Tab,
} from "@/components/support/test-builds/model";

function listOf(data: TestBuild[] | ListPage<TestBuild> | undefined): TestBuild[] {
    if (!data) return [];
    return Array.isArray(data) ? data : data.items ?? [];
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
    return (
        <div className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <span className="text-[13px] text-muted-foreground">{label}</span>
            <span className="text-2xl leading-8 font-semibold tracking-[-0.02em] tabular-nums">{value}</span>
            <span className="truncate text-xs leading-4 text-muted-foreground">{hint}</span>
        </div>
    );
}

export function TestBuildsPage() {
    const access = useSupportAccess();
    const allowed = access.view || access.dev;
    const search = useSearch({ from: "/support/test-builds" });
    const navigate = useNavigate({ from: "/support/test-builds" });
    const tab: Tab = search.tab ?? "outstanding";
    const [selected, setSelected] = useState<string | null>(null);
    const invalidate = useInvalidateSupport();
    const [versionFor, setVersionFor] = useState<TestBuild | null>(null);
    const [badFor, setBadFor] = useState<TestBuild | null>(null);
    const [uploading, setUploading] = useState<UploadStart | null>(null);
    usePageCrumb(tab === "outstanding" ? null : TABS.find((item) => item.id === tab)?.label);

    const builds = useSupportQuery<TestBuild[] | ListPage<TestBuild>>(["test-builds"], allowed ? "/admin/support/test-builds" : null);
    const projects = useSupportQuery<Project[]>(["projects"], allowed ? "/admin/support/projects" : null, {
        select: projectsOf,
        staleTime: 5 * 60_000,
    });

    const list = listOf(builds.data);
    useStreamEvent((event, data) => {
        if (event === "test_build_updated") {
            void invalidate("test-builds");
            return;
        }
        const reply = event === "message" && data.author_kind === "contact" && !data.internal;
        const ticketId = event === "ticket_updated" ? (data.ticket as { id?: unknown } | undefined)?.id : data.ticket_id;
        if ((event === "ticket_updated" || reply) && list.some((build) => build.ticket_id === ticketId)) void invalidate("test-builds");
    });
    const projectList = Array.isArray(projects.data) ? projects.data : [];
    const projectById = useMemo(() => new Map(projectList.map((item) => [item.id, item])), [projectList]);
    const nameOf = (build: TestBuild) =>
        build.project_name ?? projectById.get(build.project_id)?.name ?? `Project ${shortId(build.project_id)}`;

    const maintained = projectList.filter((item) => !item.archived && maintains(item, access));
    const uploadOptions = access.dev ? maintained.map((item) => ({ id: item.id, name: item.name })) : [];
    const canUploadAny = uploadOptions.length > 0;

    const counts: Record<Tab, number> = {
        outstanding: tabCount(list, "outstanding"),
        bad: tabCount(list, "bad"),
        expired: tabCount(list, "expired"),
        all: list.length,
    };

    const outstanding = list.filter((build) => isOutstanding(build));
    const expiring = outstanding.filter((build) => buildState(build) === "soon");
    const bad = list.filter((build) => build.bad);
    const noted = bad.reduce((sum, build) => sum + (build.ticket_numbers?.length || 1), 0);
    const outcomes = outstanding.map(latestOutcome);
    const fixed = outcomes.filter((outcome) => outcome === "fixed").length;
    const broken = outcomes.filter((outcome) => outcome === "still_broken").length;
    const newProblem = outcomes.filter((outcome) => outcome === "new_problem").length;
    const outstandingProjects = [...new Set(outstanding.map(nameOf))];
    const expiringNames = expiring.map((build) => playerName(build) ?? build.label);

    const groups = useMemo(() => {
        const shown = list
            .filter((build) => inTab(build, tab))
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        const byProject = new Map<string, { name: string; builds: TestBuild[] }>();
        for (const build of shown) {
            const group = byProject.get(build.project_id) ?? { name: nameOf(build), builds: [] };
            group.builds.push(build);
            byProject.set(build.project_id, group);
        }
        return [...byProject.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
    }, [list, tab, projectById]);

    const canUploadFor = (build: TestBuild) => access.dev && maintains(projectById.get(build.project_id), access);
    const actions: BuildActions = {
        canSetVersion: (build) => canUploadFor(build) && !build.released_at,
        canMarkBad: (build) => !build.bad && (access.manage || canUploadFor(build)),
        canUpload: canUploadFor,
        onSetVersion: setVersionFor,
        onMarkBad: setBadFor,
        onUpload: (build) =>
            setUploading({
                ticketId: build.ticket_id,
                ticketLabel: [ticketLabel(build), playerName(build)].filter(Boolean).join(" · "),
                projectId: build.project_id,
            }),
    };

    if (!allowed) {
        return (
            <Page className="max-w-none gap-4">
                <PageHeader title="Test builds" />
                <p className="text-sm text-muted-foreground">You need support access to see test builds.</p>
            </Page>
        );
    }

    const outsideNotes = groups
        .map(([id, group]) => {
            if (!outsideOnly(projectById.get(id))) return null;
            const mods = [...new Set(group.builds.map((build) => build.mod_id).filter((mod): mod is string => !!mod))];
            return mods.length > 0 ? joinNames(mods.map((mod) => mod.charAt(0).toUpperCase() + mod.slice(1))) : group.name;
        })
        .filter((name): name is string => !!name);

    const headerAction = canUploadAny ? (
        <Button onClick={() => setUploading({})}>
            <Upload />
            Upload test build
        </Button>
    ) : (
        <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled>
                <Upload />
                Upload test build
            </Button>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="size-3" />
                Uploading needs Support dev for the project
            </span>
        </div>
    );

    const pick = (value: string) => void navigate({ search: { tab: value === "outstanding" ? undefined : (value as Tab) } });
    const emptyText = canUploadAny ? "No test builds yet. Upload one for a ticket in your project." : "No test builds yet. Maintainers upload them for their projects.";
    const phoneBuilds = list
        .filter((build) => (tab === "outstanding" ? isOutstanding(build) : inTab(build, tab)))
        .sort((a, b) => (tab === "expired" ? endedAt(b) - endedAt(a) : new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));

    return (
        <Page className="max-w-none gap-0 p-0 md:gap-4 md:p-6">
            {canUploadAny && (
                <PhoneTopAction>
                    <Button variant="ghost" size="icon-sm" aria-label="Upload test build" onClick={() => setUploading({})}>
                        <Upload />
                    </Button>
                </PhoneTopAction>
            )}
            <div className="flex flex-col md:hidden">
                <PhonePills
                    pills={TABS.filter((item) => item.id !== "all").map((item) => ({
                        id: item.id,
                        label: item.label,
                        count: builds.data !== undefined ? counts[item.id] : null,
                    }))}
                    active={tab}
                    onPick={pick}
                />
                {builds.isPending || builds.error || phoneBuilds.length === 0 ? (
                    <div className="p-3">
                        <QueryState query={builds} what="Test builds" rows={5} isEmpty={list.length === 0} empty={emptyText}>
                            <div className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                                {tab === "bad" ? "No builds are marked bad." : tab === "expired" ? "No expired builds." : "No outstanding builds."}
                            </div>
                        </QueryState>
                    </div>
                ) : (
                    <PhoneBuildList builds={phoneBuilds} actions={actions} projectName={nameOf} />
                )}
            </div>
            <div className="hidden md:contents">
                <PageHeader
                    title="Test builds"
                    description="Who has which build and what they said, so you know who to follow up with."
                    actions={headerAction}
                />
                <div className="flex flex-wrap items-center gap-3">
                    <Tabs value={tab} onValueChange={pick} className="max-w-full">
                        <TabsList className="max-w-full overflow-x-auto">
                            {TABS.map((item) => (
                                <TabsTrigger key={item.id} value={item.id} className="group/tab px-2.5">
                                    {item.label}
                                    {item.id !== "all" && builds.data !== undefined && (
                                        <span className="text-xs text-muted-foreground tabular-nums group-data-active/tab:text-foreground">
                                            {counts[item.id]}
                                        </span>
                                    )}
                                </TabsTrigger>
                            ))}
                        </TabsList>
                    </Tabs>
                    {access.devOnly && (
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground sm:ml-auto">
                            <Shield className="size-3 shrink-0" />
                            {maintained.length > 0
                                ? `You see builds for the projects you maintain: ${maintained.map((item) => item.name).join(", ")}`
                                : "You see builds for the projects you maintain."}
                        </span>
                    )}
                </div>
                <QueryState
                    query={builds}
                    what="Test builds"
                    rows={5}
                    isEmpty={list.length === 0}
                    empty={emptyText}
                >
                    {tab !== "expired" && (
                        <div className="hidden gap-3 md:grid md:grid-cols-2 xl:grid-cols-4">
                            <Stat
                                label="Outstanding"
                                value={outstanding.length}
                                hint={outstandingProjects.length === 1 ? `Players on a ${outstandingProjects[0]} test build` : "Players on a test build"}
                            />
                            <Stat
                                label="Links expiring in 3 days"
                                value={expiring.length}
                                hint={expiring.length === 0 ? "None soon" : joinNames(expiringNames)}
                            />
                            <Stat
                                label="Marked bad"
                                value={bad.length}
                                hint={bad.length === 0 ? "None" : `Noted on ${noted} ${noted === 1 ? "ticket" : "tickets"}`}
                            />
                            <Stat
                                label="Reported back"
                                value={`${fixed + broken + newProblem} of ${outstanding.length}`}
                                hint={`${fixed} fixed, ${broken} still broken${newProblem > 0 ? `, ${newProblem} new problem` : ""}`}
                            />
                        </div>
                    )}
                    {groups.length === 0 ? (
                        <div className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                            {tab === "bad" ? "No builds are marked bad." : tab === "expired" ? "No expired builds." : "No outstanding builds."}
                        </div>
                    ) : tab === "expired" ? (
                        <ExpiredCards
                            builds={groups.flatMap(([, group]) => group.builds).sort((a, b) => endedAt(a) - endedAt(b))}
                            actions={actions}
                            projectName={nameOf}
                        />
                    ) : (
                        groups.map(([id, group]) => (
                            <BuildGroup
                                key={id}
                                name={group.name}
                                builds={group.builds}
                                selected={selected}
                                onSelect={setSelected}
                                actions={actions}
                            />
                        ))
                    )}
                    {outsideNotes.length > 0 && tab !== "expired" && (
                        <span className="-mt-1.5 text-xs text-muted-foreground">
                            {outsideNotes.map((name) => `${name} builds come from its outside maintainer.`).join(" ")}
                        </span>
                    )}
                </QueryState>
            </div>
            <FixVersionDialog
                build={versionFor}
                project={versionFor ? projectById.get(versionFor.project_id) : undefined}
                onClose={() => setVersionFor(null)}
            />
            <MarkBadDialog build={badFor} onClose={() => setBadFor(null)} />
            <UploadDialog start={uploading} onClose={() => setUploading(null)} options={uploadOptions} projects={projectList} />
        </Page>
    );
}
