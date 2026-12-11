import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAdminQuery } from "@/lib/store-api";
import { isUuid, normalizeUuid, resolvePlayer, usePlayerSend } from "@/lib/players-api";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge, ErrorBanner, Muted, PlayerLink, Table } from "@/components/store/shared";
import { EmptyList, FilterSelect, ListSkeleton, SearchBox, Toolbar, formatDate, friendlyError } from "@/components/store/kit";

type Via = "panel" | "mcp" | "api";

interface AuditEvent {
    id: number;
    actor_uuid: string | null;
    actor_username: string | null;
    api_token_id: number | null;
    api_token_label: string | null;
    via: Via;
    client_name: string | null;
    client_version: string | null;
    tool: string | null;
    method: string;
    route: string;
    target: unknown;
    input: unknown;
    status: number;
    created_at: string;
}

interface AuditPage {
    items: AuditEvent[];
    cursor?: string | null;
}

interface AuditSearch {
    actor?: string;
    via?: Via;
    route?: string;
}

const VIAS = [
    { value: "panel", label: "Panel" },
    { value: "mcp", label: "MCP" },
    { value: "api", label: "API" },
] as const;

const PAGE_SIZE = 50;
const TOKEN_PREFIX = "token:";

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

export const Route = createFileRoute("/audit")({
    component: AuditLog,
    validateSearch: (search: Record<string, unknown>): AuditSearch => ({
        actor: text(search.actor),
        via: VIAS.find((option) => option.value === search.via)?.value,
        route: text(search.route),
    }),
});

const viaLabel = (via: Via) => VIAS.find((option) => option.value === via)?.label ?? via;

function actorKey(event: AuditEvent): string | undefined {
    if (event.actor_uuid) return event.actor_uuid;
    if (event.api_token_id !== null) return `${TOKEN_PREFIX}${event.api_token_id}`;
    return undefined;
}

function tokenName(event: AuditEvent): string {
    return event.api_token_label ?? `Token #${event.api_token_id}`;
}

function statusTone(status: number) {
    if (status >= 500) return "red";
    if (status >= 400) return "amber";
    return "green";
}

function describeTarget(target: unknown): string | undefined {
    if (!target || typeof target !== "object") return undefined;
    const entries = Object.entries(target as Record<string, unknown>);
    if (!entries.length) return undefined;
    return entries.map(([key, value]) => `${key} ${typeof value === "string" ? value : JSON.stringify(value)}`).join(", ");
}

function auditPath(search: AuditSearch, cursor: string | undefined): string {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (search.actor) params.set("actor", search.actor);
    if (search.via) params.set("via", search.via);
    if (search.route) params.set("route", search.route);
    if (cursor) params.set("cursor", cursor);
    return `/v1/admin/audit?${params}`;
}

function AuditLog() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const send = usePlayerSend();
    const filterKey = auditPath(search, undefined);
    const [pages, setPages] = useState<{ key: string; cursors: string[] }>({ key: filterKey, cursors: [] });
    const cursors = pages.key === filterKey ? pages.cursors : [];
    const events = useAdminQuery<AuditPage>(auditPath(search, cursors[cursors.length - 1]), true, true);
    const [actor, setActor] = useState(search.actor ?? "");
    const [route, setRoute] = useState(search.route ?? "");
    const [actorError, setActorError] = useState<Error | null>(null);
    const [open, setOpen] = useState<AuditEvent | null>(null);
    const filtered = Boolean(search.actor || search.via || search.route);

    const apply = (patch: AuditSearch) =>
        void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false });

    const applyActor = async (raw: string) => {
        const value = raw.trim();
        setActorError(null);
        if (!value || value.startsWith(TOKEN_PREFIX)) return apply({ actor: value || undefined });
        if (isUuid(value)) return apply({ actor: normalizeUuid(value) });
        try {
            apply({ actor: await resolvePlayer(send, value) });
        } catch (error) {
            setActorError(error as Error);
        }
    };

    const filterBy = (patch: AuditSearch) => {
        if ("actor" in patch) setActor(patch.actor ?? "");
        if ("route" in patch) setRoute(patch.route ?? "");
        setActorError(null);
        setOpen(null);
        apply(patch);
    };

    return (
        <Page>
            <PageHeader
                title="Audit log"
                description="Changes made on admin routes from the panel, over MCP or with an API token, plus every MCP call. Newest first. Secrets, files and message text are left out."
            />
            <Toolbar>
                <form
                    className="contents"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void applyActor(actor);
                    }}
                >
                    <SearchBox
                        value={actor}
                        onChange={(next) => {
                            setActor(next);
                            if (!next && search.actor) void applyActor("");
                        }}
                        placeholder="Player, UUID or token:<id>, then Enter"
                    />
                </form>
                <form
                    className="contents"
                    onSubmit={(event) => {
                        event.preventDefault();
                        apply({ route: route.trim() || undefined });
                    }}
                >
                    <SearchBox
                        value={route}
                        onChange={(next) => {
                            setRoute(next);
                            if (!next && search.route) apply({ route: undefined });
                        }}
                        placeholder="Exact route, then Enter"
                    />
                </form>
                <FilterSelect label="Source" value={search.via} onChange={(next) => apply({ via: next })} options={VIAS} all="Any source" />
            </Toolbar>

            <ErrorBanner error={actorError ?? friendlyError(events.error, "the audit log")} />
            {events.isPending ? (
                <ListSkeleton rows={8} />
            ) : !events.data?.items.length ? (
                !events.error && (
                    <EmptyList
                        filtered={filtered}
                        noun="entries"
                        onReset={() => filterBy({ actor: undefined, via: undefined, route: undefined })}
                    />
                )
            ) : (
                <Table headers={["When", "Who", "Source", "Action", "Target", "Status"]} empty={false}>
                    {events.data.items.map((event) => (
                        <tr key={event.id}>
                            <td className="whitespace-nowrap">
                                <button
                                    type="button"
                                    onClick={() => setOpen(event)}
                                    className="rounded text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                >
                                    {formatDate(event.created_at)}
                                </button>
                            </td>
                            <td>
                                <Who event={event} />
                            </td>
                            <td>
                                <Badge tone={event.via === "panel" ? "gray" : "blue"}>{viaLabel(event.via)}</Badge>
                            </td>
                            <td className="max-w-sm">
                                <Action event={event} />
                            </td>
                            <td className="max-w-48 truncate text-muted-foreground" title={describeTarget(event.target)}>
                                {describeTarget(event.target) ?? "—"}
                            </td>
                            <td>
                                <Badge tone={statusTone(event.status)}>{event.status}</Badge>
                            </td>
                        </tr>
                    ))}
                </Table>
            )}

            {(cursors.length > 0 || events.data?.cursor) && (
                <nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
                    <span>Page {cursors.length + 1}</span>
                    <Button
                        variant="outline"
                        size="icon-sm"
                        onClick={() => setPages({ key: filterKey, cursors: cursors.slice(0, -1) })}
                        disabled={!cursors.length}
                        aria-label="Newer entries"
                    >
                        <ChevronLeft />
                    </Button>
                    <Button
                        variant="outline"
                        size="icon-sm"
                        onClick={() => events.data?.cursor && setPages({ key: filterKey, cursors: [...cursors, events.data.cursor] })}
                        disabled={!events.data?.cursor || events.isPlaceholderData}
                        aria-label="Older entries"
                    >
                        <ChevronRight />
                    </Button>
                </nav>
            )}

            <Sheet open={!!open} onOpenChange={(next) => !next && setOpen(null)}>
                <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
                    {open && <EventDetails event={open} onFilter={filterBy} />}
                </SheetContent>
            </Sheet>
        </Page>
    );
}

