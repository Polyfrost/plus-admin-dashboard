import { useMemo, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SupportError } from "@/lib/support/api";
import { CATEGORIES, CATEGORY_LABELS, CHANNEL_LABELS, LANGUAGES, SOURCES } from "@/lib/support/copy";
import type { SupportAccess } from "@/lib/support/access";
import type { Channel, TicketSummary } from "@/lib/support/types";
import { ErrorNote, NotBuilt, Spinner } from "@/components/support/shared";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useActiveIncidents, useProjects } from "@/components/support/queue/data";
import {
    AGENT_SHOWS,
    AGENT_SHOW_LABELS,
    OWNERSHIP_FILTERS,
    OWNERSHIP_LABELS,
    parseList,
    parseShows,
    toggleListed,
    type AgentShow,
    type OwnershipFilter,
    type QueueSearch,
    type QueueTab,
} from "@/components/support/queue/search";

interface Option {
    value: string;
    label: string;
}

const chipBase =
    "inline-flex h-7 max-w-full shrink-0 items-center gap-1.5 rounded-lg border border-input text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-3.5 [&_svg]:shrink-0";
const chipSet = "border-solid text-foreground dark:bg-input/30";
const chipUnset = "border-dashed px-2.5 text-muted-foreground hover:text-foreground";

