import type { ReactNode } from "react";
import type { Project } from "@/lib/support/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { isBundles, shortId } from "@/components/support/ticket/sidebar/common";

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

export function projectOptions(projects: Project[] | undefined, ticketProjectIds: string[]): { id: string; name: string }[] {
    if (!projects) return ticketProjectIds.map((id) => ({ id, name: shortId(id) }));
    const first = ticketProjectIds
        .map((id) => projects.find((project) => project.id === id))
        .filter((project): project is Project => !!project);
    const rest = projects.filter((project) => !project.archived && !ticketProjectIds.includes(project.id));
    return [...first, ...rest].map((project) => ({ id: project.id, name: project.name }));
}

export function ProjectSelect({
    id,
    value,
    onChange,
    options,
    placeholder = "Pick a project",
}: {
    id?: string;
    value: string;
    onChange: (value: string) => void;
    options: { id: string; name: string }[];
    placeholder?: string;
}) {
    return (
        <Select value={value || undefined} onValueChange={onChange} disabled={options.length === 0}>
            <SelectTrigger id={id} className="w-full">
                <SelectValue placeholder={options.length === 0 ? "No projects to pick from" : placeholder} />
            </SelectTrigger>
            <SelectContent>
                {options.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                        {option.name}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

export function ModField({
    id,
    project,
    value,
    onChange,
    required = true,
}: {
    id: string;
    project: Project | undefined;
    value: string;
    onChange: (value: string) => void;
    required?: boolean;
}) {
    if (!isBundles(project)) return null;
    const mods = project?.mod_ids ?? [];
    return (
        <FormField
            label={required ? "Mod" : "Mod (optional)"}
            htmlFor={id}
            help="OneClient bundles holds many mods, so name the one with the fix."
        >
            {mods.length > 0 ? (
                <Select value={value || undefined} onValueChange={onChange}>
                    <SelectTrigger id={id} className="w-full">
                        <SelectValue placeholder="Pick a mod" />
                    </SelectTrigger>
                    <SelectContent>
                        {mods.map((mod) => (
                            <SelectItem key={mod} value={mod}>
                                {mod}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            ) : (
                <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Mod ID, like sodium" />
            )}
        </FormField>
    );
}
