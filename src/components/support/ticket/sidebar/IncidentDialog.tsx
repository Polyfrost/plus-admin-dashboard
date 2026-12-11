import { useMemo, useState } from "react";
import { Search, Siren } from "lucide-react";
import { toast } from "sonner";
import type { Session } from "@/lib/session";
import { query, supportRequest, useSupportQuery } from "@/lib/support/api";
import type { Incident, NewIncident, Page, TicketDetail } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ErrorNote, InsetDialog, QueryState, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { TkBadge } from "@/components/support/ticket/ui";
import { useAction, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField, ProjectSelect, projectOptions } from "@/components/support/ticket/sidebar/fields";
import { RadioRow } from "@/components/support/ticket/sidebar/ui";

const DEFAULT_MESSAGE = "We know about this one and are working on a fix. We'll message you here when it's out.";

type Match = { kind: "log" | "text" | "category"; sure: boolean; unchecked?: boolean; missed?: boolean } | null;

export function incidentList(data: Incident[] | Page<Incident> | undefined): Incident[] {
    if (!data) return [];
    return Array.isArray(data) ? data : data.items ?? [];
}

export function useActiveIncidents(enabled = true) {
    return useSupportQuery<Incident[] | Page<Incident>>(
        ["incidents", { status: "active" }],
        enabled ? `/admin/support/incidents${query({ status: "active" })}` : null,
        { staleTime: 60_000 },
    );
}

const LEADING_FLAGS = /^\(\?([imsuxUR]+)\)/;

const WORD_EDGE = "[^\\p{L}\\p{N}_]";

function signatureHits(pattern: string, text: string): boolean | null {
    const inline = LEADING_FLAGS.exec(pattern);
    const flags = new Set(["m", ...(inline?.[1] ?? "")]);
    if (flags.has("x") || flags.has("U")) return null;
    const source = inline ? pattern.slice(inline[0].length) : pattern;
    try {
        return new RegExp(source, [...flags].filter((flag) => "ims".includes(flag)).join("")).test(text);
    } catch {
        return null;
    }
}

function signaturesHit(patterns: string[], text: string): boolean | null {
    if (!text) return false;
    let unsure = false;
    for (const pattern of patterns) {
        const hit = signatureHits(pattern, text);
        if (hit) return true;
        if (hit === null) unsure = true;
    }
    return unsure ? null : false;
}

