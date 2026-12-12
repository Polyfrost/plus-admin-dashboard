import { useEffect, useState } from "react";
import { ArrowUp, Plus, X } from "lucide-react";
import {
    CATEGORIES,
    LANGUAGES,
    RESOLUTION_HINTS,
    STATUSES,
    STATUS_LABELS,
    categoryLabel,
    languageLabel,
    resolutionLabel,
    slotLabel,
} from "@/lib/support/copy";
import type { TicketStatus, TicketUpdate } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { Block, Fields, Row, putTicket, projectName, shortId, useAction, useCanWrite, useProjects } from "@/components/support/ticket/sidebar/common";
import { TkBadge } from "@/components/support/ticket/ui";
import { usePhoneSheet } from "@/components/support/ticket/sidebar/ui";

export function TicketFields() {
    const { ticket, access, resolve } = useTicket();
    const canWrite = useCanWrite();
    const action = useAction();
    const projects = useProjects();
    const phone = usePhoneSheet();

    const save = (key: string, body: TicketUpdate) => action.run(key, (session) => putTicket(session, ticket.id, body));

    const changeStatus = (value: string) => {
        const status = value as TicketStatus;
        if (status === ticket.status) return;
        if (status === "resolved") return resolve.open("resolve");
        if (status === "closed") return resolve.open("close");
        void save("status", { status });
    };

    const categories = CATEGORIES.filter((category) => category !== "appeal" || access.reports);
    const discordSlot = ticket.view === "full" && (ticket.source === "discord" || !!ticket.contact?.discord_user_id || ticket.contact_discord === true);

    return (
        <Block title="Ticket" actions={action.busy ? <Spinner className="size-3.5 text-muted-foreground" /> : undefined}>
            <Fields>
                <Row label="Status">
                    {!canWrite ? (
                        <span>{STATUS_LABELS[ticket.status]}</span>
                    ) : (
                        <Select value={ticket.status} onValueChange={changeStatus} disabled={action.busy !== null}>
                            <SelectTrigger size="sm" className="w-full text-[13px]" aria-label="Status">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {STATUSES.map((status) => (
                                    <SelectItem key={status} value={status}>
                                        {STATUS_LABELS[status]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}
                </Row>
                {!phone && ((ticket.view === "full" && canWrite) || ticket.resolution) && (
                    <Row label="Resolution">
                        {ticket.resolution ? (
                            <span className="min-w-0 break-words">
                                {resolutionLabel(ticket.resolution)}
                                {ticket.resolution_detail && <span className="text-muted-foreground"> · {ticket.resolution_detail}</span>}
                            </span>
                        ) : (
                            <span className="text-muted-foreground">Set when resolving</span>
                        )}
                    </Row>
                )}
                {!phone && ticket.view === "full" && ticket.suggested_resolution && (
                    <Row label="Suggested">
                        <span title={RESOLUTION_HINTS[ticket.suggested_resolution]}>{resolutionLabel(ticket.suggested_resolution)}</span>
                        {canWrite && (
                            <Button
                                size="icon-xs"
                                variant="ghost"
                                aria-label="Clear the suggested resolution"
                                disabled={action.busy !== null}
                                onClick={() => void save("suggested", { suggested_resolution: null })}
                            >
                                <X />
                            </Button>
                        )}
                    </Row>
                )}
                <Row label="Category" className={cn(phone && "hidden")}>
                    {canWrite ? (
                        <Select
                            value={ticket.category ?? undefined}
                            onValueChange={(category) => category !== ticket.category && void save("category", { category })}
                            disabled={action.busy !== null}
                        >
                            <SelectTrigger size="sm" className="w-full text-[13px]" aria-label="Category">
                                <SelectValue placeholder="Pick a category" />
                            </SelectTrigger>
                            <SelectContent>
                                {categories.map((category) => (
                                    <SelectItem key={category} value={category}>
                                        {categoryLabel(category)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    ) : (
                        <span>{categoryLabel(ticket.category)}</span>
                    )}
                </Row>
                <ProjectRow
                    canWrite={canWrite && !!projects.data}
                    busy={action.busy !== null}
                    onSave={(project_ids) => void save("projects", { project_ids })}
                    projects={projects}
                    adding={!phone}
                />
                {ticket.view === "full" && !(phone && ticket.tags.length === 0) && (
                    <TagsRow canWrite={canWrite} busy={action.busy !== null} onSave={(tags) => void save("tags", { tags })} adding={!phone} />
                )}
                {ticket.view === "full" && ticket.priority >= 1 && (
                    <Row label="Priority">
                        <TkBadge tone="amber">High</TkBadge>
                        {canWrite && (
                            <Button
                                size="icon-xs"
                                variant="ghost"
                                aria-label="Set normal priority"
                                title="Set normal priority"
                                disabled={action.busy !== null}
                                onClick={() => void save("priority", { priority: 0 })}
                            >
                                <X />
                            </Button>
                        )}
                    </Row>
                )}
                {!phone && ticket.view === "full" && canWrite && (
                    <LanguageRow canWrite={canWrite} busy={action.busy !== null} onSave={(language) => save("language", { language })} />
                )}
                {phone && !canWrite && (
                    <Row label="Owner">
                        <span className="truncate">
                            {ticket.ownership === "agent"
                                ? (ticket.persona ?? "Frost")
                                : (ticket.assignee_name ?? (ticket.assignee_id !== null ? `Staff #${ticket.assignee_id}` : "Up for grabs"))}
                        </span>
                    </Row>
                )}
                {!phone && discordSlot && canWrite && (
                    <Row label="Discord">
                        {ticket.slot === null ? (
                            <span className="text-muted-foreground">Waiting for a free support bot on Discord</span>
                        ) : (
                            <span>{slotLabel(ticket.slot)}</span>
                        )}
                    </Row>
                )}
            </Fields>
            <ErrorNote error={action.error} />
        </Block>
    );
}

function ProjectRow({
    canWrite,
    busy,
    onSave,
    projects,
    adding,
}: {
    canWrite: boolean;
    busy: boolean;
    onSave: (ids: string[]) => void;
    projects: ReturnType<typeof useProjects>;
    adding: boolean;
}) {
    const { ticket } = useTicket();
    const ids = ticket.project_ids;
    const available = (projects.data ?? []).filter((project) => !project.archived && !ids.includes(project.id));

    return (
        <Row label="Project">
            {ids.length === 0 && !canWrite && <span className="text-muted-foreground">None</span>}
            {ids.map((id, index) => {
                const name = projects.data ? projectName(projects.data, id) : shortId(id);
                const badge = (
                    <TkBadge tone="outline" title={index === 0 && ids.length > 1 ? "Primary project" : projects.data ? undefined : id}>
                        <span className="truncate">{name}</span>
                    </TkBadge>
                );
                if (!canWrite) return <span key={id} className="min-w-0">{badge}</span>;
                return (
                    <DropdownMenu key={id}>
                        <DropdownMenuTrigger asChild disabled={busy}>
                            <button type="button" className="min-w-0 rounded-full focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" aria-label={`${name} options`}>
                                {badge}
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                            {index > 0 && (
                                <DropdownMenuItem onSelect={() => onSave([id, ...ids.filter((other) => other !== id)])}>
                                    <ArrowUp />
                                    Make primary
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onSelect={() => onSave(ids.filter((other) => other !== id))}>
                                <X />
                                Remove project
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                );
            })}
            {canWrite && adding && available.length > 0 && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild disabled={busy}>
                        <Button size="icon-xs" variant="ghost" aria-label="Add project">
                            <Plus />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
                        {available.map((project) => (
                            <DropdownMenuItem key={project.id} onSelect={() => onSave([...ids, project.id])}>
                                {project.name}
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
            {projects.error && (
                <span className="w-full text-xs text-muted-foreground">Project names need the projects list, which isn't available yet.</span>
            )}
        </Row>
    );
}

function TagsRow({
    canWrite,
    busy,
    onSave,
    adding: canAdd,
}: {
    canWrite: boolean;
    busy: boolean;
    onSave: (tags: string[]) => void;
    adding: boolean;
}) {
    const { ticket } = useTicket();
    const [adding, setAdding] = useState(false);
    const [value, setValue] = useState("");
    const tags = ticket.tags;

    const add = () => {
        const tag = value.trim().toLowerCase().replace(/\s+/g, "_");
        setValue("");
        setAdding(false);
        if (tag && !tags.includes(tag)) onSave([...tags, tag]);
    };

    return (
        <Row label="Tags">
            {tags.length === 0 && !canWrite && <span className="text-muted-foreground">None</span>}
            {tags.map((tag) =>
                canWrite ? (
                    <DropdownMenu key={tag}>
                        <DropdownMenuTrigger asChild disabled={busy}>
                            <button type="button" className="min-w-0 rounded-full focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" aria-label={`Tag ${tag}`}>
                                <TkBadge>
                                    <span className="truncate">{tag}</span>
                                </TkBadge>
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                            <DropdownMenuItem onSelect={() => onSave(tags.filter((other) => other !== tag))}>
                                <X />
                                Remove tag
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                ) : (
                    <TkBadge key={tag}>
                        <span className="truncate">{tag}</span>
                    </TkBadge>
                ),
            )}
            {canWrite &&
                canAdd &&
                (adding ? (
                    <Input
                        autoFocus
                        value={value}
                        onChange={(event) => setValue(event.target.value)}
                        onBlur={add}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                event.preventDefault();
                                add();
                            }
                            if (event.key === "Escape") {
                                event.stopPropagation();
                                setValue("");
                                setAdding(false);
                            }
                        }}
                        placeholder="New tag"
                        aria-label="New tag"
                        className="h-6 w-28 text-xs"
                        maxLength={64}
                    />
                ) : (
                    <Button size="icon-xs" variant="ghost" aria-label="Add tag" onClick={() => setAdding(true)} disabled={busy}>
                        <Plus />
                    </Button>
                ))}
        </Row>
    );
}

function LanguageRow({
    canWrite,
    busy,
    onSave,
}: {
    canWrite: boolean;
    busy: boolean;
    onSave: (language: string | null) => Promise<{ ok: boolean }>;
}) {
    const { ticket } = useTicket();
    const [value, setValue] = useState(ticket.language ?? "");
    const [editing, setEditing] = useState(false);

    useEffect(() => {
        setValue(ticket.language ?? "");
    }, [ticket.language]);

    const commit = async () => {
        setEditing(false);
        const next = value.trim();
        if (next === (ticket.language ?? "")) return;
        const result = await onSave(next ? next : null);
        if (!result.ok) setValue(ticket.language ?? "");
    };

    if (!canWrite) {
        return (
            <Row label="Language">
                <span>{languageLabel(ticket.language)}</span>
            </Row>
        );
    }

    if (!editing) {
        return (
            <Row label="Language">
                <button
                    type="button"
                    className="rounded-sm text-left hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                    title="Change the language"
                    disabled={busy}
                    onClick={() => setEditing(true)}
                >
                    {languageLabel(ticket.language)}
                </button>
            </Row>
        );
    }

    return (
        <Row label="Language">
            <Input
                autoFocus
                list="support-languages"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                onBlur={() => void commit()}
                onKeyDown={(event) => {
                    if (event.key === "Enter") {
                        event.preventDefault();
                        void commit();
                    }
                    if (event.key === "Escape") {
                        event.stopPropagation();
                        setValue(ticket.language ?? "");
                        setEditing(false);
                    }
                }}
                placeholder="en, de, pt-BR"
                aria-label="Language"
                className="h-7 w-28 text-[13px] md:text-[13px]"
                disabled={busy}
                maxLength={35}
            />
            <span className="text-xs text-muted-foreground">{languageLabel(value || null)}</span>
            <datalist id="support-languages">
                {Object.entries(LANGUAGES).map(([code, name]) => (
                    <option key={code} value={code}>
                        {name}
                    </option>
                ))}
            </datalist>
        </Row>
    );
}
