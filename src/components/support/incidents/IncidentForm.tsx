import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Siren, X } from "lucide-react";
import { toast } from "sonner";
import { supportRequest, useSupportMutation } from "@/lib/support/api";
import { CATEGORIES, categoryLabel } from "@/lib/support/copy";
import type { NewIncident, RuleMatch } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import {
    FormField,
    useProjectList,
    type CandidateView,
    type IncidentUpdate,
    type IncidentView,
} from "@/components/support/incidents/fields";

export const DEFAULT_PUBLIC_MESSAGE = "We know about this one and are working on a fix. We'll message you here when it's out.";

const NO_PROJECT = "__none";

const EMPTY_MATCH: RuleMatch = { categories: [], keywords: [], log_signatures: [], log_mods: [], first_message_only: false };

function matchIsEmpty(match: RuleMatch): boolean {
    return (
        !match.categories?.length && !match.keywords?.length && !match.log_signatures?.length && !match.log_mods?.length
    );
}

function candidateTitle(candidate: CandidateView): string {
    if (candidate.title) return candidate.title;
    const summary = candidate.summary ?? "";
    const first = summary.split(/(?<=\.)\s/)[0] ?? summary;
    return first.replace(/\.$/, "").slice(0, 200);
}

export function IncidentForm({
    open,
    onOpenChange,
    incident,
    candidate,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    incident?: IncidentView;
    candidate?: CandidateView;
}) {
    return open ? <FormBody incident={incident} candidate={candidate} onDone={() => onOpenChange(false)} /> : null;
}