function Who({ event }: { event: AuditEvent }) {
    if (event.actor_uuid) {
        return <span title={event.actor_uuid}>{event.actor_username ?? <span className="font-mono text-xs">{event.actor_uuid}</span>}</span>;
    }
    if (event.api_token_id !== null) {
        return (
            <>
                {tokenName(event)}
                <div className="text-xs text-muted-foreground">API token</div>
            </>
        );
    }
    return <Muted>Unknown</Muted>;
}

function Action({ event }: { event: AuditEvent }) {
    const request = (
        <span className="font-mono text-xs break-all">
            {event.method} {event.route}
        </span>
    );
    if (!event.tool) return request;
    return (
        <>
            <span className="font-mono text-sm">{event.tool}</span>
            <div className="text-muted-foreground">{request}</div>
        </>
    );
}

function EventDetails({ event, onFilter }: { event: AuditEvent; onFilter: (patch: AuditSearch) => void }) {
    const actor = actorKey(event);
    const target = describeTarget(event.target);
    const client = [event.client_name, event.client_version].filter(Boolean).join(" ");

    return (
        <>
            <SheetHeader className="border-b pr-12">
                <SheetTitle className="flex items-center gap-2 font-mono text-base break-all">
                    {event.tool ?? `${event.method} ${event.route}`}
                    <Badge tone={statusTone(event.status)}>{event.status}</Badge>
                </SheetTitle>
                <SheetDescription>
                    {formatDate(event.created_at)} · {viaLabel(event.via)}
                </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-4 px-4 pb-4">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                    <dt className="text-muted-foreground">Who</dt>
                    <dd>
                        {event.actor_uuid ? (
                            <>
                                <PlayerLink player={{ uuid: event.actor_uuid, username: event.actor_username }} />
                                <div className="font-mono text-xs text-muted-foreground">{event.actor_uuid}</div>
                            </>
                        ) : event.api_token_id !== null ? (
                            <>
                                {tokenName(event)}
                                <div className="font-mono text-xs text-muted-foreground">
                                    {TOKEN_PREFIX}
                                    {event.api_token_id}
                                </div>
                            </>
                        ) : (
                            <Muted>Unknown</Muted>
                        )}
                    </dd>
                    {client && (
                        <>
                            <dt className="text-muted-foreground">Client</dt>
                            <dd>{client}</dd>
                        </>
                    )}
                    {event.tool && (
                        <>
                            <dt className="text-muted-foreground">Tool</dt>
                            <dd className="font-mono text-xs">{event.tool}</dd>
                        </>
                    )}
                    <dt className="text-muted-foreground">Request</dt>
                    <dd className="font-mono text-xs break-all">
                        {event.method} {event.route}
                    </dd>
                    {target && (
                        <>
                            <dt className="text-muted-foreground">Target</dt>
                            <dd className="break-all">{target}</dd>
                        </>
                    )}
                </dl>
                <div className="flex flex-wrap gap-2">
                    {actor && (
                        <Button variant="outline" size="sm" onClick={() => onFilter({ actor })}>
                            Only this {event.actor_uuid ? "player" : "token"}
                        </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => onFilter({ route: event.route })}>
                        Only this route
                    </Button>
                </div>
                <section className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold">Input</h3>
                    <p className="text-xs text-muted-foreground">
                        Query and body as sent. Secrets, files and message text show as <code className="font-mono">omitted</code>.
                    </p>
                    <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs text-muted-foreground">
                        {JSON.stringify(event.input, null, 2)}
                    </pre>
                </section>
            </div>
        </>
    );
}
