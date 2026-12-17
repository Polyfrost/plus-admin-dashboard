import { useMemo, useState, type ReactNode } from "react";
import { ListFilter, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SupportError } from "@/lib/support/api";
import { BANDS, SEVERITIES, SORTS, type Facets, type IssueSort } from "@/lib/issues-api";
import { ErrorNote, NotBuilt, Spinner } from "@/components/support/shared";
import { PhoneSheet } from "@/components/support/tools/mobile";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BAND_LABELS, SEVERITY_LABELS, SORT_LABELS } from "@/components/issues/parts";
import type { MyProject } from "@/components/issues/views/common";

export type ListKey = "project" | "repo" | "band" | "severity" | "assignee" | "source";
export type IssueState = "open" | "closed" | "all";

export interface FilterValues {
    project: string[];
    repo: string[];
    band: string[];
    severity: string[];
    data_loss: boolean;
    state: IssueState;
    assignee: string[];
    source: string[];
}

export interface FilterChange {
    list: (key: ListKey, values: string[]) => void;
    patch: (patch: Partial<FilterValues>) => void;
    dataLoss: (on: boolean) => void;
    state: (value: IssueState | undefined) => void;
    clearAll: () => void;
}

interface FacetsQuery {
    data: Facets | undefined;
    isPending: boolean;
    error: unknown;
}

interface Option {
    value: string;
    label: string;
    hint?: string;
}

interface Group {
    heading?: string;
    options: Option[];
}

const STATE_LABELS: Record<IssueState, string> = { open: "Open", closed: "Closed", all: "Open and closed" };
const SOURCE_LABELS: Record<string, string> = { support: "From support", external: "Filed on GitHub" };
const LOSS = "__data_loss";
const MINE = "__mine";

const chipBase =
    "inline-flex h-7 max-w-full shrink-0 items-center gap-1.5 rounded-lg border border-input text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-3.5 [&_svg]:shrink-0";
const chipSet = "border-solid text-foreground dark:bg-input/30";
const chipUnset = "border-dashed px-2.5 text-muted-foreground hover:text-foreground";

function shown(values: string[], groups: Group[]): string {
    const labels = new Map(groups.flatMap((group) => group.options).map((option) => [option.value, option.label]));
    const names = values.map((value) => labels.get(value) ?? value);
    return names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(", ");
}

