import { useState, type DragEvent, type KeyboardEvent } from "react";
import { ChevronDown, Github, GripVertical, Lock, Moon, Package, Rocket, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { errorText, isSupportError, supportRequest, useSupportMutation } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { MODE_LABELS } from "@/lib/support/copy";
import type { AgentMode, NewProject, ReleaseSource } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, InsetDialog, InsetSheet, Spinner } from "@/components/support/shared";
import { shortDay } from "@/components/support/incidents/fields";
import { StaffAvatar } from "@/components/support/incidents/parts";
import { AddMaintainerDialog } from "@/components/support/settings/projects/AddMaintainerDialog";
import { patchFor, useSaveAgent, useSaveServerSettings, useServerSettings } from "@/components/support/settings/agent/data";
import { RELEASE_SOURCES, REPO_PATTERN, SLUG_PATTERN, needsRef, refLabel, slugify } from "@/components/support/settings/projects/sources";
import { Field, TagBox, maintainersOf, ticketsLine, type MaintainerInfo, type ProjectView } from "@/components/support/settings/projects/parts";

export type ProjectPart = "repo" | "release";

export type ProjectTarget = { kind: "new" } | { kind: "edit"; project: ProjectView; part?: ProjectPart };

const NO_MODE = "__none";
const MODES: AgentMode[] = ["off", "shadow", "draft", "send"];

export function ProjectEditor({
    target,
    canEdit,
    projects,
    onClose,
    onShip,
}: {
    target: ProjectTarget | null;
    canEdit: boolean;
    projects: ProjectView[];
    onClose: () => void;
    onShip?: () => void;
}) {
    if (!target) return null;
    const part = target.kind === "edit" && canEdit ? target.part : undefined;
    return (
        <EditorBody
            key={target.kind === "edit" ? `${target.project.id}-${part ?? "all"}` : "new"}
            project={target.kind === "edit" ? target.project : null}
            part={part}
            projects={projects}
            canEdit={canEdit}
            onClose={onClose}
            onShip={onShip}
        />
    );
}

