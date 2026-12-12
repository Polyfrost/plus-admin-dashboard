import { useState } from "react";
import { ChevronLeft, FileText, Github, Info, Package, Plus, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { MODE_HINTS, MODE_LABELS } from "@/lib/support/copy";
import type { AgentMode, Project, SettingsHistoryRow } from "@/lib/support/types";
import { SupportError } from "@/lib/support/api";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InsetDialog, NotBuilt } from "@/components/support/shared";
import { SaveDialog, useSaveFlow } from "@/components/support/settings/agent/common";
import { useSaveAgent, type AgentConfig } from "@/components/support/settings/agent/data";
import { catName, type Drop } from "@/components/support/settings/agent/CategoryModes";
import { Alert, Card, HUMAN_ONLY, Head, MODE_ORDER, MTable, ModeBadge, ModeSeg, Pill, REPLY_NOUNS, stricter } from "@/components/support/settings/agent/ui";

const NONE = "__none";

interface PendingOverride {
    id: string;
    name: string;
    from: AgentMode | null;
    to: AgentMode | null;
}

function isBundles(project: Project): boolean {
    return project.release_source === "oneclient_bundles";
}

function BugIssues({ project, mode, bugMode }: { project: Project; mode: AgentMode | undefined; bugMode: AgentMode }) {
    if (!project.github_repo && !isBundles(project)) {
        return <span className="text-xs text-muted-foreground">{mode ? "No repo" : "Never filed"}</span>;
    }
    const effective = mode ?? bugMode;
    if (effective === "send") {
        return (
            <Pill tone="green" icon={<Github />}>
                Files directly
            </Pill>
        );
    }
    if (effective === "off") return <span className="text-xs text-muted-foreground">No issues from Frost</span>;
    return (
        <Pill tone="gray" icon={<FileText />}>
            Drafts
        </Pill>
    );
}

const AREA_NOTES: Record<string, string> = {
    "hardware-drivers": "Setup area",
    "network-region": "Setup area",
    "minecraft-account": "Setup area",
    "third-party-mod": "Area · third_party_mod",
    "unsupported-setup": "Policy macros · unsupported",
    "store-cosmetics": "Purchases go to a person",
};