function MultiChip({
    label,
    values,
    groups,
    onToggle,
    onClear,
    loading,
    error,
    search = true,
    className,
}: {
    label: string;
    values: string[];
    groups: Group[];
    onToggle: (value: string) => void;
    onClear: () => void;
    loading?: boolean;
    error?: unknown;
    search?: boolean;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    const content = (
        <PopoverContent align="start" className="w-64 p-0">
            {error instanceof SupportError && error.notBuilt ? (
                <NotBuilt what={label} className="m-2" />
            ) : error ? (
                <ErrorNote error={error} className="m-2" />
            ) : (
                <Command shouldFilter={search}>
                    {search && <CommandInput placeholder={`Find ${label.toLowerCase()}`} />}
                    <CommandList>
                        {loading ? (
                            <div className="flex justify-center p-3">
                                <Spinner />
                            </div>
                        ) : (
                            <CommandEmpty>Nothing matches.</CommandEmpty>
                        )}
                        {groups.map((group, index) =>
                            group.options.length === 0 ? null : (
                                <div key={group.heading ?? index} className="contents">
                                    {index > 0 && !group.heading && <CommandSeparator />}
                                    <CommandGroup heading={group.heading}>
                                        {group.options.map((option) => (
                                            <CommandItem
                                                key={option.value}
                                                value={`${option.label} ${option.value}`}
                                                data-checked={values.includes(option.value)}
                                                onSelect={() => onToggle(option.value)}
                                            >
                                                <span className="min-w-0 truncate">{option.label}</span>
                                                {option.hint && <span className="ml-auto pl-2 text-xs text-muted-foreground tabular-nums">{option.hint}</span>}
                                            </CommandItem>
                                        ))}
                                    </CommandGroup>
                                </div>
                            ),
                        )}
                    </CommandList>
                </Command>
            )}
        </PopoverContent>
    );
    return (
        <Popover open={open} onOpenChange={setOpen}>
            {values.length ? (
                <span className={cn(chipBase, chipSet, className)}>
                    <button
                        type="button"
                        aria-label={`Clear ${label.toLowerCase()} filter`}
                        className="flex h-full items-center pl-2.5 text-foreground hover:text-muted-foreground"
                        onClick={onClear}
                    >
                        <X />
                    </button>
                    <PopoverTrigger asChild>
                        <button type="button" className="flex h-full min-w-0 items-center gap-1.5 pr-2.5">
                            <span>{label}</span>
                            <span className="max-w-[220px] truncate border-l pl-1.5 font-normal">{shown(values, groups)}</span>
                        </button>
                    </PopoverTrigger>
                </span>
            ) : (
                <PopoverTrigger asChild>
                    <button type="button" className={cn(chipBase, chipUnset, className)}>
                        <Plus />
                        {label}
                    </button>
                </PopoverTrigger>
            )}
            {content}
        </Popover>
    );
}

function useFilterGroups(facets: FacetsQuery, linked: boolean, mine: MyProject[]) {
    return useMemo(() => {
        const data = facets.data;
        const listed = new Set((data?.projects ?? []).map((project) => project.slug));
        const projectGroups: Group[] = [];
        if (mine.length) projectGroups.push({ options: [{ value: MINE, label: "My projects", hint: String(mine.length) }] });
        projectGroups.push({
            heading: "Projects",
            options: [
                ...(data?.projects ?? []).map((project) => ({ value: `p:${project.slug}`, label: project.name, hint: String(project.count) })),
                ...mine.filter((project) => !listed.has(project.slug)).map((project) => ({ value: `p:${project.slug}`, label: project.name, hint: "0" })),
            ],
        });
        projectGroups.push({
            heading: "Repos with no project",
            options: (data?.repos ?? [])
                .filter((repo) => repo.project_slug === null)
                .map((repo) => ({ value: `r:${repo.full_name}`, label: repo.full_name, hint: String(repo.count) })),
        });
        const assigneeGroups: Group[] = [
            {
                options: [
                    { value: "me", label: "Me", hint: linked ? undefined : "Link GitHub first" },
                    { value: "none", label: "Nobody" },
                ],
            },
            {
                heading: "People",
                options: (data?.assignees ?? []).map((person) => ({ value: person.login, label: person.login, hint: String(person.count) })),
            },
        ];
        return { mine: mine.map((project) => project.slug), projectGroups, assigneeGroups };
    }, [facets.data, linked, mine]);
}

const BAND_GROUPS: Group[] = [{ options: BANDS.map((band) => ({ value: band, label: BAND_LABELS[band] })) }];
const SEVERITY_GROUPS: Group[] = [
    { options: SEVERITIES.map((severity) => ({ value: severity, label: SEVERITY_LABELS[severity] })) },
    { heading: "Data loss", options: [{ value: LOSS, label: "Any data loss" }] },
];
const SOURCE_GROUPS: Group[] = [{ options: Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label })) }];
const STATE_GROUPS: Group[] = [{ options: (Object.keys(STATE_LABELS) as IssueState[]).map((value) => ({ value, label: STATE_LABELS[value] })) }];