function keywordsHit(keywords: string[], text: string): boolean {
    const words = keywords.map((word) => word.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"));
    return new RegExp(`(?:^|${WORD_EDGE})(?:${words.join("|")})(?:$|${WORD_EDGE})`, "iu").test(text);
}

function entries(list: string[] | undefined): string[] {
    return (list ?? []).map((entry) => entry.trim()).filter(Boolean);
}

function firstContactText(ticket: TicketDetail): string {
    const contact = ticket.messages.filter((message) => message.author_kind === "contact");
    if (contact.length === 0) return "";
    return contact.reduce((first, message) => (message.id < first.id ? message : first)).content;
}

function matchOf(incident: Incident, ticket: TicketDetail): Match {
    const rule = incident.match;
    if (!rule) return null;
    const categories = entries(rule.categories);
    const keywords = entries(rule.keywords);
    const modIds = entries(rule.log_mods).map((id) => id.toLowerCase());
    const signatures = entries(rule.log_signatures);
    if (!categories.length && !keywords.length && !modIds.length && !signatures.length) return null;
    if (categories.length && !(ticket.category && categories.includes(ticket.category))) return null;
    if (keywords.length && !keywordsHit(keywords, firstContactText(ticket))) return null;
    const log = ticket.log_summary;
    if (modIds.length) {
        const pool = new Set(
            [...(log?.mods?.polyfrost ?? []), ...(log?.mods?.bundled ?? []), ...(log?.mods?.player_added ?? [])].map((mod) =>
                (typeof mod === "string" ? mod : mod.id).trim().toLowerCase(),
            ),
        );
        if (!modIds.every((id) => pool.has(id))) return null;
    }
    if (signatures.length) {
        if (!log) return null;
        const logText = [...(log.signatures ?? []), log.suspected?.id ?? log.suspected_mod ?? ""].join("\n");
        const hit = signaturesHit(signatures, logText);
        return { kind: "log", sure: false, unchecked: hit === null, missed: hit === false };
    }
    const kind = modIds.length ? "log" : keywords.length ? "text" : "category";
    return { kind, sure: true };
}

function matchRank(match: Match): number {
    if (!match) return 0;
    if (match.sure) return 3;
    return match.missed ? 1 : 2;
}

function matchDescription(match: Match): string | undefined {
    if (!match) return undefined;
    if (match.unchecked) return "Might match. One of its log patterns can't be checked here.";
    if (match.missed) return "Might match. Its log patterns aren't in the log summary, but the full log may still have them.";
    if (!match.sure) return "Might match. Its log patterns were only checked against the log summary.";
    if (match.kind === "log") return "Matches this ticket's log";
    if (match.kind === "text") return "Matches the player's first message";
    return "Matches this ticket's category";
}

export function IncidentDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket } = useTicket();
    const action = useAction();
    const incidents = useActiveIncidents(open);
    const projects = useProjects();
    const options = projectOptions(projects.data, ticket.project_ids);

    const [mode, setMode] = useState<"existing" | "new">("existing");
    const [search, setSearch] = useState("");
    const [picked, setPicked] = useState<string | null>(null);
    const [title, setTitle] = useState(ticket.subject);
    const [projectId, setProjectId] = useState(ticket.project_ids[0] ?? "");
    const [message, setMessage] = useState(DEFAULT_MESSAGE);

    const ranked = useMemo(
        () =>
            incidentList(incidents.data)
                .map((incident) => ({ incident, match: matchOf(incident, ticket) }))
                .sort((a, b) => matchRank(b.match) - matchRank(a.match) || b.incident.created_at.localeCompare(a.incident.created_at)),
        [incidents.data, ticket],
    );
    const typed = search.trim().toLowerCase();
    const shown = typed ? ranked.filter(({ incident }) => incident.title.toLowerCase().includes(typed)) : ranked;
    const selected =
        picked !== null
            ? shown.some(({ incident }) => incident.id === picked)
                ? picked
                : null
            : shown.find(({ match }) => match?.sure)?.incident.id ?? null;

    const persona = ticket.persona ?? "Frost";
    const keeper = ticket.ownership === "agent" ? `${persona} keeps it and answers follow-ups from the incident.` : "Its owner stays the same.";

    const attach = (session: Session, id: string) =>
        supportRequest(session, "POST", `/admin/support/incidents/${id}/tickets`, { ticket_ids: [ticket.id] });

    const close = (next: boolean) => {
        if (!next) {
            setMode("existing");
            setSearch("");
            setPicked(null);
            action.setError(null);
        }
        onOpenChange(next);
    };

    const submit = async () => {
        const result = await action.run(
            "incident",
            async (session) => {
                if (mode === "existing") {
                    if (!selected) return null;
                    await attach(session, selected);
                    return selected;
                }
                const body: NewIncident = {
                    title: title.trim(),
                    project_id: projectId || null,
                    public_message: message.trim(),
                    ticket_ids: [ticket.id],
                };
                const created = await supportRequest<Incident>(session, "POST", "/admin/support/incidents", body);
                return created.id;
            },
            [["incidents"]],
        );
        if (result.ok && result.value) {
            toast.success("Added to the incident. The player gets its public message.");
            close(false);
        }
    };

    const valid = mode === "existing" ? !!selected : !!title.trim() && !!message.trim();

    return (
        <InsetDialog
            open={open}
            onOpenChange={close}
            width={mode === "existing" ? 420 : 440}
            autoFocus={mode !== "existing"}
            title={mode === "existing" ? `Add #${ticket.number} to an incident` : "New incident"}
            description={mode === "new" ? `#${ticket.number} joins it as the first ticket.` : undefined}
            footer={
                <>
                    {mode === "existing" ? (
                        <Button size="sm" variant="ghost" onClick={() => setMode("new")}>
                            This is a new problem
                        </Button>
                    ) : (
                        <Button size="sm" variant="ghost" onClick={() => setMode("existing")}>
                            Pick an active one
                        </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => close(false)}>
                        Cancel
                    </Button>
                    <Button size="sm" onClick={() => void submit()} disabled={!valid || action.busy !== null}>
                        {action.busy ? <Spinner /> : mode === "new" ? <Siren /> : null}
                        {mode === "existing" ? "Add" : "Create and add"}
                    </Button>
                </>
            }
        >
            {mode === "existing" ? (
                <>
                    <label className="flex h-8 items-center gap-2 rounded-lg border border-input px-2.5 text-sm dark:bg-input/30 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                        <Search className="size-4 shrink-0 text-muted-foreground" />
                        <input
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Find an active incident"
                            aria-label="Find an active incident"
                            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
                        />
                    </label>
                    <QueryState
                        query={incidents}
                        what="Incidents"
                        isEmpty={ranked.length === 0}
                        empty="No active incidents. If this is a new problem, make one."
                    >
                        {shown.length === 0 ? (
                            <span className="text-[13px] text-muted-foreground">No active incident matches "{search.trim()}".</span>
                        ) : (
                            <div role="radiogroup" aria-label="Active incidents" className="flex flex-col gap-1.5">
                                {shown.map(({ incident, match }) => (
                                    <RadioRow
                                        key={incident.id}
                                        selected={selected === incident.id}
                                        onSelect={() => setPicked(incident.id)}
                                        title={
                                            <>
                                                <span className="min-w-0 truncate">{incident.title}</span>
                                                {match && (
                                                    <TkBadge tone={match.sure ? "green" : "amber"} square>
                                                        {match.sure ? "Match" : "Maybe"}
                                                    </TkBadge>
                                                )}
                                            </>
                                        }
                                        description={
                                            matchDescription(match) ??
                                            (typeof incident.ticket_count === "number"
                                                ? `${incident.ticket_count} ${incident.ticket_count === 1 ? "ticket" : "tickets"}`
                                                : undefined)
                                        }
                                    />
                                ))}
                            </div>
                        )}
                    </QueryState>
                    <span className="text-xs leading-4 text-muted-foreground">The player gets the public message and the ticket moves to On hold. {keeper}</span>
                </>
            ) : (
                <>
                    <FormField label="Title" htmlFor="incident-title">
                        <Input id="incident-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} autoFocus />
                    </FormField>
                    <FormField label="Project" htmlFor="incident-project">
                        <ProjectSelect id="incident-project" value={projectId} onChange={setProjectId} options={options} placeholder="No project" />
                    </FormField>
                    <FormField
                        label="Public message"
                        htmlFor="incident-message"
                        help="Every ticket that joins gets this. Set the match rule and banner on the incident page."
                    >
                        <Textarea id="incident-message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={4000} />
                    </FormField>
                </>
            )}
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