function FormBody({
    incident,
    candidate,
    onDone,
}: {
    incident?: IncidentView;
    candidate?: CandidateView;
    onDone: () => void;
}) {
    const navigate = useNavigate();
    const { projects } = useProjectList();
    const editing = !!incident;
    const [title, setTitle] = useState(incident?.title ?? (candidate ? candidate.suggested_title ?? candidateTitle(candidate) : ""));
    const [projectId, setProjectId] = useState(incident?.project_id ?? candidate?.project_id ?? "");
    const [outage, setOutage] = useState(incident?.outage ?? false);
    const [showBanner, setShowBanner] = useState(incident?.show_banner ?? true);
    const [message, setMessage] = useState(incident?.public_message ?? candidate?.suggested_message ?? DEFAULT_PUBLIC_MESSAGE);
    const [issueUrl, setIssueUrl] = useState(incident?.github_issue_url ?? candidate?.issue_url ?? "");
    const [statusUrl, setStatusUrl] = useState(incident?.status_url ?? "");
    const [match, setMatch] = useState<RuleMatch>({ ...EMPTY_MATCH, ...(incident?.match ?? candidate?.match ?? {}) });

    const ticketIds = candidate?.ticket_ids ?? [];

    const save = useSupportMutation(
        async (session, _: void) => {
            if (incident) {
                const body: IncidentUpdate = {
                    title: title.trim(),
                    project_id: projectId || null,
                    outage,
                    show_banner: outage ? true : showBanner,
                    github_issue_url: issueUrl.trim() || null,
                    status_url: statusUrl.trim() || null,
                    match,
                };
                return supportRequest<IncidentView>(session, "PUT", `/admin/support/incidents/${incident.id}`, body);
            }
            const body: NewIncident = {
                title: title.trim(),
                project_id: projectId || null,
                outage,
                show_banner: outage ? true : showBanner,
                public_message: message.trim(),
                github_issue_url: issueUrl.trim() || null,
                status_url: statusUrl.trim() || null,
                ...(matchIsEmpty(match) ? {} : { match }),
                ...(ticketIds.length > 0 ? { ticket_ids: ticketIds } : {}),
            };
            const created = await supportRequest<IncidentView>(session, "POST", "/admin/support/incidents", body);
            if (candidate) {
                await supportRequest(session, "DELETE", `/admin/support/agent/incident-candidates/${candidate.id}`).catch(() => undefined);
            }
            return created;
        },
        [["incidents"], ["incident"], ["tickets"], ["feed"]],
    );

    const valid = !!title.trim() && (editing || !!message.trim());

    const submit = () => {
        save.mutate(undefined, {
            onSuccess: (result) => {
                onDone();
                if (editing) {
                    toast.success("Incident saved.");
                } else {
                    toast.success(ticketIds.length > 0 ? "Incident created. The tickets get its public message." : "Incident created.");
                    if (result?.id) void navigate({ to: "/support/incidents/$incidentId", params: { incidentId: result.id } });
                }
            },
        });
    };

    const description = editing
        ? "The public message is edited on the incident page."
        : candidate
          ? candidate.source === "issue"
              ? "From the possible incident an issue raised."
              : "From the possible incident Frost raised."
          : "Every ticket that joins gets the public message and moves to On hold.";

    const matching = candidate?.matching_open ?? null;
    const categoryOnly = !match.keywords?.length && !match.log_signatures?.length && !match.log_mods?.length;
    const matchHelp = matchIsEmpty(match)
        ? "Leave it empty to add tickets by hand only."
        : categoryOnly
          ? "A category alone never joins new tickets. Add a keyword, log or mod."
          : `New tickets that match join on their own.${matching ? ` ${matching} open ${matching === 1 ? "ticket matches" : "tickets match"} now.` : ""}`;

    return (
        <InsetDialog
            open
            onOpenChange={(value) => !value && onDone()}
            width={440}
            title={editing ? "Edit incident" : "New incident"}
            description={description}
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={onDone}>
                        Cancel
                    </Button>
                    <Button size="sm" onClick={submit} disabled={!valid || save.isPending}>
                        {save.isPending ? <Spinner /> : <Siren />}
                        {editing
                            ? "Save"
                            : ticketIds.length > 0
                              ? `Create and add ${ticketIds.length} ${ticketIds.length === 1 ? "ticket" : "tickets"}`
                              : "Create incident"}
                    </Button>
                </>
            }
        >
            <div className="flex min-w-0 flex-col gap-4">
                <FormField label="Title" htmlFor="incident-title">
                    <Input id="incident-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} />
                </FormField>
                <div className="flex gap-2.5">
                    <FormField label="Project" htmlFor="incident-project" className="flex-1">
                        <Select value={projectId || NO_PROJECT} onValueChange={(value) => setProjectId(value === NO_PROJECT ? "" : value)}>
                            <SelectTrigger id="incident-project" className="w-full">
                                <SelectValue placeholder="No project" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={NO_PROJECT}>No project</SelectItem>
                                {projects
                                    .filter((project) => !project.archived || project.id === projectId)
                                    .map((project) => (
                                        <SelectItem key={project.id} value={project.id}>
                                            {project.name}
                                        </SelectItem>
                                    ))}
                            </SelectContent>
                        </Select>
                    </FormField>
                    <FormField label="GitHub issue" htmlFor="incident-issue" className="flex-1">
                        <Input
                            id="incident-issue"
                            value={issueUrl}
                            onChange={(event) => setIssueUrl(event.target.value)}
                            placeholder="Optional"
                            inputMode="url"
                        />
                    </FormField>
                </div>
                {editing && (
                    <FormField label="Status post" htmlFor="incident-status">
                        <Input
                            id="incident-status"
                            value={statusUrl}
                            onChange={(event) => setStatusUrl(event.target.value)}
                            placeholder="Optional"
                            inputMode="url"
                        />
                    </FormField>
                )}
                {!editing && (
                    <FormField label="Public message" htmlFor="incident-message">
                        <Textarea
                            id="incident-message"
                            value={message}
                            onChange={(event) => setMessage(event.target.value)}
                            maxLength={4000}
                            className="min-h-0"
                        />
                    </FormField>
                )}
                <FormField label="Match" htmlFor="incident-match" help={matchHelp}>
                    <MatchTokens id="incident-match" match={match} onChange={setMatch} />
                </FormField>
                <div className="flex items-start gap-2.5">
                    <Switch id="incident-outage" checked={outage} onCheckedChange={setOutage} className="mt-0.5" />
                    <label htmlFor="incident-outage" className="flex flex-col">
                        <span className="text-[13px] font-medium">Outage</span>
                        <span className="text-xs text-muted-foreground">Our services or the launcher bundles are down. Outages always show the banner.</span>
                    </label>
                </div>
                <div className="flex items-start gap-2.5">
                    <Switch
                        id="incident-banner"
                        checked={outage ? true : showBanner}
                        disabled={outage}
                        onCheckedChange={setShowBanner}
                        className="mt-0.5"
                    />
                    <label htmlFor="incident-banner" className="flex flex-col">
                        <span className="text-[13px] font-medium">Show banner</span>
                        <span className="text-xs text-muted-foreground">On by default. Players see a warning before they send. Outages always show it.</span>
                    </label>
                </div>
            </div>
            <ErrorNote error={save.error} />
        </InsetDialog>
    );
}

