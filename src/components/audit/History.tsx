import { useState } from "react";
import { CircleAlert, History as HistoryIcon, RefreshCw, Search } from "lucide-react";
import { useRequiredMe, useSession } from "@/lib/session";
import { has, Perm } from "@/lib/permissions";
import { isUuid, normalizeUuid, resolvePlayer, usePlayerSend } from "@/lib/players-api";
import { useOauthGrants } from "@/lib/support/oauth";
import {
    OUTCOMES,
    PLAYER_KIND,
    TOKEN_PREFIX,
    VIAS,
    actionLabel,
    auditPath,
    clientLabel,
    myAuditPath,
    shortTime,
    dayLabel,
    targetText,
    typedTarget,
    useAuditRows,
    useCursorPages,
    useMergedAuditRows,
    type AuditEvent,
    type AuditFilters,
    type Outcome,
    type Via,
} from "@/lib/audit";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorBanner } from "@/components/store/shared";
import { ListSkeleton } from "@/components/store/kit";
import { EmptyState, ErrorNote } from "@/components/support/shared";
import { AdaptiveDialog } from "@/components/support/tools/mobile";
import { FilterChip } from "@/components/support/settings/projects/parts";
import { useNames } from "@/components/chat/shared";
import { AuditTable, DateRangeFilter, OutcomeTag, TextFilterChip, loadErrorText, useAuditNames } from "@/components/audit/parts";

export function useCanSeeHistory() {
    return has(useRequiredMe().permissions, Perm.ADMINISTRATOR);
}

type HistoryFilters = Pick<AuditFilters, "actor" | "via" | "outcome" | "from" | "to">;

export type HistoryKind = "player" | "cosmetic" | "bundle" | "discount";

export function AuditHistory({ kind, id, also = [], extra = [], name }: { kind: HistoryKind; id: string | number; also?: (string | number)[]; extra?: string[]; name: string }) {
    const session = useSession();
    const target = typedTarget(kind, id);
    const send = usePlayerSend();
    const [filters, setFilters] = useState<HistoryFilters>({});
    const [actorError, setActorError] = useState<Error | null>(null);
    const others = [...new Set([...also.map((other) => typedTarget(kind, other)), ...extra])].filter((other) => other !== target);
    const query: AuditFilters = { ...filters, target };
    const single = useAuditRows(session, others.length ? null : auditPath(query));
    const merged = useMergedAuditRows(session, others.length ? [target, ...others].map((each) => auditPath({ ...filters, target: each })) : []);
    const log = others.length ? merged : single;
    const names = useAuditNames(session, log.rows, [filters.actor]);
    const filtered = Object.values(filters).some(Boolean);
    const set = (patch: Partial<HistoryFilters>) => {
        setActorError(null);
        setFilters((previous) => ({ ...previous, ...patch }));
    };

    const applyActor = async (raw: string | undefined) => {
        const value = raw?.trim();
        if (!value || value.startsWith(TOKEN_PREFIX)) return set({ actor: value || undefined });
        if (isUuid(value)) return set({ actor: normalizeUuid(value) });
        try {
            set({ actor: await resolvePlayer(send, value) });
        } catch (error) {
            setActorError(error as Error);
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
                <TextFilterChip
                    label="Actor"
                    value={filters.actor}
                    shown={filters.actor && !filters.actor.startsWith(TOKEN_PREFIX) ? names(filters.actor) : undefined}
                    placeholder="Player, UUID or token:<id>"
                    onChange={(next) => void applyActor(next)}
                />
                <FilterChip<Via>
                    label="Source"
                    options={VIAS.map((option) => ({ id: option.value, label: option.label }))}
                    value={filters.via ?? null}
                    onChange={(next) => set({ via: next ?? undefined })}
                />
                <FilterChip<Outcome>
                    label="Outcome"
                    options={OUTCOMES.map((option) => ({ id: option.value, label: option.label }))}
                    value={filters.outcome ?? null}
                    onChange={(next) => set({ outcome: next ?? undefined })}
                />
                <DateRangeFilter from={filters.from} to={filters.to} onChange={(range) => set({ from: range.from, to: range.to })} />
                <span className="ml-auto text-xs text-muted-foreground">Every audit row with {name} as a target, newest first</span>
            </div>
            <ErrorBanner error={actorError} />
            {log.isPending ? (
                <ListSkeleton rows={4} />
            ) : log.error && !log.rows.length ? (
                <EmptyState
                    icon={<CircleAlert />}
                    title="The history didn't load"
                    description={`${loadErrorText(log.error, "You don't have permission to see this history.")} Your filters are kept.`}
                    action={
                        <Button variant="outline" size="sm" onClick={log.retry} disabled={log.retrying}>
                            <RefreshCw className={log.retrying ? "animate-spin" : undefined} />
                            Try again
                        </Button>
                    }
                />
            ) : !log.rows.length ? (
                filtered ? (
                    <EmptyState
                        icon={<Search />}
                        title="No rows match these filters"
                        action={
                            <Button variant="outline" size="sm" onClick={() => setFilters({})}>
                                Clear filters
                            </Button>
                        }
                    />
                ) : (
                    <EmptyState icon={<HistoryIcon />} title="Nothing logged yet" description={`Changes to this ${kind} show up here.`} />
                )
            ) : (
                <>
                    {log.error && (
                        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 px-3 py-2 text-sm text-destructive">
                            <CircleAlert className="size-4 shrink-0" />
                            <span className="grow">Part of the history didn't load, so some rows may be missing.</span>
                            <Button variant="outline" size="sm" onClick={log.retry} disabled={log.retrying}>
                                <RefreshCw className={log.retrying ? "animate-spin" : undefined} />
                                Try again
                            </Button>
                        </div>
                    )}
                    <AuditTable rows={log.rows} names={names} self={target} showDay />
                    {log.hasMore && (
                        <Button variant="outline" size="sm" className="self-center" onClick={log.loadMore} disabled={log.loadingMore}>
                            {log.loadingMore ? "Loading…" : "Load more"}
                        </Button>
                    )}
                </>
            )}
        </div>
    );
}

const ALL = "__all";

export function MyActivityDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    return (
        <AdaptiveDialog open={open} onOpenChange={onOpenChange} width={640} autoFocus={false} title="My activity" description="What you did here and through your clients.">
            {open && <MyActivity heading={false} />}
        </AdaptiveDialog>
    );
}

