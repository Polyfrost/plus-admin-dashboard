import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useRequiredMe, useSession } from "@/lib/session";
import { Perm, has } from "@/lib/permissions";
import {
    daySpan,
    shiftDay,
    utcToday,
    type ActivityResponse,
    type CatalogResponse,
    type CatalogSort,
    type ClientsResponse,
    type DailyResponse,
    type HealthResponse,
    type LinkedAccountsResponse,
    type ModsResponse,
    type PerfDailyResponse,
    type PerfAfkResponse,
    type PerfProfile,
    type PerfResponse,
    type MonetizationResponse,
    type OverviewResponse,
    type QueryParams,
    type RealtimeResponse,
    type RetentionResponse,
    type SessionsResponse,
} from "@/lib/analytics";
import { useAnalyticsQuery } from "@/lib/analytics-query";
import {
    MAX_HOURLY_SPAN_DAYS,
    resolveRange,
    type RangeId,
} from "@/lib/analytics-range";
import { ExportScopeProvider } from "@/components/viz";
import { LinkTabs, Page, PageHeader } from "@/components/page";
import { ChartLine } from "lucide-react";
import {
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import { FilterBar } from "@/components/analytics/filter-bar";
import { HealthStrip } from "@/components/analytics/health-strip";
import { OverviewSection } from "@/components/analytics/overview-section";
import { DailySection } from "@/components/analytics/daily-section";
import { RetentionSection } from "@/components/analytics/retention-section";
import { ActivitySection } from "@/components/analytics/activity-section";
import { SessionsSection } from "@/components/analytics/sessions-section";
import { CatalogSection } from "@/components/analytics/catalog-section";
import { MonetizationSection } from "@/components/analytics/monetization-section";
import { ClientsSection } from "@/components/analytics/clients-section";
import { ModsSection } from "@/components/analytics/mods-section";
import { PerfSection } from "@/components/analytics/perf-section";
import { LinkedAccountsSection } from "@/components/analytics/linked-accounts-section";

/** Groups of sections, one per tab, so the page is not one endless scroll. */
const TABS = [
    { id: "overview", label: "Overview" },
    { id: "engagement", label: "Engagement" },
    { id: "catalog", label: "Catalog" },
    { id: "revenue", label: "Revenue" },
    { id: "platform", label: "Clients & performance" },
    { id: "linked", label: "Linked accounts" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/analytics")({
    component: Analytics,
    validateSearch: (search: Record<string, unknown>): { tab?: TabId } => ({
        tab: TABS.find((candidate) => candidate.id === search.tab)?.id,
    }),
});

function Analytics() {
    const { env } = useSession();

    const [rangeId, setRangeId] = useState<RangeId>("30d");
    const [customStart, setCustomStart] = useState(() =>
        shiftDay(utcToday(), -29),
    );
    const [customEnd, setCustomEnd] = useState(() => utcToday());
    const [catalogSort, setCatalogSort] = useState<CatalogSort>("views");
    const [catalogLimit, setCatalogLimit] = useState(50);

    const [armed, setArmed] = useState(false);
    const [nonce, setNonce] = useState(0);

    const base = { env, nonce };
    const health = useAnalyticsQuery<HealthResponse>("/health", {
        ...base,
        enabled: armed,
    });
    const realtime = useAnalyticsQuery<RealtimeResponse>("/realtime", {
        ...base,
        enabled: armed,
        refetchInterval: 15_000,
    });

    const range = useMemo(
        () => resolveRange(rangeId, customStart, customEnd, health.data?.earliest_day),
        [rangeId, customStart, customEnd, health.data?.earliest_day],
    );
    const params: QueryParams = { start: range.start, end: range.end };
    // All-time needs the rollup's first day before it can be sent as bounds,
    // so hold the other queries until health has answered.
    const enabled =
        armed &&
        (rangeId !== "all" || health.isSuccess || health.isError);

    const spanDays =
        range.start && range.end ? daySpan(range.start, range.end) : null;
    // Names every exported file after the range it was taken over.
    const exportScope =
        range.start && range.end ? `${range.start}_${range.end}` : null;
    const hourlyAvailable =
        spanDays !== null && spanDays > 0 && spanDays <= MAX_HOURLY_SPAN_DAYS;

    const overview = useAnalyticsQuery<OverviewResponse>("/overview", {
        ...base,
        enabled,
        params,
    });
    const daily = useAnalyticsQuery<DailyResponse>("/daily", {
        ...base,
        enabled,
        params,
    });
    const retention = useAnalyticsQuery<RetentionResponse>("/retention", {
        ...base,
        enabled,
        params,
    });
    const activity = useAnalyticsQuery<ActivityResponse>("/activity", {
        ...base,
        enabled,
        params: { ...params, shape: "heatmap" },
    });
    const hourly = useAnalyticsQuery<ActivityResponse>("/activity", {
        ...base,
        enabled: enabled && hourlyAvailable,
        params: { ...params, shape: "series" },
    });
    const sessions = useAnalyticsQuery<SessionsResponse>("/sessions", {
        ...base,
        enabled,
        params,
    });
    const catalog = useAnalyticsQuery<CatalogResponse>("/catalog", {
        ...base,
        enabled,
        params: { ...params, sort: catalogSort, limit: catalogLimit },
    });
    const canSeeRevenue = has(useRequiredMe().permissions, Perm.VIEW_REVENUE);
    const monetization = useAnalyticsQuery<MonetizationResponse>(
        "/monetization",
        { ...base, enabled: enabled && canSeeRevenue, params },
    );
    const clients = useAnalyticsQuery<ClientsResponse>("/clients", {
        ...base,
        enabled,
        params,
    });
    const mods = useAnalyticsQuery<ModsResponse>("/mods", {
        ...base,
        enabled,
        params,
    });
    const perfDaily = useAnalyticsQuery<PerfDailyResponse>("/perf/daily", {
        ...base,
        enabled,
        params,
    });
    const perf = useAnalyticsQuery<PerfResponse>("/perf", { ...base, enabled });
    const perfProfiles = useAnalyticsQuery<PerfProfile[]>("/perf/profiles", {
        ...base,
        enabled,
        params: { limit: 50 },
    });
    const perfAfk = useAnalyticsQuery<PerfAfkResponse>("/perf/afk", {
        ...base,
        enabled,
    });
    const linkedAccounts = useAnalyticsQuery<LinkedAccountsResponse>(
        "/linked-accounts",
        { ...base, enabled, params },
    );
    const anyFetching = [
        overview,
        daily,
        retention,
        activity,
        hourly,
        sessions,
        catalog,
        monetization,
        clients,
        mods,
        perfDaily,
        perf,
        perfProfiles,
        perfAfk,
        linkedAccounts,
        health,
    ].some((query) => query.isFetching);

    const tabs = TABS.filter((one) => one.id !== "revenue" || canSeeRevenue);
    const { tab: wanted } = Route.useSearch();
    const tab = tabs.find((one) => one.id === wanted)?.id ?? "overview";

    return (
        <Page>
            <PageHeader
                title="Analytics"
                description="Daily rollups of players, cosmetics, revenue and client health."
            />
            {/* Sits under the 3rem top bar, so range and tabs stay in reach. */}
            <div className="sticky top-12 z-[5] -mx-4 flex flex-col gap-2 border-b bg-background/90 px-4 pt-2 backdrop-blur md:-mx-6 md:px-6">
                <FilterBar
                    rangeId={rangeId}
                    setRangeId={setRangeId}
                    customStart={customStart}
                    setCustomStart={setCustomStart}
                    customEnd={customEnd}
                    setCustomEnd={setCustomEnd}
                    range={range}
                    spanDays={spanDays}
                    armed={armed}
                    fetching={anyFetching}
                    onLoad={() => {
                        setArmed(true);
                        setNonce((value) => value + 1);
                    }}
                />
                <div className="-mb-px [&>nav]:mt-0 [&>nav]:border-b-0">
                    <LinkTabs to="/analytics" tabs={tabs} active={tab} />
                </div>
            </div>

            {!armed ? (
                <Empty className="border">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <ChartLine />
                        </EmptyMedia>
                        <EmptyTitle>Pick a range, then load</EmptyTitle>
                        <EmptyDescription>
                            Analytics queries are heavy, so nothing runs until
                            you ask.
                        </EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
            <ExportScopeProvider scope={exportScope}>
                {tab === "overview" && (
                    <>
                        <HealthStrip query={health} realtime={realtime} />
                        <OverviewSection query={overview} />
                        <DailySection query={daily} />
                    </>
                )}
                {tab === "engagement" && (
                    <>
                        <RetentionSection query={retention} />
                        <ActivitySection
                            heatmap={activity}
                            hourly={hourly}
                            hourlyAvailable={hourlyAvailable}
                        />
                        <SessionsSection query={sessions} />
                    </>
                )}
                {tab === "catalog" && (
                    <CatalogSection
                        query={catalog}
                        sort={catalogSort}
                        setSort={setCatalogSort}
                        limit={catalogLimit}
                        setLimit={setCatalogLimit}
                    />
                )}
                {tab === "revenue" && canSeeRevenue && (
                    <MonetizationSection query={monetization} />
                )}
                {tab === "platform" && (
                    <>
                        <ClientsSection query={clients} />
                        <ModsSection query={mods} />
                        <PerfSection
                            env={env}
                            daily={perfDaily}
                            regressions={perf}
                            profiles={perfProfiles}
                            afk={perfAfk}
                        />
                    </>
                )}
                {tab === "linked" && (
                    <LinkedAccountsSection query={linkedAccounts} />
                )}
            </ExportScopeProvider>
            )}
        </Page>
    );
}
