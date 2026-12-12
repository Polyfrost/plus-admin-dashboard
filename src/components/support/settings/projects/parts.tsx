import { useMemo, type ReactNode } from "react";
import { Check, Plus, X } from "lucide-react";
import { MODE_LABELS } from "@/lib/support/copy";
import type { AgentMode, Project, ReleaseSource } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useProjectList } from "@/components/support/incidents/fields";
import { useStaff } from "@/components/support/queue/data";
import { useProjectModes, withModes } from "@/components/support/settings/agent/data";

export interface MaintainerInfo {
    id: number;
    name: string | null;
    note?: string | null;
    handle?: string | null;
    outside?: boolean;
    away_until?: string | null;
}

export interface ReleaseCheckRow {
    source: ReleaseSource;
    label?: string | null;
    latest: string | null;
    error?: string | null;
    state: "ok" | "behind" | "failed";
    checked_at: string | null;
    retry_at?: string | null;
    watches?: number | null;
}

export interface ProjectView extends Project {
    note?: string | null;
    ticket_count_30d?: number | null;
    release_checks?: ReleaseCheckRow[];
}

export type ProjectKind = "project" | "bundles" | "area";

export const KIND_LABELS: Record<ProjectKind, string> = {
    project: "Projects",
    bundles: "Bundled mods",
    area: "Areas",
};

export function projectKind(project: Project): ProjectKind {
    if (project.release_source === "oneclient_bundles") return "bundles";
    if (!project.github_repo && project.mod_ids.length === 0) return "area";
    return "project";
}

export function useProjectViews() {
    const list = useProjectList();
    const modes = useProjectModes();
    const staff = useStaff(true);
    const projects = useMemo(() => {
        const away = new Map((staff.data?.items ?? []).map((member) => [member.id, member.away_until]));
        return withModes(list.projects as ProjectView[], modes).map((project) =>
            project.maintainers?.length && away.size
                ? {
                      ...project,
                      maintainers: project.maintainers.map((maintainer) =>
                          Object.assign({}, maintainer, { away_until: away.get(maintainer.id) ?? null }),
                      ),
                  }
                : project,
        );
    }, [list.projects, modes, staff.data]);
    return { ...list, projects };
}

export function maintainersOf(project: ProjectView): MaintainerInfo[] {
    if (project.maintainers?.length) return project.maintainers;
    return project.maintainer_ids.map((id, index) => ({ id, name: project.maintainer_names?.[index] ?? null }));
}

export function repoName(repo: string): string {
    return repo.startsWith("Polyfrost/") ? repo.slice("Polyfrost/".length) : repo;
}

export function ticketsLine(project: ProjectView | null): string {
    if (!project) return "A mod, the bundled mods or an area tickets can belong to.";
    const parts = [project.archived ? "Project · archived" : "Project"];
    if (typeof project.ticket_count_30d === "number") {
        parts.push(`${project.ticket_count_30d.toLocaleString("en-US")} ${project.ticket_count_30d === 1 ? "ticket" : "tickets"} in 30 days`);
    }
    return parts.join(" · ");
}

const MODE_TONES: Record<AgentMode, string> = {
    off: "bg-muted text-muted-foreground",
    shadow: "border-border text-foreground",
    draft: "bg-primary/15 text-primary",
    send: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
};

export function ModeBadge({ mode }: { mode: AgentMode }) {
    return (
        <span className={cn("inline-flex h-5 items-center rounded-full border border-transparent px-2 text-xs font-medium", MODE_TONES[mode])}>
            {MODE_LABELS[mode]}
        </span>
    );
}

export function FilterChip<T extends string>({
    label,
    options,
    value,
    onChange,
}: {
    label: string;
    options: { id: T; label: string }[];
    value: T | null;
    onChange: (value: T | null) => void;
}) {
    const picked = options.find((option) => option.id === value);
    if (picked) {
        return (
            <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-input/30 pr-2.5 text-[13px] font-medium whitespace-nowrap">
                <button
                    type="button"
                    onClick={() => onChange(null)}
                    className="flex h-full items-center pl-2.5 text-muted-foreground hover:text-foreground"
                    aria-label={`Clear ${label}`}
                >
                    <X className="size-3.5" />
                </button>
                <DropdownMenu>
                    <DropdownMenuTrigger className="flex h-full items-center gap-1.5 outline-none">
                        {label}
                        <span className="border-l pl-1.5 font-normal">{picked.label}</span>
                    </DropdownMenuTrigger>
                    <FilterMenu options={options} value={value} onChange={onChange} />
                </DropdownMenu>
            </span>
        );
    }
    return (
        <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-input px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground">
                <Plus className="size-3.5" />
                {label}
            </DropdownMenuTrigger>
            <FilterMenu options={options} value={value} onChange={onChange} />
        </DropdownMenu>
    );
}

function FilterMenu<T extends string>({
    options,
    value,
    onChange,
}: {
    options: { id: T; label: string }[];
    value: T | null;
    onChange: (value: T | null) => void;
}) {
    return (
        <DropdownMenuContent align="start">
            {options.map((option) => (
                <DropdownMenuItem key={option.id} onSelect={() => onChange(option.id === value ? null : option.id)}>
                    <Check className={cn(option.id === value ? "opacity-100" : "opacity-0")} />
                    {option.label}
                </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
    );
}

export function TagBox({
    id,
    values,
    onChange,
    mono,
    disabled,
}: {
    id?: string;
    values: string[];
    onChange: (values: string[]) => void;
    mono?: boolean;
    disabled?: boolean;
}) {
    const commit = (input: HTMLInputElement) => {
        const next = input.value
            .split(/[,\n]/)
            .map((part) => part.trim())
            .filter((part) => part && !values.includes(part));
        if (next.length > 0) onChange([...values, ...next]);
        input.value = "";
    };

    return (
        <div
            className={cn(
                "flex min-h-8 w-full min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-input px-2 py-1.5",
                disabled ? "border-dashed bg-transparent" : "bg-transparent dark:bg-input/30",
            )}
        >
            {values.map((value) => (
                <span
                    key={value}
                    className={cn(
                        "inline-flex h-[22px] max-w-full items-center gap-1 rounded-md bg-muted pl-2 text-xs whitespace-nowrap",
                        disabled ? "pr-2" : "pr-1.5",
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
                    placeholder="Add…"
                    onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === ",") {
                            event.preventDefault();
                            commit(event.currentTarget);
                        } else if (event.key === "Backspace" && !event.currentTarget.value && values.length > 0) {
                            onChange(values.slice(0, -1));
                        }
                    }}
                    onBlur={(event) => commit(event.currentTarget)}
                    className="h-[22px] w-12 min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                />
            )}
        </div>
    );
}

export function Field({
    label,
    htmlFor,
    help,
    error,
    className,
    children,
}: {
    label: ReactNode;
    htmlFor?: string;
    help?: ReactNode;
    error?: ReactNode;
    className?: string;
    children: ReactNode;
}) {
    return (
        <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
            <label htmlFor={htmlFor} className="text-sm font-medium">
                {label}
            </label>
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
