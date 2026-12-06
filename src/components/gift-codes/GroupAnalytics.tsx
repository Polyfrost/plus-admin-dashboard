import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, Coins, Gift, Hourglass, ShoppingCart, Timer } from "lucide-react";
import { useSession } from "@/lib/session";
import {
    analyticsGet,
    countryName,
    formatDateTime,
    formatDayLabel,
    formatDuration,
    formatNumber,
    formatRate,
    type AccountAgeBucket,
    type GiftCodeGroupDetail,
    type GiftCodeOutcome,
    type GiftCodeOutcomes,
    type MoneyAmount,
} from "@/lib/analytics";
import { formatMinor } from "@/lib/store-api";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ErrorBanner, PlayerLink } from "@/components/store/shared";
import { playerLabel, type PlayerRef } from "@/lib/players-api";
import { ChartCard, ExportScopeProvider, HBarList, LineChart, SERIES_COLORS, StatTile, type ChartSeries } from "@/components/viz";
import { optional, seriesTable } from "@/components/analytics/shared";
import { ChartMarkersFor } from "@/components/analytics/notes";
import { RecipientLabel } from "./parts";
import type { RecipientKind } from "./api";

export const OUTCOMES: readonly { key: GiftCodeOutcome; label: string }[] = [
    { key: "redeemed", label: "Redeemed" },
    { key: "unknown_code", label: "Code doesn't exist" },
    { key: "already_redeemed", label: "Already redeemed it" },
    { key: "group_limit", label: "Already used one from the group" },
    { key: "used_up", label: "Used up" },
    { key: "ended", label: "Ended" },
    { key: "not_started", label: "Not started yet" },
    { key: "disabled", label: "Disabled" },
    { key: "rate_limited", label: "Too many tries" },
    { key: "error", label: "Something broke" },
];

const AGE_BUCKETS: readonly { key: AccountAgeBucket; label: string }[] = [
    { key: "same_day", label: "Made that day" },
    { key: "under_week", label: "Under a week" },
    { key: "under_month", label: "Under a month" },
    { key: "under_year", label: "Under a year" },
    { key: "older", label: "A year or more" },
];

export const formatUsd = (usd: number | null | undefined) => (usd == null ? "Hidden" : formatMinor(Math.round(usd * 100), "usd"));

export function formatRevenue(amounts: MoneyAmount[] | null): string {
    if (!amounts) return "Hidden";
    if (!amounts.length) return "None";
    return amounts.map((amount) => formatMinor(amount.amount_minor, amount.currency)).join(" + ");
}

const hoursText = (hours: number | null) => (hours == null ? "—" : formatDuration(hours * 3600));

export function outcomeItems(outcomes: GiftCodeOutcomes) {
    const total = OUTCOMES.reduce((sum, outcome) => sum + (outcomes[outcome.key] ?? 0), 0);
    return OUTCOMES.map((outcome) => ({
        key: outcome.key,
        label: outcome.label,
        value: outcomes[outcome.key] ?? 0,
        sub: total ? formatRate((outcomes[outcome.key] ?? 0) / total) : undefined,
    }));
}

export function PlayerCell({ player }: { player: PlayerRef | null; children: string }) {
    return <PlayerLink player={player} />;
}

const shareOf = (part: number, whole: number) => (whole ? formatRate(part / whole) : "—");