function toggled(values: string[], value: string): string[] {
    return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function projectValues(values: FilterValues): string[] {
    return [...values.project.map((slug) => `p:${slug}`), ...values.repo.map((repo) => `r:${repo}`)];
}

function useHandlers(values: FilterValues, change: FilterChange, mine: string[]) {
    const toggleProject = (value: string) => {
        if (value === MINE) {
            const all = mine.every((slug) => values.project.includes(slug));
            change.patch({ project: all ? values.project.filter((slug) => !mine.includes(slug)) : [...new Set([...values.project, ...mine])], repo: [] });
            return;
        }
        if (value.startsWith("p:")) change.patch({ project: toggled(values.project, value.slice(2)), repo: [] });
        else change.patch({ project: [], repo: toggled(values.repo, value.slice(2)) });
    };
    const toggleSeverity = (value: string) => {
        if (value === LOSS) change.dataLoss(!values.data_loss);
        else change.list("severity", toggled(values.severity, value));
    };
    return { toggleProject, toggleSeverity };
}

function projectChipValues(values: FilterValues, mine: string[]): string[] {
    const picked = projectValues(values);
    return mine.length && mine.every((slug) => values.project.includes(slug)) ? [MINE, ...picked] : picked;
}

export function IssueFilterChips({
    values,
    change,
    facets,
    mine: myProjects,
    linked,
    aside,
}: {
    values: FilterValues;
    change: FilterChange;
    facets: FacetsQuery;
    mine: MyProject[];
    linked: boolean;
    aside?: ReactNode;
}) {
    const { mine, projectGroups, assigneeGroups } = useFilterGroups(facets, linked, myProjects);
    const { toggleProject, toggleSeverity } = useHandlers(values, change, mine);
    const severityValues = values.data_loss ? [...values.severity, LOSS] : values.severity;
    return (
        <div className="hidden items-center gap-2 md:flex">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
                <MultiChip
                    label="Project"
                    values={projectChipValues(values, mine)}
                    groups={projectGroups}
                    onToggle={toggleProject}
                    onClear={() => change.patch({ project: [], repo: [] })}
                    loading={facets.isPending}
                    error={facets.error}
                />
                <MultiChip
                    label="Priority"
                    values={values.band}
                    groups={BAND_GROUPS}
                    search={false}
                    onToggle={(value) => change.list("band", toggled(values.band, value))}
                    onClear={() => change.list("band", [])}
                />
                <MultiChip
                    label="Severity"
                    values={severityValues}
                    groups={SEVERITY_GROUPS}
                    search={false}
                    onToggle={toggleSeverity}
                    onClear={() => change.patch({ severity: [], data_loss: false })}
                />
                <MultiChip
                    label="State"
                    values={values.state === "open" ? [] : [values.state]}
                    groups={STATE_GROUPS}
                    search={false}
                    onToggle={(value) => change.state(value as IssueState)}
                    onClear={() => change.state(undefined)}
                />
                <MultiChip
                    label="Assignee"
                    values={values.assignee}
                    groups={assigneeGroups}
                    onToggle={(value) => change.list("assignee", toggled(values.assignee, value))}
                    onClear={() => change.list("assignee", [])}
                    loading={facets.isPending}
                    error={facets.error}
                />
                <MultiChip
                    label="Source"
                    values={values.source}
                    groups={SOURCE_GROUPS}
                    search={false}
                    onToggle={(value) => change.list("source", toggled(values.source, value))}
                    onClear={() => change.list("source", [])}
                />
            </div>
            {aside && <div className="ml-auto flex shrink-0 items-center gap-2">{aside}</div>}
        </div>
    );
}

export function SortSelect({ value, onChange, className }: { value: IssueSort; onChange: (value: IssueSort) => void; className?: string }) {
    return (
        <Select value={value} onValueChange={(next) => onChange(next as IssueSort)}>
            <SelectTrigger size="sm" className={cn("h-7 gap-1.5 text-[13px]", className)} aria-label="Sort">
                <ListFilter className="size-3.5" />
                <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
                {SORTS.map((sort) => (
                    <SelectItem key={sort} value={sort}>
                        {SORT_LABELS[sort]}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

export function activeFilterCount(values: FilterValues): number {
    return (
        values.project.length +
        values.repo.length +
        values.band.length +
        values.severity.length +
        (values.data_loss ? 1 : 0) +
        (values.state !== "open" ? 1 : 0) +
        values.assignee.length +
        values.source.length
    );
}

function sheetGroups(groups: Group[]): Group[] {
    const lead = groups.filter((group) => !group.heading).flatMap((group) => group.options);
    return groups
        .filter((group) => group.heading)
        .map((group, index) => (index === 0 ? { ...group, options: [...lead, ...group.options] } : group));
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            aria-pressed={on}
            onClick={onClick}
            className={cn(
                "inline-flex h-7 max-w-full shrink-0 items-center gap-1 rounded-full border px-2.5 text-[13px] font-medium whitespace-nowrap",
                on ? "border-transparent bg-primary text-primary-foreground" : "border-border text-foreground",
            )}
        >
            <span className="truncate">{children}</span>
        </button>
    );
}

function SheetSection({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section aria-label={title} className="flex flex-col gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
            <div className="flex flex-wrap gap-1.5">{children}</div>
        </section>
    );
}

export function PhoneFilterSheet({
    open,
    onOpenChange,
    values,
    change,
    facets,
    mine: myProjects,
    linked,
    sort,
    onSort,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    values: FilterValues;
    change: FilterChange;
    facets: FacetsQuery;
    mine: MyProject[];
    linked: boolean;
    sort: IssueSort;
    onSort: (sort: IssueSort) => void;
}) {
    const { mine, projectGroups, assigneeGroups } = useFilterGroups(facets, linked, myProjects);
    const { toggleProject, toggleSeverity } = useHandlers(values, change, mine);
    const projectPicked = projectChipValues(values, mine);
    const count = activeFilterCount(values);
    const factsError = facets.error instanceof SupportError && facets.error.notBuilt ? <NotBuilt what="Projects and assignees" /> : facets.error ? <ErrorNote error={facets.error} /> : null;
    return (
        <PhoneSheet
            open={open}
            onOpenChange={onOpenChange}
            title="Filters"
            autoFocus={false}
            footer={
                <>
                    <Button variant="outline" className="flex-1" disabled={count === 0} onClick={change.clearAll}>
                        Clear all
                    </Button>
                    <Button className="flex-1" onClick={() => onOpenChange(false)}>
                        Done
                    </Button>
                </>
            }
        >
            <SheetSection title="Sort">
                {SORTS.map((value) => (
                    <Pill key={value} on={sort === value} onClick={() => onSort(value)}>
                        {SORT_LABELS[value]}
                    </Pill>
                ))}
            </SheetSection>
            <SheetSection title="State">
                {(Object.keys(STATE_LABELS) as IssueState[]).map((value) => (
                    <Pill key={value} on={values.state === value} onClick={() => change.state(value === "open" ? undefined : value)}>
                        {STATE_LABELS[value]}
                    </Pill>
                ))}
            </SheetSection>
            <SheetSection title="Priority">
                {BANDS.map((band) => (
                    <Pill key={band} on={values.band.includes(band)} onClick={() => change.list("band", toggled(values.band, band))}>
                        {BAND_LABELS[band]}
                    </Pill>
                ))}
            </SheetSection>
            <SheetSection title="Severity">
                {SEVERITIES.map((severity) => (
                    <Pill key={severity} on={values.severity.includes(severity)} onClick={() => toggleSeverity(severity)}>
                        {SEVERITY_LABELS[severity]}
                    </Pill>
                ))}
                <Pill on={values.data_loss} onClick={() => toggleSeverity(LOSS)}>
                    Any data loss
                </Pill>
            </SheetSection>
            {factsError}
            {facets.isPending && !factsError && (
                <div className="flex justify-center p-3">
                    <Spinner />
                </div>
            )}
            {sheetGroups(projectGroups).map((group) =>
                group.options.length === 0 ? null : (
                    <SheetSection key={group.heading} title={group.heading ?? ""}>
                        {group.options.map((option) => (
                            <Pill key={option.value} on={projectPicked.includes(option.value)} onClick={() => toggleProject(option.value)}>
                                {option.label}
                            </Pill>
                        ))}
                    </SheetSection>
                ),
            )}
            {facets.data && (
                <SheetSection title="Assignee">
                    {assigneeGroups.flatMap((group) => group.options).map((option) => (
                        <Pill key={option.value} on={values.assignee.includes(option.value)} onClick={() => change.list("assignee", toggled(values.assignee, option.value))}>
                            {option.label}
                        </Pill>
                    ))}
                </SheetSection>
            )}
            <SheetSection title="Source">
                {Object.entries(SOURCE_LABELS).map(([value, label]) => (
                    <Pill key={value} on={values.source.includes(value)} onClick={() => change.list("source", toggled(values.source, value))}>
                        {label}
                    </Pill>
                ))}
            </SheetSection>
        </PhoneSheet>
    );
}