function EditorBody({
    project,
    part,
    projects,
    canEdit,
    onClose,
    onShip,
}: {
    project: ProjectView | null;
    part?: ProjectPart;
    projects: ProjectView[];
    canEdit: boolean;
    onClose: () => void;
    onShip?: () => void;
}) {
    const [name, setName] = useState(project?.name ?? "");
    const [slug, setSlug] = useState(project?.slug ?? "");
    const [slugTouched, setSlugTouched] = useState(!!project);
    const [repo, setRepo] = useState(project?.github_repo ?? "");
    const [source, setSource] = useState<ReleaseSource>(project?.release_source ?? "modrinth");
    const [releaseRef, setReleaseRef] = useState(project?.release_ref ?? "");
    const [inBundles, setInBundles] = useState(project?.in_oneclient_bundles ?? false);
    const [modIds, setModIds] = useState<string[]>(project?.mod_ids ?? []);
    const [keywords, setKeywords] = useState<string[]>(project?.keywords ?? []);
    const [mode, setMode] = useState<AgentMode | null>(project?.agent_mode ?? null);
    const [maintainers, setMaintainers] = useState<MaintainerInfo[]>(project ? maintainersOf(project) : []);
    const [adding, setAdding] = useState(false);
    const [dragging, setDragging] = useState<number | null>(null);
    const [touched, setTouched] = useState(false);
    const disabled = !canEdit;
    const access = useSupportAccess();
    const canSetMode = canEdit && access.manage;

    const save = useSupportMutation(
        (session, body: NewProject) =>
            project
                ? supportRequest<ProjectView>(session, "PUT", `/admin/support/projects/${project.id}`, body)
                : supportRequest<ProjectView>(session, "POST", "/admin/support/projects", body),
        [["projects"]],
    );

    const saveMode = useSaveAgent();
    const allow = useSaveServerSettings();
    const busy = save.isPending || saveMode.isPending || allow.isPending;

    const archive = useSupportMutation(
        (session, archived: boolean) =>
            supportRequest<ProjectView>(session, "PUT", `/admin/support/projects/${project!.id}`, { ...body(), archived }),
        [["projects"]],
    );

    const server = useServerSettings(access.admin);
    const allowlist = (access.admin && server.data?.support?.github_repos) || [];
    const repoRefused = isSupportError(save.error, "repo_not_allowed");
    const repoError = (() => {
        if (repoRefused) {
            if (!access.admin) return "Not on the GitHub allowlist. Ask an admin to add it, then save again.";
            if (!server.data) return "Not on the GitHub allowlist.";
            return (
                <>
                    Not on the GitHub allowlist.{" "}
                    <button
                        type="button"
                        className="underline underline-offset-2"
                        disabled={allow.isPending}
                        onClick={() =>
                            allow.mutate(
                                { patch: patchFor("support.github_repos", [...allowlist, repo.trim()]) },
                                { onSuccess: () => save.reset() },
                            )
                        }
                    >
                        Add it
                    </button>
                    , then save again.
                </>
            );
        }
        if (touched && repo.trim() && !REPO_PATTERN.test(repo.trim())) return "Use owner/repo, like Polyfrost/Polydium.";
        return undefined;
    })();
    const slugError = touched && slug && !SLUG_PATTERN.test(slug) ? "Lowercase letters, numbers and dashes only." : undefined;
    const refError =
        touched && needsRef(source) && !releaseRef.trim()
            ? source === "modrinth"
                ? "Add the Modrinth project ID so the release check can run."
                : "Add the repo so the release check can run."
            : touched && source === "github_releases" && releaseRef.trim() && !REPO_PATTERN.test(releaseRef.trim())
              ? "Use owner/repo, like Polyfrost/OneLauncher."
              : undefined;

    const valid =
        !!name.trim() &&
        SLUG_PATTERN.test(slug) &&
        (!repo.trim() || REPO_PATTERN.test(repo.trim())) &&
        (!needsRef(source) || !!releaseRef.trim()) &&
        (source !== "github_releases" || REPO_PATTERN.test(releaseRef.trim()));

    function body(): NewProject {
        return {
            slug,
            name: name.trim(),
            github_repo: repo.trim() || null,
            release_source: source,
            release_ref: needsRef(source) ? releaseRef.trim() || null : null,
            in_oneclient_bundles: source === "oneclient_bundles" ? false : inBundles,
            mod_ids: modIds,
            keywords,
            maintainer_ids: maintainers.map((maintainer) => maintainer.id),
            archived: project?.archived ?? false,
            agent_mode: mode,
        };
    }

    const submit = () => {
        setTouched(true);
        if (!valid) return;
        save.mutate(body(), {
            onSuccess: async (saved) => {
                const id = saved?.id ?? project?.id;
                if (canSetMode && id && mode !== (project?.agent_mode ?? null)) {
                    try {
                        await saveMode.mutateAsync({ patch: { project_modes: { [id]: mode } } });
                    } catch (caught) {
                        if (project) return;
                        toast.error(`The project was added, but its mode override wasn't saved. ${errorText(caught)}`);
                        onClose();
                        return;
                    }
                }
                toast.success(project ? "Project saved." : "Project added.");
                onClose();
            },
        });
    };

    const move = (from: number, to: number) => {
        if (from === to || to < 0 || to >= maintainers.length) return;
        const next = [...maintainers];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        setMaintainers(next);
    };

    const pickSource = (value: ReleaseSource) => {
        setSource(value);
        if (value === "github_releases" && !releaseRef.trim() && REPO_PATTERN.test(repo.trim())) setReleaseRef(repo.trim());
    };

    const knownRepos = [
        ...new Set([...allowlist, ...projects.map((item) => item.github_repo).filter((item): item is string => !!item)]),
    ].sort();
    const people = uniquePeople(projects);

    const nameRow = (
        <div className="flex gap-2.5">
            <Field label="Name" htmlFor="project-name" className="flex-1">
                <Input
                    id="project-name"
                    value={name}
                    disabled={disabled}
                    maxLength={100}
                    className="h-7 text-[13px] md:text-[13px]"
                    onChange={(event) => {
                        setName(event.target.value);
                        if (!slugTouched) setSlug(slugify(event.target.value));
                    }}
                />
            </Field>
            <Field label="Slug" htmlFor="project-slug" error={slugError} className="w-[120px] shrink-0">
                <Input
                    id="project-slug"
                    value={slug}
                    disabled={disabled}
                    className="h-7 text-[13px] md:text-[13px]"
                    aria-invalid={!!slugError}
                    onChange={(event) => {
                        setSlug(event.target.value.toLowerCase());
                        setSlugTouched(true);
                    }}
                />
            </Field>
        </div>
    );

    const repoField = (
        <Field
            label="GitHub repo"
            htmlFor="project-repo"
            error={repoError}
            help="From the GitHub allowlist. Bug issues for this project go here."
        >
            <RepoPicker
                id="project-repo"
                value={repo}
                options={knownRepos}
                invalid={!!repoError}
                disabled={disabled}
                onChange={(value) => {
                    setRepo(value);
                    if (repoRefused) save.reset();
                }}
            />
        </Field>
    );

    const sourceField = (
        <fieldset className="flex min-w-0 flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Release source</legend>
            <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Release source">
                {RELEASE_SOURCES.map((option) => (
                    <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={source === option.id}
                        disabled={disabled}
                        onClick={() => pickSource(option.id)}
                        className={cn(
                            "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-[13px] leading-[18px] transition-colors hover:bg-muted/50 disabled:cursor-not-allowed disabled:hover:bg-transparent",
                            source === option.id && "border-primary bg-primary/[0.07] hover:bg-primary/[0.07]",
                        )}
                    >
                        <span
                            aria-hidden
                            className={cn(
                                "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-input bg-input/30",
                                source === option.id && "border-primary",
                            )}
                        >
                            {source === option.id && <span className="size-2 rounded-full bg-primary" />}
                        </span>
                        <span className="flex min-w-0 flex-col">
                            <span className="text-sm font-medium">{option.label}</span>
                            <span className="text-xs leading-4 text-muted-foreground">{option.hint}</span>
                        </span>
                    </button>
                ))}
            </div>
            {source === "oneclient_bundles" && (
                <p className="text-xs text-muted-foreground">
                    Watches and fixes name the mod, and the check looks for that mod at that version in each bundle.
                </p>
            )}
            {source === "none" && onShip && (
                <div className="flex items-center gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" onClick={onShip}>
                        <Rocket />
                        Shipped now
                    </Button>
                    <span className="text-xs text-muted-foreground">Sends what's waiting on a version of {project?.name}.</span>
                </div>
            )}
        </fieldset>
    );

    const refRow = (
        <>
            {source !== "oneclient_bundles" && (
                <div className="flex items-end gap-2.5">
                    {needsRef(source) ? (
                        <Field label={refLabel(source)} htmlFor="project-ref" error={refError} className="flex-1">
                            <Input
                                id="project-ref"
                                value={releaseRef}
                                disabled={disabled}
                                className="h-7 text-[13px] md:text-[13px]"
                                placeholder={source === "github_releases" ? "Polyfrost/OneLauncher" : "lHc5Ns3E"}
                                aria-invalid={!!refError}
                                onChange={(event) => setReleaseRef(event.target.value)}
                            />
                        </Field>
                    ) : null}
                    <label className={cn("flex h-7 flex-1 items-center gap-2 text-[13px]", refError && "mb-5")}>
                        <Switch checked={inBundles} onCheckedChange={setInBundles} disabled={disabled} />
                        In OneClient bundles
                    </label>
                </div>
            )}
        </>
    );

    const errors = (
        <>
            <ErrorNote error={repoRefused ? null : save.error} />
            {saveMode.error && <ErrorNote error={new Error(`The project saved, but its mode override didn't. ${errorText(saveMode.error)}`)} />}
            <ErrorNote error={archive.error} />
            <ErrorNote error={allow.error} />
        </>
    );

    const saveButton = (size?: "sm") => (
        <Button size={size} onClick={submit} disabled={busy || (touched && !valid)}>
            {busy && <Spinner />}
            Save
        </Button>
    );

    if (part && project) {
        return (
            <InsetDialog
                open
                onOpenChange={(open) => !open && onClose()}
                width={460}
                title={project.name}
                description={part === "release" ? ticketsLine(project) : undefined}
                footer={
                    <>
                        <Button variant="outline" size="sm" onClick={onClose}>
                            Cancel
                        </Button>
                        {saveButton("sm")}
                    </>
                }
            >
                <div className="flex min-w-0 flex-col gap-3">
                    {part === "repo" ? repoField : sourceField}
                    {part === "repo" ? sourceField : refRow}
                    {errors}
                </div>
            </InsetDialog>
        );
    }

    return (
        <InsetSheet
            open
            onOpenChange={(open) => !open && onClose()}
            width={460}
            autoFocus={!project}
            title={project ? project.name : "New project"}
            description={ticketsLine(project)}
            footer={
                <>
                    {canEdit && project && (
                        <Button
                            variant="ghost"
                            disabled={archive.isPending}
                            onClick={() =>
                                archive.mutate(!project.archived, {
                                    onSuccess: () => {
                                        toast.success(project.archived ? "Project restored." : "Project archived.");
                                        onClose();
                                    },
                                })
                            }
                        >
                            {archive.isPending ? <Spinner /> : <Package />}
                            {project.archived ? "Restore" : "Archive"}
                        </Button>
                    )}
                    <span className="ml-auto" />
                    <Button variant="outline" onClick={onClose}>
                        {canEdit ? "Cancel" : "Close"}
                    </Button>
                    {canEdit && saveButton()}
                </>
            }
        >
            {disabled && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex h-5 items-center gap-1 rounded-full bg-muted px-2 font-medium">
                        <Lock className="size-3" aria-hidden />
                        Read only
                    </span>
                    Editing projects needs Manage support rules.
                </p>
            )}
            {nameRow}
            {repoField}
            {sourceField}
            {refRow}
            <div className="flex items-start gap-2.5">
                <Field
                    label="Mod IDs"
                    htmlFor="project-mods"
                    className="flex-1"
                    help={source === "oneclient_bundles" ? "Synced from the bundled mod list. Add a mod ID to another project to move it there." : undefined}
                >
                    <TagBox id="project-mods" values={modIds} onChange={setModIds} mono disabled={disabled || source === "oneclient_bundles"} />
                </Field>
                <Field label="Keywords" htmlFor="project-keywords" className="flex-[1.4]">
                    <TagBox id="project-keywords" values={keywords} onChange={setKeywords} disabled={disabled} />
                </Field>
            </div>
            <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">
                    Maintainers <span className="text-xs font-normal text-muted-foreground">escalations go in this order; anyone away is skipped</span>
                </span>
                {maintainers.length === 0 && <p className="text-xs text-muted-foreground">None yet. Escalations go to the feed.</p>}
                <ol className="flex flex-col gap-1.5">
                    {maintainers.map((maintainer, index) => (
                        <MaintainerRow
                            key={maintainer.id}
                            maintainer={maintainer}
                            index={index}
                            disabled={disabled}
                            dragging={dragging === index}
                            onDragStart={() => setDragging(index)}
                            onDragEnd={() => setDragging(null)}
                            onDrop={() => {
                                if (dragging !== null) move(dragging, index);
                                setDragging(null);
                            }}
                            onMove={(by) => move(index, index + by)}
                            onRemove={() => setMaintainers(maintainers.filter((item) => item.id !== maintainer.id))}
                        />
                    ))}
                </ol>
                {!disabled && (
                    <Button variant="ghost" size="xs" className="w-full" onClick={() => setAdding(true)}>
                        <UserPlus />
                        Add maintainer
                    </Button>
                )}
            </div>
            <Field
                label="Agent mode override"
                htmlFor="project-mode"
                help={
                    canEdit && !access.manage
                        ? "Changing it needs Manage support."
                        : canEdit && !access.admin
                          ? "Stricter than the category mode wins. Only administrators can pick Send."
                          : "Stricter than the category mode wins. Bug issues follow it too."
                }
            >
                <Select value={mode ?? NO_MODE} onValueChange={(value) => setMode(value === NO_MODE ? null : (value as AgentMode))} disabled={!canSetMode}>
                    <SelectTrigger id="project-mode" size="sm" className="w-full text-[13px]">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={NO_MODE}>None</SelectItem>
                        {MODES.map((item) => (
                            <SelectItem key={item} value={item} disabled={item === "send" && !access.admin && project?.agent_mode !== "send"}>
                                {MODE_LABELS[item]}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            {errors}
            {!disabled && (
                <AddMaintainerDialog
                    open={adding}
                    onOpenChange={setAdding}
                    projectName={name.trim() || "this project"}
                    people={people.filter((person) => !maintainers.some((maintainer) => maintainer.id === person.id))}
                    onAdd={(person) => {
                        setMaintainers((current) => (current.some((item) => item.id === person.id) ? current : [...current, person]));
                        setAdding(false);
                    }}
                />
            )}
        </InsetSheet>
    );
}

function uniquePeople(projects: ProjectView[]): MaintainerInfo[] {
    const seen = new Map<number, MaintainerInfo>();
    for (const project of projects) {
        for (const maintainer of maintainersOf(project)) {
            if (!seen.has(maintainer.id) || (!seen.get(maintainer.id)!.name && maintainer.name)) seen.set(maintainer.id, maintainer);
        }
    }
    return [...seen.values()].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
}

function MaintainerRow({
    maintainer,
    index,
    disabled,
    dragging,
    onDragStart,
    onDragEnd,
    onDrop,
    onMove,
    onRemove,
}: {
    maintainer: MaintainerInfo;
    index: number;
    disabled: boolean;
    dragging: boolean;
    onDragStart: () => void;
    onDragEnd: () => void;
    onDrop: () => void;
    onMove: (by: number) => void;
    onRemove: () => void;
}) {
    const label = maintainer.name ?? `User ${maintainer.id}`;
    const away = !!maintainer.away_until && new Date(maintainer.away_until).getTime() > Date.now();

    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === "ArrowUp") {
            event.preventDefault();
            onMove(-1);
        } else if (event.key === "ArrowDown") {
            event.preventDefault();
            onMove(1);
        }
    };

    return (
        <li
            draggable={!disabled}
            onDragStart={(event: DragEvent<HTMLLIElement>) => {
                event.dataTransfer.effectAllowed = "move";
                onDragStart();
            }}
            onDragEnd={onDragEnd}
            onDragOver={(event) => {
                if (!disabled) event.preventDefault();
            }}
            onDrop={(event) => {
                event.preventDefault();
                onDrop();
            }}
            className={cn("flex items-center gap-2 rounded-lg border px-2 py-1.5", dragging && "opacity-50")}
        >
            {!disabled && (
                <button
                    type="button"
                    onKeyDown={onKeyDown}
                    className="cursor-grab rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    aria-label={`Move ${label}. Use the arrow keys.`}
                >
                    <GripVertical className="size-3.5" />
                </button>
            )}
            <span className="w-3 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
            <StaffAvatar name={label} status={away ? "away" : "on"} />
            <span className="min-w-0 flex-1 truncate text-[13px]">{label}</span>
            {away && (
                <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-md bg-amber-500/15 px-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                    <Moon className="size-3" aria-hidden />
                    Away until {shortDay(maintainer.away_until)}
                </span>
            )}
            {!disabled && (
                <Button variant="ghost" size="icon-xs" onClick={onRemove} aria-label={`Remove ${label}`}>
                    <X className="size-4" />
                </Button>
            )}
        </li>
    );
}