function Heading({ children, note }: { children: ReactNode; note?: string }) {
    return (
        <div>
            <h3 className="text-sm font-medium">{children}</h3>
            {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
    );
}

export function GroupAnalyticsSheet({ groupId, name, onClose }: { groupId: number; name: string; onClose: () => void }) {
    const { env } = useSession();
    const { data, error, isPending } = useQuery({
        queryKey: ["analytics", "/gift-codes/groups", env, groupId],
        queryFn: () => analyticsGet<GiftCodeGroupDetail>(env, `/gift-codes/groups/${groupId}`),
        enabled: true,
        staleTime: 0,
    });

    return (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-4xl">
                <SheetHeader className="border-b pr-12">
                    <SheetTitle>{data?.group.name ?? name}</SheetTitle>
                    <SheetDescription>Everything since the group was made. Days are UTC.</SheetDescription>
                </SheetHeader>
                <div className="flex flex-col gap-4 p-4">
                    <ErrorBanner error={error} />
                    {isPending ? (
                        <Skeleton className="h-64" />
                    ) : (
                        data && (
                            <ExportScopeProvider scope={`group-${groupId}_all-time`}>
                                <ChartMarkersFor
                                    start={data.redemptions_per_day[0]?.day}
                                    end={data.redemptions_per_day.at(-1)?.day}
                                >
                                    <GroupDetailView detail={data} />
                                </ChartMarkersFor>
                            </ExportScopeProvider>
                        )
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}

function GroupDetailView({ detail }: { detail: GiftCodeGroupDetail }) {
    const { group, funnel, timing, after, cost } = detail;
    const days = detail.redemptions_per_day;
    const dayLabels = days.map((day) => formatDayLabel(day.day));
    const daySeries: ChartSeries[] = [
        { key: "redemptions", name: "Redemptions", color: SERIES_COLORS[0], values: days.map((day) => day.redemptions) },
        { key: "redeemers", name: "Players", color: SERIES_COLORS[1], values: days.map((day) => day.redeemers) },
    ];
    const outcomes = outcomeItems(detail.outcomes);
    const ages = AGE_BUCKETS.map((bucket) => ({
        key: bucket.key,
        label: bucket.label,
        value: detail.account_age.find((row) => row.bucket === bucket.key)?.players ?? 0,
    }));
    const countries = detail.countries.map((row, index) => ({
        key: `${row.country ?? "unknown"}-${index}`,
        label: countryName(row.country),
        value: row.players,
    }));
    const stillIn7 = Math.max(0, after.redeemers - after.eligible_7d);
    const stillIn30 = Math.max(0, after.redeemers - after.eligible_30d);

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <RecipientLabel group={{ recipient_kind: group.recipient_kind as RecipientKind, recipient: group.recipient }} />
                <span>Made {formatDateTime(group.created_at)}</span>
                {group.one_per_player && <span>One code per player</span>}
            </div>
            {group.notes && <p className="text-sm whitespace-pre-line">{group.notes}</p>}

            <ChartCard
                title="From code to redemption"
                subtitle={`${formatNumber(funnel.redemptions)} redemptions in total`}
            >
                <HBarList
                    items={[
                        { key: "codes", label: "Codes", value: funnel.codes },
                        {
                            key: "exported",
                            label: "Exported",
                            value: funnel.exported_codes,
                            sub: `${shareOf(funnel.exported_codes, funnel.codes)} of codes`,
                        },
                        {
                            key: "redeemed",
                            label: "Redeemed",
                            value: funnel.redeemed_codes,
                            sub: `${optional(funnel.redemption_rate, formatRate)} of codes · ${optional(funnel.exported_redemption_rate, formatRate)} of exported`,
                        },
                    ]}
                    formatValue={formatNumber}
                    empty="No codes yet."
                />
            </ChartCard>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile
                    icon={<Hourglass />}
                    label="First redemption"
                    value={hoursText(timing.hours_to_first_redemption)}
                    sub={
                        timing.first_redemption_at
                            ? `After the group was made · ${formatDateTime(timing.first_redemption_at)}`
                            : "Nobody has redeemed one yet"
                    }
                />
                <StatTile
                    icon={<Clock />}
                    label="Last redemption"
                    value={timing.last_redemption_at ? formatDayLabel(timing.last_redemption_at.slice(0, 10)) : "—"}
                    sub={timing.last_redemption_at ? formatDateTime(timing.last_redemption_at) : undefined}
                />
                <StatTile
                    icon={<Timer />}
                    label="Export to redemption"
                    value={hoursText(timing.median_hours_export_to_redeem)}
                    sub="Median time between a code's first export and its redemption"
                />
                <StatTile
                    icon={<Gift />}
                    label="Redemptions"
                    value={formatNumber(funnel.redemptions)}
                    sub={`${formatNumber(after.redeemers)} players`}
                />
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <ChartCard
                    title="Redemptions per day"
                    className="lg:col-span-2"
                    table={seriesTable("Day", dayLabels, daySeries)}
                >
                    <LineChart labels={dayLabels} x={days.map((day) => day.day)} series={daySeries} />
                </ChartCard>
                <ChartCard
                    title="Attempts"
                    subtitle="What happened when players typed in one of these codes"
                    table={{ columns: ["Outcome", "Attempts"], rows: outcomes.map((item) => [item.label, formatNumber(item.value)]) }}
                >
                    <HBarList items={outcomes} formatValue={formatNumber} empty="Nobody has tried a code yet." />
                </ChartCard>
                <ChartCard
                    title="Account age"
                    subtitle="How old each player's account was when they redeemed"
                    table={{ columns: ["Account age", "Players"], rows: ages.map((item) => [item.label, formatNumber(item.value)]) }}
                >
                    <HBarList items={ages} formatValue={formatNumber} color={SERIES_COLORS[2]} />
                </ChartCard>
                <ChartCard
                    title="Clients"
                    subtitle="Where players redeemed from"
                    table={{
                        columns: ["Client version", "Where", "Players"],
                        rows: detail.clients.map((row) => [
                            row.client_version ?? "Not reported",
                            row.in_game === null ? "Not reported" : row.in_game ? "In game" : "Outside the game",
                            formatNumber(row.players),
                        ]),
                    }}
                />
                <ChartCard
                    title="Countries"
                    table={{ columns: ["Country", "Players"], rows: countries.map((item) => [item.label, formatNumber(item.value)]) }}
                >
                    <HBarList items={countries} formatValue={formatNumber} color={SERIES_COLORS[4]} />
                </ChartCard>
            </div>

            <Heading note="What players did after redeeming. Purchases count as soon as they happen. Playtime only counts players whose first week or month is over.">
                After redeeming
            </Heading>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <StatTile
                    icon={<ShoppingCart />}
                    label="Bought within 7 days"
                    value={formatNumber(after.purchasers_7d)}
                    sub={`${shareOf(after.purchasers_7d, after.redeemers)} of ${formatNumber(after.redeemers)} players`}
                />
                <StatTile
                    icon={<ShoppingCart />}
                    label="Bought within 30 days"
                    value={formatNumber(after.purchasers_30d)}
                    sub={`${shareOf(after.purchasers_30d, after.redeemers)} of ${formatNumber(after.redeemers)} players`}
                />
                {after.revenue_7d && <StatTile icon={<Coins />} label="Revenue within 7 days" value={formatRevenue(after.revenue_7d)} />}
                {after.revenue_30d && <StatTile icon={<Coins />} label="Revenue within 30 days" value={formatRevenue(after.revenue_30d)} />}
                <StatTile
                    label="Played again in days 1 to 7"
                    value={optional(after.retention_7d_rate, formatRate)}
                    sub={
                        <>
                            {formatNumber(after.retained_7d)} of {formatNumber(after.eligible_7d)} players whose first week is over
                            {stillIn7 > 0 && <>. {formatNumber(stillIn7)} more still filling in</>}
                        </>
                    }
                />
                <StatTile
                    label="Played again in days 8 to 30"
                    value={optional(after.retention_30d_rate, formatRate)}
                    sub={
                        <>
                            {formatNumber(after.retained_30d)} of {formatNumber(after.eligible_30d)} players whose first month is over
                            {stillIn30 > 0 && <>. {formatNumber(stillIn30)} more still filling in</>}
                        </>
                    }
                />
            </div>

            <Heading note="What the rewards from this group gave away.">Cost</Heading>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <StatTile
                    icon={<Coins />}
                    label="Cosmetics"
                    value={formatUsd(cost.cosmetics_usd)}
                    sub={`${formatNumber(cost.cosmetics_granted)} granted`}
                />
                <StatTile label="Coupons issued" value={formatNumber(cost.coupons_issued)} />
                <StatTile label="Other rewards issued" value={formatNumber(cost.external_rewards_issued)} />
            </div>

            <ChartCard
                title="Exports of this group"
                subtitle="Latest first. Exports of all codes that included this group aren't listed."
                table={{
                    columns: ["Exported", "By", "Codes"],
                    rows: detail.exports.map((row) => [
                        formatDateTime(row.exported_at),
                        <PlayerCell player={row.by}>{playerLabel(row.by)}</PlayerCell>,
                        row.completed ? formatNumber(row.rows) : `${formatNumber(row.rows)}, stopped early`,
                    ]),
                }}
            />
        </div>
    );
}