export function MyActivity({ heading = true }: { heading?: boolean }) {
    const session = useSession();
    const [client, setClient] = useState<string | undefined>();
    const [outcome, setOutcome] = useState<Outcome | undefined>();
    const [tool, setTool] = useState<string | undefined>();
    const [range, setRange] = useState<{ from?: string; to?: string }>({});
    const list = useCursorPages<AuditEvent>(session, ["audit", "mine"], myAuditPath({ client, outcome, tool, from: range.from, to: range.to }));
    const events = list.data?.pages.flatMap((page) => page.items) ?? [];
    const uuids = events.flatMap((event) => event.targets.filter((target) => target.kind === PLAYER_KIND && !target.label).map((target) => target.id));
    const names = useNames(session, ["audit", session.env], uuids);
    const grants = useOauthGrants();
    const owned = (grants.data ?? []).map((grant) => grant.client.name);
    const [clients, setClients] = useState<string[]>([]);
    const seen = [...new Set([...clients, ...owned, ...events.map((event) => event.client_name).filter((name): name is string => !!name)])].sort();
    if (seen.length !== clients.length) setClients(seen);

    return (
        <section aria-labelledby={heading ? "my-activity" : undefined} aria-label={heading ? undefined : "My activity"} className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
                {heading ? (
                    <h3 id="my-activity" className="grow text-sm font-semibold">
                        My activity
                    </h3>
                ) : (
                    <span className="grow" />
                )}
                <Select value={client ?? ALL} onValueChange={(next) => setClient(next === ALL ? undefined : next)}>
                    <SelectTrigger size="sm" aria-label="Client">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>All clients</SelectItem>
                        {seen.map((name) => (
                            <SelectItem key={name} value={name}>
                                {name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Select value={outcome ?? ALL} onValueChange={(next) => setOutcome(next === ALL ? undefined : (next as Outcome))}>
                    <SelectTrigger size="sm" aria-label="Outcome">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>Any outcome</SelectItem>
                        {OUTCOMES.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                                {option.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <TextFilterChip label="Tool" value={tool} placeholder="MCP tool name" onChange={(next) => setTool(next?.trim() || undefined)} />
                <DateRangeFilter from={range.from} to={range.to} onChange={setRange} />
            </div>
            {list.isPending ? (
                <Skeleton className="h-24 w-full rounded-lg" />
            ) : list.error && !events.length ? (
                <ErrorNote error={list.error} />
            ) : !events.length ? (
                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                    {client || outcome || tool || range.from || range.to ? "Nothing matches these filters." : "Nothing yet. Changes you make here or through a client show up here."}
                </p>
            ) : (
                <div className="flex flex-col divide-y rounded-lg border">
                    {events.map((event) => (
                        <div key={event.id} className="flex items-center gap-2.5 px-3 py-[7px] text-xs">
                            <div className="flex min-w-0 grow flex-col gap-px">
                                <span className="truncate text-sm">{actionLabel(event)}</span>
                                <span className="truncate text-muted-foreground">{targetSummary(event, names)}</span>
                            </div>
                            <OutcomeTag outcome={event.outcome} status={event.status} />
                            <span className="w-[150px] shrink-0 truncate text-right text-muted-foreground">
                                {dayLabel(event.created_at) === "Today" ? shortTime(event.created_at) : `${dayLabel(event.created_at)} ${shortTime(event.created_at)}`} ·{" "}
                                {clientLabel(event)}
                            </span>
                        </div>
                    ))}
                </div>
            )}
            {list.hasNextPage && (
                <Button variant="outline" size="sm" className="self-center" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                    {list.isFetchingNextPage ? "Loading…" : "Load more"}
                </Button>
            )}
            <span className="text-xs text-muted-foreground">Only your own rows.</span>
        </section>
    );
}

function targetSummary(event: AuditEvent, names: (uuid: string) => string): string {
    const shown = event.targets.map((target) => (target.kind === PLAYER_KIND ? (target.label ?? names(target.id)) : targetText(target, event.route)));
    return shown.length ? shown.slice(0, 3).join(", ") : event.route;
}