function FilterChip({
    label,
    value,
    options,
    onChange,
    loading,
    error,
    custom,
    multiple,
    className,
}: {
    className?: string;
    label: string;
    value: string | undefined;
    options: Option[];
    onChange: (value: string | undefined) => void;
    loading?: boolean;
    error?: unknown;
    custom?: boolean;
    multiple?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [text, setText] = useState("");
    const picked = multiple ? parseList(value) : value ? [value] : [];
    const current = picked.map((item) => options.find((option) => option.value === item)?.label ?? item).join(", ");
    const typed = text.trim();
    const showCustom = custom && typed && !options.some((option) => option.value === typed);
    const pick = (next: string | undefined) => {
        onChange(multiple && next ? toggleListed(value, next) : next);
        if (!multiple) setOpen(false);
        setText("");
    };
    return (
        <Popover open={open} onOpenChange={setOpen}>
            {value ? (
                <span className={cn(chipBase, chipSet, className)}>
                    <button
                        type="button"
                        aria-label={`Clear ${label.toLowerCase()} filter`}
                        className="flex h-full items-center pl-2.5 text-foreground hover:text-muted-foreground"
                        onClick={() => onChange(undefined)}
                    >
                        <X />
                    </button>
                    <PopoverTrigger asChild>
                        <button type="button" className="flex h-full min-w-0 items-center gap-1.5 pr-2.5">
                            <span>{label}</span>
                            <span className="truncate border-l pl-1.5 font-normal">{current}</span>
                        </button>
                    </PopoverTrigger>
                </span>
            ) : (
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        className={cn(chipBase, chipUnset, className)}
                    >
                        <Plus />
                        {label}
                    </button>
                </PopoverTrigger>
            )}
            <PopoverContent align="start" className="w-64 p-0">
                {error instanceof SupportError && error.notBuilt ? (
                    <NotBuilt what={label} className="m-2" />
                ) : error ? (
                    <ErrorNote error={error} className="m-2" />
                ) : (
                    <Command shouldFilter>
                        <CommandInput placeholder={`Find ${label.toLowerCase()}`} value={text} onValueChange={setText} />
                        <CommandList>
                            {loading ? (
                                <div className="flex justify-center p-3">
                                    <Spinner />
                                </div>
                            ) : (
                                <CommandEmpty>{custom ? "Type to use your own." : "Nothing matches."}</CommandEmpty>
                            )}
                            {showCustom && (
                                <CommandGroup forceMount>
                                    <CommandItem value={`custom ${typed}`} forceMount onSelect={() => pick(typed)}>
                                        Use "{typed}"
                                    </CommandItem>
                                </CommandGroup>
                            )}
                            <CommandGroup>
                                {options.map((option) => (
                                    <CommandItem
                                        key={option.value}
                                        value={`${option.label} ${option.value}`}
                                        data-checked={picked.includes(option.value)}
                                        onSelect={() => pick(option.value)}
                                    >
                                        {option.label}
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                )}
            </PopoverContent>
        </Popover>
    );
}

function ShowsChip({ value, onChange }: { value: AgentShow[]; onChange: (value: AgentShow[]) => void }) {
    const toggle = (show: AgentShow, on: boolean) =>
        onChange(on ? AGENT_SHOWS.filter((item) => item === show || value.includes(item)) : value.filter((item) => item !== show));
    const menu = (
        <DropdownMenuContent align="start">
            {AGENT_SHOWS.map((show) => (
                <DropdownMenuCheckboxItem
                    key={show}
                    checked={value.includes(show)}
                    onCheckedChange={(on) => toggle(show, on === true)}
                    onSelect={(event) => event.preventDefault()}
                >
                    {AGENT_SHOW_LABELS[show]}
                </DropdownMenuCheckboxItem>
            ))}
        </DropdownMenuContent>
    );
    if (value.length === 0) {
        return (
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <button type="button" className={cn(chipBase, chipUnset)}>
                        <Plus />
                        Shows
                    </button>
                </DropdownMenuTrigger>
                {menu}
            </DropdownMenu>
        );
    }
    return (
        <DropdownMenu>
            <span className={cn(chipBase, chipSet)}>
                <button
                    type="button"
                    aria-label="Clear shows filter"
                    className="flex h-full items-center pl-2.5 text-foreground hover:text-muted-foreground"
                    onClick={() => onChange([])}
                >
                    <X />
                </button>
                <DropdownMenuTrigger asChild>
                    <button type="button" className="flex h-full min-w-0 items-center gap-1.5 pr-2.5">
                        <span>Shows</span>
                        <span className="truncate border-l pl-1.5 font-normal">{value.map((show) => AGENT_SHOW_LABELS[show]).join(", ")}</span>
                    </button>
                </DropdownMenuTrigger>
            </span>
            {menu}
        </DropdownMenu>
    );
}

export function QueueFilters({
    tab,
    search,
    onChange,
    rows,
    access,
    aside,
}: {
    tab: QueueTab;
    search: QueueSearch;
    onChange: (patch: Partial<QueueSearch>) => void;
    rows: TicketSummary[];
    access: SupportAccess;
    aside?: ReactNode;
}) {
    const projects = useProjects();
    const incidents = useActiveIncidents();

    const categoryOptions = useMemo(
        () =>
            CATEGORIES.filter((category) => category !== "appeal" || access.reports).map((category) => ({
                value: category,
                label: CATEGORY_LABELS[category],
            })),
        [access.reports],
    );
    const projectOptions = useMemo(
        () =>
            (Array.isArray(projects.data) ? projects.data : [])
                .filter((project) => !project.archived || project.id === search.project)
                .map((project) => ({ value: project.id, label: project.name })),
        [projects.data, search.project],
    );
    const incidentOptions = useMemo(
        () => (incidents.incidents ?? []).map((incident) => ({ value: incident.id, label: incident.title })),
        [incidents.incidents],
    );
    const assigneeOptions = useMemo(() => {
        const options = new Map<string, string>();
        if (access.userId !== null) options.set(String(access.userId), "Me");
        for (const ticket of rows) {
            if (ticket.assignee_id !== null && !options.has(String(ticket.assignee_id))) {
                options.set(String(ticket.assignee_id), ticket.assignee_name ?? `Staff ${ticket.assignee_id}`);
            }
        }
        return [...options].map(([value, label]) => ({ value, label }));
    }, [rows, access.userId]);
    const tagOptions = useMemo(() => {
        const tags = new Set<string>();
        for (const ticket of rows) for (const tag of ticket.tags) tags.add(tag);
        if (search.tag) tags.add(search.tag);
        for (const tag of parseList(search.exclude_tags)) tags.add(tag);
        return [...tags].sort().map((tag) => ({ value: tag, label: tag }));
    }, [rows, search.tag, search.exclude_tags]);
    const sourceOptions = SOURCES.map((source) => ({ value: source, label: CHANNEL_LABELS[source] }));
    const languageOptions = Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }));

    const category = (
        <FilterChip key="category" className="max-md:order-2" label="Category" value={search.category} options={categoryOptions} onChange={(value) => onChange({ category: value })} />
    );
    const project = (
        <FilterChip
            key="project"
            className="max-md:order-1"
            label="Project"
            value={search.project}
            options={projectOptions}
            loading={projects.isPending}
            error={projects.error}
            onChange={(value) => onChange({ project: value })}
        />
    );
    const incident = (
        <FilterChip
            key="incident"
            className="hidden md:inline-flex"
            label="Incident"
            value={search.incident}
            options={incidentOptions}
            loading={incidents.query.isPending}
            error={incidents.query.error}
            onChange={(value) => onChange({ incident: value })}
        />
    );
    const assignee = (
        <FilterChip
            key="assignee"
            className="hidden md:inline-flex"
            label="Assignee"
            value={search.assignee !== undefined ? String(search.assignee) : undefined}
            options={assigneeOptions}
            onChange={(value) => onChange({ assignee: value ? Number(value) : undefined })}
        />
    );
    const tag = (
        <FilterChip key="tag" className="hidden md:inline-flex" label="Tag" value={search.tag} options={tagOptions} custom onChange={(value) => onChange({ tag: value })} />
    );
    const excludeTags = (
        <FilterChip
            key="exclude_tags"
            className="hidden md:inline-flex"
            label="Without tag"
            value={search.exclude_tags}
            options={tagOptions.filter((option) => !option.value.includes(","))}
            custom
            multiple
            onChange={(value) => onChange({ exclude_tags: value })}
        />
    );
    const source = (
        <FilterChip
            key="source"
            className="max-md:order-3"
            label="Source"
            value={search.source}
            options={sourceOptions}
            onChange={(value) => onChange({ source: value as Channel | undefined })}
        />
    );
    const language = (
        <FilterChip
            key="language"
            className="hidden md:inline-flex"
            label="Language"
            value={search.language}
            options={languageOptions}
            custom
            onChange={(value) => onChange({ language: value })}
        />
    );

    const ownershipTab = tab === "open" || tab === "pending" || tab === "on_hold" || tab === "resolved" || tab === "all";
    const ownership = (
        <FilterChip
            key="ownership"
            className={search.ownership ? undefined : "hidden md:inline-flex"}
            label="Ownership"
            value={search.ownership}
            options={OWNERSHIP_FILTERS.map((value) => ({ value, label: OWNERSHIP_LABELS[value] }))}
            onChange={(value) => onChange({ ownership: value as OwnershipFilter | undefined })}
        />
    );

    let chips: ReactNode[];
    if (tab === "live") {
        chips = [
            category,
            project,
            incident,
            tag,
            excludeTags,
            source,
            language,
            <ShowsChip
                key="shows"
                value={parseShows(search.shows)}
                onChange={(value) => onChange({ shows: value.length ? value.join(",") : undefined })}
            />,
        ];
    } else if (ownershipTab && search.ownership === "stale") {
        chips = [ownership, assignee, project, category];
    } else {
        chips = [category, project, incident, assignee, tag, excludeTags, source, language];
        if (ownershipTab && (access.assign || search.ownership)) chips.unshift(ownership);
    }

    return (
        <div className="flex items-center gap-2 max-md:border-b max-md:px-3 max-md:py-2">
            <div className="flex min-w-0 items-center gap-2 max-md:overflow-x-auto md:flex-wrap">{chips}</div>
            {aside && <div className="ml-auto hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground md:flex [&_svg]:size-3">{aside}</div>}
        </div>
    );
}
