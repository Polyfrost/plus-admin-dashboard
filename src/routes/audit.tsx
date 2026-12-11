import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CircleAlert, History, RefreshCw, Search } from "lucide-react";
import { useSession } from "@/lib/session";
import { isUuid, normalizeUuid, resolvePlayer, usePlayerSend } from "@/lib/players-api";
import {
    OUTCOMES,
    TOKEN_PREFIX,
    VIAS,
    auditPath,
    isUuidLike,
    rowKey,
    useAuditEvent,
    useAuditRows,
    viaLabel,
    type AuditFilters,
    type Outcome,
    type Via,
} from "@/lib/audit";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorBanner } from "@/components/store/shared";
import { ListSkeleton } from "@/components/store/kit";
import { EmptyState } from "@/components/support/shared";
import { FilterChip } from "@/components/support/settings/projects/parts";
import { ActiveImpersonations } from "@/components/moderation/impersonations";
import { AuditTable, DateRangeFilter, TextFilterChip, loadErrorText, rangeSuffix, useAuditNames } from "@/components/audit/parts";

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const day = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);

export const Route = createFileRoute("/audit")({
    component: AuditLog,
    validateSearch: (search: Record<string, unknown>): AuditFilters & { entry?: number } => ({
        actor: text(search.actor),
        via: VIAS.find((option) => option.value === search.via)?.value,
        route: text(search.route),
        target: text(search.target),
        outcome: OUTCOMES.find((option) => option.value === search.outcome)?.value,
        tool: text(search.tool),
        from: day(search.from),
        to: day(search.to),
        impersonation: typeof search.impersonation === "string" && isUuidLike(search.impersonation) ? search.impersonation : undefined,
        entry: typeof search.entry === "number" && Number.isSafeInteger(search.entry) ? search.entry : undefined,
    }),
});

const TYPED_TARGET = /^[a-z_]+:\S+$/i;

const FILTER_KEYS = ["actor", "via", "route", "target", "outcome", "tool", "from", "to", "impersonation"] as const;

function nothingText(filters: AuditFilters, actorName: string | undefined): string {
    const parts = ["Nothing"];
    if (filters.actor) parts.push(`with ${actorName ?? filters.actor} as the actor`);
    if (filters.target) parts.push(`about ${filters.target}`);
    if (filters.via) parts.push(`from ${viaLabel(filters.via)}`);
    if (filters.tool) parts.push(`through ${filters.tool}`);
    if (filters.route) parts.push(`on ${filters.route}`);
    if (filters.impersonation) parts.push("during this sign-in");
    const verb = { ok: "went through", denied: "was denied", failed: "failed" } as const;
    parts.push(filters.outcome ? verb[filters.outcome] : "was logged");
    return `${parts.join(" ")}${rangeSuffix(filters.from, filters.to)}.`;
}