type TokenKind = "categories" | "keywords" | "log_signatures" | "log_mods";

const TOKEN_PREFIX: Record<TokenKind, string> = {
    categories: "Category",
    keywords: "Keyword",
    log_signatures: "Log",
    log_mods: "Mod",
};

function parseToken(text: string): [TokenKind, string] | null {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const prefixed = /^(category|keyword|log|mod)\s*:\s*(.+)$/i.exec(trimmed);
    if (!prefixed) return ["keywords", trimmed];
    const value = prefixed[2].trim();
    switch (prefixed[1].toLowerCase()) {
        case "category": {
            const category = CATEGORIES.find((item) => item === value.toLowerCase() || categoryLabel(item).toLowerCase() === value.toLowerCase());
            return category ? ["categories", category] : null;
        }
        case "log":
            return ["log_signatures", value];
        case "mod":
            return ["log_mods", value];
        default:
            return ["keywords", value];
    }
}

function MatchTokens({ id, match, onChange }: { id: string; match: RuleMatch; onChange: (match: RuleMatch) => void }) {
    const [draft, setDraft] = useState("");
    const [bad, setBad] = useState(false);
    const kinds: TokenKind[] = ["log_signatures", "log_mods", "keywords", "categories"];
    const tokens = kinds.flatMap((kind) => (match[kind] ?? []).map((value) => ({ kind, value })));

    const commit = () => {
        const parsed = parseToken(draft);
        if (!draft.trim()) return;
        if (!parsed) {
            setBad(true);
            return;
        }
        const [kind, value] = parsed;
        const current = match[kind] ?? [];
        if (!current.includes(value)) onChange({ ...match, [kind]: [...current, value] });
        setDraft("");
    };

    const remove = (kind: TokenKind, value: string) => onChange({ ...match, [kind]: (match[kind] ?? []).filter((item) => item !== value) });

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            {tokens.map(({ kind, value }) => (
                <span
                    key={`${kind}:${value}`}
                    className={cn(
                        "inline-flex h-[22px] max-w-full items-center gap-1 rounded-md bg-muted pr-1.5 pl-2 text-xs whitespace-nowrap",
                        (kind === "log_signatures" || kind === "log_mods") && "font-mono",
                    )}
                >
                    <span className="truncate">
                        {TOKEN_PREFIX[kind]}: {kind === "categories" ? categoryLabel(value) : value}
                    </span>
                    <button
                        type="button"
                        onClick={() => remove(kind, value)}
                        className="rounded-sm text-muted-foreground hover:text-foreground"
                        aria-label={`Remove ${TOKEN_PREFIX[kind]} ${value}`}
                    >
                        <X className="size-3" />
                    </button>
                </span>
            ))}
            <input
                id={id}
                value={draft}
                aria-invalid={bad}
                onChange={(event) => {
                    setDraft(event.target.value);
                    setBad(false);
                }}
                onKeyDown={(event) => {
                    if (event.key === "Enter") {
                        event.preventDefault();
                        commit();
                    } else if (event.key === "Backspace" && !draft && tokens.length > 0) {
                        const last = tokens[tokens.length - 1];
                        remove(last.kind, last.value);
                    }
                }}
                onBlur={commit}
                aria-label="Add a match condition"
                placeholder={tokens.length > 0 ? undefined : "Log: a line, Mod: an ID, Category: Crash or a keyword"}
                title="Start with Log:, Mod: or Category:. Anything else is a keyword."
                className={cn(
                    "h-[22px] min-w-4 flex-1 bg-transparent px-1 text-xs outline-none placeholder:text-muted-foreground",
                    bad && "text-destructive",
                )}
            />
        </div>
    );
}
