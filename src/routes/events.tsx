import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CalendarDays, Pencil, Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { useAdminMutation, useAdminQuery } from "@/lib/store-api";
import { cn } from "@/lib/utils";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge, DeleteButton, ErrorBanner, Table, inputClass } from "@/components/store/shared";
import { Chip, Count, useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EVENT_KINDS } from "@/components/events/kinds";
import { EventDialog } from "@/components/events/EventDialog";
import { ClaimsSheet } from "@/components/events/ClaimsSheet";
import { kindFields, type EventView } from "@/components/events/types";

const STATUSES = ["running", "upcoming", "ended"] as const;
type Status = (typeof STATUSES)[number];
const SORTS = { start: "Latest start first", end: "Ending soonest", name: "Name" } as const;
type Sort = keyof typeof SORTS;

interface EventsSearch {
    q?: string;
    status?: Status;
    sort?: Sort;
}

export const Route = createFileRoute("/events")({
    component: Events,
    validateSearch: (search: Record<string, unknown>): EventsSearch => ({
        q: typeof search.q === "string" && search.q ? search.q : undefined,
        status: STATUSES.find((s) => s === search.status),
        sort: search.sort === "end" || search.sort === "name" ? search.sort : undefined,
    }),
});

function statusOf(event: EventView, now: number): Status {
    if (new Date(event.ends_at).getTime() <= now) return "ended";
    return new Date(event.starts_at).getTime() <= now ? "running" : "upcoming";
}

const STATUS_BADGE = {
    running: <Badge tone="green">Running</Badge>,
    upcoming: <Badge tone="blue">Upcoming</Badge>,
    ended: <Badge>Ended</Badge>,
};

const dateRange = (event: EventView) =>
    `${new Date(event.starts_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} → ${new Date(
        event.ends_at,
    ).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;

function Events() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const setSearch = (next: Partial<EventsSearch>) => navigate({ search: (prev) => ({ ...prev, ...next }), replace: true });

    const events = useAdminQuery<EventView[]>("/v1/admin/events");
    const cosmetics = useCosmeticItems("first");
    const name = (id: number) => cosmetics.items.find((item) => item.id === id)?.name ?? `#${id}`;
    const [editing, setEditing] = useState<EventView | "new" | null>(null);
    const [claimsOf, setClaimsOf] = useState<EventView | null>(null);
    const [deleting, setDeleting] = useState<EventView | null>(null);
    const remove = useAdminMutation<number>((id) => ({ method: "DELETE", path: `/v1/admin/events/${id}` }));

    const now = Date.now();
    const all = events.data ?? [];
    const needle = search.q?.trim().toLowerCase() ?? "";
    const counts = Object.fromEntries(STATUSES.map((s) => [s, all.filter((e) => statusOf(e, now) === s).length]));
    const shown = all
        .filter((e) => !search.status || statusOf(e, now) === search.status)
        .filter((e) => !needle || `${e.name} ${e.slug ?? ""}`.toLowerCase().includes(needle))
        .sort((a, b) =>
            search.sort === "name"
                ? a.name.localeCompare(b.name)
                : search.sort === "end"
                  ? a.ends_at.localeCompare(b.ends_at)
                  : b.starts_at.localeCompare(a.starts_at),
        );

    return (
        <Page>
            <PageHeader
                title="Events"
                description="Time-limited rewards players claim in game. Rewards stay hidden from players until they open."
                actions={
                    <Button onClick={() => setEditing("new")}>
                        <Plus />
                        New event
                    </Button>
                }
            />

            <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                        type="search"
                        value={search.q ?? ""}
                        onChange={(e) => setSearch({ q: e.target.value || undefined })}
                        placeholder="Search name or slug"
                        aria-label="Search events"
                        className={cn(inputClass, "pl-8")}
                    />
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status">
                    <Chip active={!search.status} onClick={() => setSearch({ status: undefined })}>
                        All <Count>{all.length}</Count>
                    </Chip>
                    {STATUSES.map((s) => (
                        <Chip key={s} active={search.status === s} onClick={() => setSearch({ status: s })}>
                            {s[0].toUpperCase() + s.slice(1)} <Count>{counts[s]}</Count>
                        </Chip>
                    ))}
                </div>
                <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
                    Sort
                    <select
                        value={search.sort ?? "start"}
                        onChange={(e) => setSearch({ sort: e.target.value === "start" ? undefined : (e.target.value as Sort) })}
                        className={cn(inputClass, "w-auto")}
                    >
                        {Object.entries(SORTS).map(([id, label]) => (
                            <option key={id} value={id}>
                                {label}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <ErrorBanner error={events.error ?? remove.error} />

            {events.isPending ? (
                <div className="flex flex-col gap-2" role="status" aria-label="Loading events">
                    {Array.from({ length: 4 }, (_, i) => (
                        <Skeleton key={i} className="h-14" />
                    ))}
                </div>
            ) : !all.length && !events.error ? (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <CalendarDays />
                        </EmptyMedia>
                        <EmptyTitle>No events yet</EmptyTitle>
                        <EmptyDescription>Create one to hand out daily rewards.</EmptyDescription>
                    </EmptyHeader>
                    <Button onClick={() => setEditing("new")}>
                        <Plus />
                        New event
                    </Button>
                </Empty>
            ) : (
                <Table headers={["Event", "Runs", "Contents", "Status", ""]} empty={!shown.length} emptyText="No events match.">
                    {shown.map((event) => {
                        const kind = EVENT_KINDS[event.kind];
                        return (
                            <tr key={event.id}>
                                <td>
                                    <button
                                        type="button"
                                        onClick={() => setEditing(event)}
                                        className="rounded text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                    >
                                        {event.name}
                                    </button>
                                    <div className="text-xs text-muted-foreground">
                                        {kind?.label ?? event.kind}
                                        {event.slug && <span className="font-mono"> · {event.slug}</span>}
                                    </div>
                                </td>
                                <td className="text-xs whitespace-nowrap text-muted-foreground">{dateRange(event)}</td>
                                <td className="max-w-sm truncate text-muted-foreground" title={kind?.summary(kindFields(event), name)}>
                                    {kind?.summary(kindFields(event), name) ?? "Unknown kind"}
                                </td>
                                <td>{STATUS_BADGE[statusOf(event, now)]}</td>
                                <td>
                                    <div className="flex items-center justify-end gap-1">
                                        <RowAction label="Claims" onClick={() => setClaimsOf(event)}>
                                            <Users />
                                        </RowAction>
                                        <RowAction label="Edit" onClick={() => setEditing(event)}>
                                            <Pencil />
                                        </RowAction>
                                        <DeleteButton pending={remove.isPending} onDelete={() => setDeleting(event)} />
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </Table>
            )}

            {editing && <EventDialog initial={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
            {claimsOf && <ClaimsSheet event={claimsOf} name={name} onClose={() => setClaimsOf(null)} />}
            <ConfirmDialog
                open={deleting !== null}
                onCancel={() => setDeleting(null)}
                title={`Delete ${deleting?.name ?? "event"}?`}
                description="Its claims go with it. What players already received is kept."
                action="Delete event"
                onConfirm={() => {
                    const target = deleting!;
                    setDeleting(null);
                    remove.mutate(target.id, { onSuccess: () => toast.success(`Deleted ${target.name}`) });
                }}
            />
        </Page>
    );
}

function RowAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} className="text-muted-foreground">
                    {children}
                </Button>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
        </Tooltip>
    );
}