function AuditLog() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const session = useSession();
    const send = usePlayerSend();
    const [target, setTarget] = useState(search.target ?? "");
    const [shownTarget, setShownTarget] = useState(search.target);
    const [inputError, setInputError] = useState<Error | null>(null);
    if (shownTarget !== search.target) {
        setShownTarget(search.target);
        setTarget(search.target ?? "");
    }

    const log = useAuditRows(session, auditPath(search));
    const entry = useAuditEvent(session, search.entry);
    const rows = useMemo(() => {
        const linked = entry.data;
        if (!linked || log.rows.some((row) => rowKey(row) === rowKey(linked))) return log.rows;
        const at = new Date(linked.created_at).getTime();
        const index = log.rows.findIndex((row) => new Date(row.created_at).getTime() < at);
        return index < 0 ? [...log.rows, linked] : [...log.rows.slice(0, index), linked, ...log.rows.slice(index)];
    }, [log.rows, entry.data]);
    const names = useAuditNames(session, rows, [search.actor]);
    const filtered = FILTER_KEYS.some((key) => search[key]);
    const actorName = search.actor?.startsWith(TOKEN_PREFIX) ? search.actor : search.actor ? names(search.actor) : undefined;
    const selected = search.entry !== undefined ? `audit${search.entry}` : undefined;

    const apply = (patch: Partial<AuditFilters>) => {
        setInputError(null);
        void navigate({ search: (prev) => ({ ...prev, ...patch, entry: undefined }), replace: true, resetScroll: false });
    };
    const clear = () => apply(Object.fromEntries(FILTER_KEYS.map((key) => [key, undefined])));

    const applyActor = async (raw: string | undefined) => {
        const value = raw?.trim();
        if (!value || value.startsWith(TOKEN_PREFIX)) return apply({ actor: value || undefined });
        if (isUuid(value)) return apply({ actor: normalizeUuid(value) });
        try {
            apply({ actor: await resolvePlayer(send, value) });
        } catch (error) {
            setInputError(error as Error);
        }
    };

    const applyTarget = async (raw: string) => {
        const value = raw.trim();
        if (!value || isUuid(value) || /^\d+$/.test(value) || TYPED_TARGET.test(value)) {
            return apply({ target: value ? (isUuid(value) ? normalizeUuid(value) : value) : undefined });
        }
        try {
            apply({ target: await resolvePlayer(send, value) });
        } catch {
            apply({ target: value });
        }
    };

    const count = rows.length;
    const countText = `${count}${log.hasMore ? "+" : ""} ${count === 1 && !log.hasMore ? "row" : "rows"}${rangeSuffix(search.from, search.to)}`;

    return (
        <Page>
            <PageHeader
                title="Audit log"
                description="Every write from the panel, MCP clients and API tokens, MCP reads, and staff sign-ins as players. Admins only."
            />
            <ActiveImpersonations />
            <div className="flex flex-wrap items-center gap-2">
                <form
                    className="relative min-w-60 flex-1 sm:max-w-[520px]"
                    onSubmit={(submit) => {
                        submit.preventDefault();
                        void applyTarget(target);
                    }}
                >
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        type="search"
                        value={target}
                        onChange={(change) => {
                            setTarget(change.target.value);
                            if (!change.target.value && search.target) apply({ target: undefined });
                        }}
                        placeholder="Target ID: player, cosmetic, bundle, discount, role, token or ticket"
                        aria-label="Target ID"
                        className="pl-8"
                    />
                </form>
                <TextFilterChip
                    label="Actor"
                    value={search.actor}
                    shown={actorName}
                    placeholder="Player, UUID or token:<id>"
                    onChange={(next) => void applyActor(next)}
                />
                <FilterChip<Via>
                    label="Source"
                    options={VIAS.map((option) => ({ id: option.value, label: option.label }))}
                    value={search.via ?? null}
                    onChange={(next) => apply({ via: next ?? undefined })}
                />
                <TextFilterChip label="Tool" value={search.tool} placeholder="MCP tool name" onChange={(next) => apply({ tool: next })} />
                <FilterChip<Outcome>
                    label="Outcome"
                    options={OUTCOMES.map((option) => ({ id: option.value, label: option.label }))}
                    value={search.outcome ?? null}
                    onChange={(next) => apply({ outcome: next ?? undefined })}
                />
                <TextFilterChip label="Route" value={search.route} placeholder="Exact route" onChange={(next) => apply({ route: next })} />
                {search.impersonation && (
                    <TextFilterChip
                        label="Sign-in"
                        value={search.impersonation}
                        shown={search.impersonation.slice(0, 8)}
                        placeholder="Sign-in ID"
                        onChange={(next) => apply({ impersonation: next && isUuidLike(next) ? next : undefined })}
                    />
                )}
                <DateRangeFilter from={search.from} to={search.to} onChange={(range) => apply({ from: range.from, to: range.to })} />
                {!log.isPending && !log.error && <span className="ml-auto text-xs text-muted-foreground">{countText}</span>}
            </div>

            <ErrorBanner error={inputError ?? (entry.error ? new Error("The linked audit entry didn't load.") : null)} />
            {log.isPending ? (
                <ListSkeleton rows={8} />
            ) : log.error && !count ? (
                <EmptyState
                    icon={<CircleAlert />}
                    title="The audit log didn't load"
                    description={`${loadErrorText(log.error, "You don't have permission to see the audit log.")} Your filters are kept.`}
                    action={
                        <Button variant="outline" size="sm" onClick={log.retry} disabled={log.retrying}>
                            <RefreshCw className={log.retrying ? "animate-spin" : undefined} />
                            Try again
                        </Button>
                    }
                />
            ) : !count ? (
                filtered ? (
                    <EmptyState
                        icon={<Search />}
                        title="No rows match these filters"
                        description={nothingText(search, actorName)}
                        action={
                            <Button variant="outline" size="sm" onClick={clear}>
                                Clear filters
                            </Button>
                        }
                    />
                ) : (
                    <EmptyState icon={<History />} title="Nothing logged yet" description="Writes from the panel, MCP clients and API tokens show up here." />
                )
            ) : (
                <>
                    <AuditTable rows={rows} names={names} selected={selected} onFilter={(patch) => apply(patch)} />
                    {log.hasMore && (
                        <Button variant="outline" size="sm" className="self-center" onClick={log.loadMore} disabled={log.loadingMore}>
                            {log.loadingMore ? "Loading…" : "Load more"}
                        </Button>
                    )}
                </>
            )}
        </Page>
    );
}