export function ProjectOverrides({
    config,
    projects,
    projectsError,
    history,
    categories,
    drops,
    canEdit,
    canSend,
    focused,
}: {
    config: AgentConfig;
    projects: Project[] | undefined;
    projectsError: unknown;
    history: SettingsHistoryRow[];
    categories: string[];
    drops: Drop[];
    canEdit: boolean;
    canSend: boolean;
    focused: string | null;
}) {
    const save = useSaveAgent();
    const flow = useSaveFlow<PendingOverride>();
    const [adding, setAdding] = useState(false);
    const listed = (projects ?? []).filter((project) => !project.archived);
    const firstOverride = listed.find((project) => project.id in config.project_modes)?.id ?? listed[0]?.id ?? null;
    const [selected, setSelected] = useState<string | null>(null);
    const current = listed.find((project) => project.id === (selected ?? firstOverride)) ?? null;
    const notBuilt = projectsError instanceof SupportError && projectsError.notBuilt;
    const bugMode = config.category_modes.bug ?? config.mode;
    const pending = flow.pending;

    const setter = (id: string) => {
        const row = history.find((entry) => entry.key === `support_agent.project_modes.${id}`);
        if (!row) return "";
        if (row.actor_user_id === null) return "Set by the system";
        return `Set by ${row.actor_name ?? "an admin"}`;
    };

    const note = (project: Project, mode: AgentMode | undefined) => {
        const set = mode ? setter(project.id) : "";
        if (set) return set;
        if (isBundles(project)) return `Follows Bug: ${MODE_LABELS[bugMode].toLowerCase()} · bundled mods are ours`;
        if (AREA_NOTES[project.slug]) return AREA_NOTES[project.slug];
        if (mode) return "";
        if (!project.github_repo) return "Area with no repo";
        return `Follows Bug: ${MODE_LABELS[bugMode].toLowerCase()}`;
    };

    const confirm = (reason: string) => {
        if (!pending) return;
        save.mutate(
            { patch: { project_modes: { [pending.id]: pending.to } }, reason },
            {
                onSuccess: () => {
                    flow.close();
                    setAdding(false);
                    toast.success(pending.to ? `${pending.name} is held at ${MODE_LABELS[pending.to].toLowerCase()}.` : `${pending.name} has no override now.`);
                },
            },
        );
    };

    return (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_440px]">
            <Card>
                <Head
                    icon={<Package />}
                    title="Project overrides"
                    right={
                        canEdit && !notBuilt ? (
                            <Button variant="outline" size="xs" onClick={() => setAdding(true)} disabled={!projects}>
                                <Plus />
                                Add override
                            </Button>
                        ) : null
                    }
                />
                <p className="mt-1 text-xs text-muted-foreground">Bug issues follow the project's mode: drafts in shadow and draft, filed directly in send.</p>
                {notBuilt && <NotBuilt what="Projects" className="mt-3" />}
                <div className="-mx-4 mt-2.5 -mb-4 overflow-x-auto">
                    <MTable heads={[{ label: "Project" }, { label: "Override", width: 280 }, { label: "Bug issues", width: 150 }, { label: "" }]}>
                        {listed.map((project) => {
                            const mode = config.project_modes[project.id];
                            const setting = `support_agent.project_modes.${project.id}`;
                            return (
                                <tr
                                    key={project.id}
                                    data-setting={setting}
                                    data-sel={current?.id === project.id || focused === setting}
                                    onClick={() => setSelected(project.id)}
                                    className="group"
                                >
                                    <td className="font-medium">{project.name}</td>
                                    <td>
                                        {mode ? (
                                            <span className="flex items-center gap-1">
                                                <ModeSeg
                                                    label={`Override for ${project.name}`}
                                                    value={mode}
                                                    disabled={!canEdit}
                                                    locked={!canSend}
                                                    onPick={(to) => flow.start({ id: project.id, name: project.name, from: mode, to })}
                                                />
                                                {canEdit && (
                                                    <Button
                                                        variant="ghost"
                                                        size="icon-xs"
                                                        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                                                        aria-label={`Remove the override for ${project.name}`}
                                                        onClick={() => flow.start({ id: project.id, name: project.name, from: mode, to: null })}
                                                    >
                                                        <X />
                                                    </Button>
                                                )}
                                            </span>
                                        ) : (
                                            <Select
                                                value={NONE}
                                                disabled={!canEdit}
                                                onValueChange={(value) => {
                                                    if (value !== NONE) flow.start({ id: project.id, name: project.name, from: null, to: value as AgentMode });
                                                }}
                                            >
                                                <SelectTrigger size="sm" className="h-7 w-auto gap-1.5 pr-2 pl-2.5 text-[13px]" aria-label={`Override for ${project.name}`}>
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value={NONE}>No override</SelectItem>
                                                    {MODE_ORDER.filter((option) => option !== "send" || canSend).map((option) => (
                                                        <SelectItem key={option} value={option}>
                                                            {MODE_LABELS[option]}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    </td>
                                    <td>
                                        <BugIssues project={project} mode={mode} bugMode={bugMode} />
                                    </td>
                                    <td className="text-xs text-muted-foreground">{note(project, mode)}</td>
                                </tr>
                            );
                        })}
                    </MTable>
                </div>
            </Card>
            <div className="flex min-w-0 flex-col gap-3">
                <Card>
                    <Head icon={<ShieldCheck />} title="Stricter wins" />
                    <p className="mt-1.5 mb-2.5 text-xs leading-4 text-muted-foreground">
                        A ticket gets the stricter of its category's mode and its primary project's mode.
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">Strictest</span>
                        {MODE_ORDER.map((mode, index) => (
                            <span key={mode} className="contents">
                                {index > 0 && <ChevronLeft className="size-3" />}
                                <ModeBadge mode={mode} />
                            </span>
                        ))}
                        <span className="text-xs text-muted-foreground">Loosest</span>
                    </div>
                </Card>
                {current && <ProjectMatrix project={current} config={config} categories={categories} />}
                {current && <Example project={current} config={config} categories={categories} drops={drops} />}
            </div>
            <AddOverride
                open={adding}
                onOpenChange={setAdding}
                projects={listed.filter((project) => !(project.id in config.project_modes))}
                canSend={canSend}
                onPick={(project, mode) => flow.start({ id: project.id, name: project.name, from: null, to: mode })}
            />
            <SaveDialog
                open={flow.open}
                onOpenChange={flow.onOpenChange}
                title={
                    pending
                        ? pending.to === null
                            ? `Remove the override for ${pending.name}?`
                            : `Hold ${pending.name} at ${MODE_LABELS[pending.to].toLowerCase()}?`
                        : ""
                }
                description={
                    pending?.to ? MODE_HINTS[pending.to] : "Its tickets follow their category's mode again, and its bug issues follow the Bug category."
                }
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            >
                {pending && (
                    <p className="text-sm">
                        {pending.from ? MODE_LABELS[pending.from] : "No override"} → {pending.to ? MODE_LABELS[pending.to] : "No override"}
                    </p>
                )}
            </SaveDialog>
        </div>
    );
}

function ProjectMatrix({ project, config, categories }: { project: Project; config: AgentConfig; categories: string[] }) {
    const override = config.project_modes[project.id];
    const rows = categories.filter((category) => !HUMAN_ONLY.has(category));
    return (
        <Card>
            <Head
                title={`${project.name} tickets`}
                right={
                    <span className="text-xs text-muted-foreground">
                        {override ? `${project.name} override: ${MODE_LABELS[override].toLowerCase()}` : "No override"}
                    </span>
                }
            />
            <div className="-mx-4 mt-2 -mb-2">
                <MTable heads={[{ label: "Category" }, { label: "Category mode" }, { label: project.name }, { label: "Effective" }]}>
                    {rows.map((category) => {
                        const mode = config.category_modes[category] ?? config.mode;
                        return (
                            <tr key={category}>
                                <td>{catName(category)}</td>
                                <td>
                                    <ModeBadge mode={mode} />
                                </td>
                                <td>{override ? <ModeBadge mode={override} /> : <span className="text-xs text-muted-foreground">None</span>}</td>
                                <td className="font-medium">
                                    <ModeBadge mode={override ? stricter(mode, override) : mode} />
                                </td>
                            </tr>
                        );
                    })}
                </MTable>
            </div>
        </Card>
    );
}

function Example({ project, config, categories, drops }: { project: Project; config: AgentConfig; categories: string[]; drops: Drop[] }) {
    const override = config.project_modes[project.id];
    const category = categories.find((entry) => !HUMAN_ONLY.has(entry));
    if (!override || !category) return null;
    const mode = config.category_modes[category] ?? config.mode;
    const effective = stricter(mode, override);
    const noun = REPLY_NOUNS[category] ?? catName(category).toLowerCase();
    const back = drops.some((drop) => drop.category === category) ? "back " : "";
    const label = (value: AgentMode) => MODE_LABELS[value].toLowerCase();
    let text: string;
    if (mode === override) {
        text = `${catName(category)} is in ${label(mode)} today anyway. Once an admin puts it ${back}in send, ${project.name} ${noun} tickets still stay in ${label(override)}.`;
    } else if (effective === override) {
        text = `${catName(category)} is in ${label(mode)}, but ${project.name} holds its tickets at ${label(override)}.`;
    } else {
        text = `${catName(category)} is in ${label(mode)}, which is stricter than ${project.name}'s ${label(override)}.`;
    }
    return (
        <Alert tone="info" icon={<Info />} title={`A ${project.name} ${noun} ticket gets ${label(effective)}`}>
            {text}
        </Alert>
    );
}

function AddOverride({
    open,
    onOpenChange,
    projects,
    canSend,
    onPick,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    projects: Project[];
    canSend: boolean;
    onPick: (project: Project, mode: AgentMode) => void;
}) {
    const [id, setId] = useState("");
    const [mode, setMode] = useState<AgentMode>("draft");
    const project = projects.find((entry) => entry.id === id);
    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={420}
            title="Add an override"
            description="The project's tickets get the stricter of this mode and their category's mode."
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button
                        disabled={!project}
                        onClick={() => {
                            if (!project) return;
                            onOpenChange(false);
                            setId("");
                            onPick(project, mode);
                        }}
                    >
                        Add override
                    </Button>
                </>
            }
        >
            <div className="flex flex-col gap-3">
                <Select value={id} onValueChange={setId}>
                    <SelectTrigger className="w-full" aria-label="Project">
                        <SelectValue placeholder="Pick a project" />
                    </SelectTrigger>
                    <SelectContent>
                        {projects.map((entry) => (
                            <SelectItem key={entry.id} value={entry.id}>
                                {entry.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <ModeSeg label="Override mode" value={mode} locked={!canSend} onPick={setMode} />
            </div>
        </InsetDialog>
    );
}