function RepoPicker({
    id,
    value,
    options,
    invalid,
    disabled,
    onChange,
}: {
    id: string;
    value: string;
    options: string[];
    invalid: boolean;
    disabled: boolean;
    onChange: (value: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const custom = typed.trim();
    const canUseTyped = REPO_PATTERN.test(custom) && !options.includes(custom);

    const pick = (next: string) => {
        onChange(next);
        setOpen(false);
        setTyped("");
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    id={id}
                    type="button"
                    disabled={disabled}
                    aria-invalid={invalid}
                    className={cn(
                        "flex h-7 w-full min-w-0 items-center gap-1.5 rounded-lg border border-input bg-transparent pr-2 pl-2.5 text-left text-[13px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-input/30",
                        invalid && "border-destructive",
                    )}
                >
                    <Github className={cn("size-3.5 shrink-0", invalid && "text-muted-foreground")} aria-hidden />
                    <span className={cn("min-w-0 flex-1 truncate", !value && "text-muted-foreground")}>{value || "No repo"}</span>
                    {!invalid && <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
                <Command>
                    <CommandInput placeholder="Find a repo or type owner/repo" value={typed} onValueChange={setTyped} />
                    <CommandList>
                        <CommandEmpty>No repo like that on the list.</CommandEmpty>
                        <CommandGroup>
                            {canUseTyped && (
                                <CommandItem value={`use ${custom}`} onSelect={() => pick(custom)}>
                                    <Github />
                                    Use {custom}
                                </CommandItem>
                            )}
                            {options.map((option) => (
                                <CommandItem key={option} value={option} data-checked={option === value} onSelect={() => pick(option)}>
                                    <Github />
                                    {option}
                                </CommandItem>
                            ))}
                            <CommandItem value="no repo" onSelect={() => pick("")}>
                                No repo
                            </CommandItem>
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
