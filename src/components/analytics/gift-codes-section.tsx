import { useState, type ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Coins, Gift, MousePointerClick, Ticket } from "lucide-react";
import {
    formatDateTime,
    formatDayLabel,
    formatDuration,
    formatNumber,
    formatRate,
    type GiftCodesResponse,
} from "@/lib/analytics";
import {
    ChartCard,
    ColumnChart,
    HBarList,
    SERIES_COLORS,
    Section,
    StatTile,
    type ChartSeries,
} from "@/components/viz";
import { PlayerLink } from "@/components/store/shared";
import { playerLabel } from "@/lib/players-api";
import {
    SectionBody,
    TileGrid,
    optional,
} from "@/components/analytics/shared";
import { kindLabel } from "@/components/gift-codes/api";
import {
    GroupAnalyticsSheet,
    OUTCOMES,
    PlayerCell,
    formatRevenue,
    formatUsd,
    outcomeItems,
} from "@/components/gift-codes/GroupAnalytics";

const DEFINITION =
    "Every time a player typed in a gift code during the range, and what came of it. Days are UTC. A redemption is one player redeeming one code; players count once however many codes they redeemed. Purchases and revenue cover the 30 days after a player's first redemption in the range, and revenue needs View revenue. Cost is the USD value of the cosmetics given away.";

const NOT_OPEN = ["disabled", "ended", "not_started"] as const;

type Opened = { id: number; name: string };

const groupLabel = (id: number | null, name: string | null) =>
    name ?? (id === null ? "No group" : `Group #${id}`);

function GroupButton({
    id,
    onOpen,
    children,
}: {
    id: number | null;
    onOpen: (group: Opened) => void;
    children: string;
}) {
    if (id === null) return <>{children}</>;
    return (
        <button
            type="button"
            onClick={() => onOpen({ id, name: children })}
            className="rounded text-left text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        >
            {children}
        </button>
    );
}

function Players({
    players,
    total = players.length,
}: {
    players: { uuid: string; username: string | null }[];
    total?: number;
    children: string;
}) {
    const shown = players.slice(0, 4);
    const more = Math.max(total, players.length) - shown.length;
    const parts: ReactNode[] = [];
    shown.forEach((player, index) => {
        if (index) parts.push(", ");
        parts.push(<PlayerLink key={player.uuid} player={player} />);
    });
    if (more > 0) parts.push(` +${formatNumber(more)} more`);
    return <span className="whitespace-normal">{parts}</span>;
}

export function GiftCodesSection({
    query,
    canSeeRevenue,
}: {
    query: UseQueryResult<GiftCodesResponse>;
    canSeeRevenue: boolean;
}) {
    const [opened, setOpened] = useState<Opened | null>(null);

    return (
        <Section id="gift-codes" title="Gift codes" description={DEFINITION}>
            <SectionBody query={query} what="gift codes">
                {(data, dimmed) => (
                    <GiftCodesView
                        data={data}
                        dimmed={dimmed}
                        canSeeRevenue={canSeeRevenue}
                        onOpen={setOpened}
                    />
                )}
            </SectionBody>
            {opened && (
                <GroupAnalyticsSheet
                    groupId={opened.id}
                    name={opened.name}
                    onClose={() => setOpened(null)}
                />
            )}
        </Section>
    );
}

function GiftCodesView({
    data,
    dimmed,
    canSeeRevenue,
    onOpen,
}: {
    data: GiftCodesResponse;
    dimmed: boolean;
    canSeeRevenue: boolean;
    onOpen: (group: Opened) => void;
}) {
    const { totals, suspicious } = data;
    const days = data.attempts_per_day;
    const labels = days.map((day) => formatDayLabel(day.day));
    const series: ChartSeries[] = [
        {
            key: "redeemed",
            name: "Redeemed",
            color: SERIES_COLORS[5],
            values: days.map((day) => day.redeemed),
        },
        {
            key: "unknown_code",
            name: "Code doesn't exist",
            color: SERIES_COLORS[1],
            values: days.map((day) => day.unknown_code),
        },
        {
            key: "already_redeemed",
            name: "Already redeemed it",
            color: SERIES_COLORS[0],
            values: days.map((day) => day.already_redeemed),
        },
        {
            key: "group_limit",
            name: "Already used one from the group",
            color: SERIES_COLORS[6],
            values: days.map((day) => day.group_limit),
        },
        {
            key: "used_up",
            name: "Used up",
            color: SERIES_COLORS[3],
            values: days.map((day) => day.used_up),
        },
        {
            key: "not_open",
            name: "Disabled, ended or not started",
            color: SERIES_COLORS[2],
            values: days.map((day) =>
                NOT_OPEN.reduce((sum, key) => sum + day[key], 0),
            ),
        },
        {
            key: "rate_limited",
            name: "Too many tries",
            color: SERIES_COLORS[4],
            values: days.map((day) => day.rate_limited),
        },
        {
            key: "error",
            name: "Something broke",
            color: SERIES_COLORS[7],
            values: days.map((day) => day.error),
        },
    ];
    const outcomes = outcomeItems(data.outcomes);
    const showRevenue =
        canSeeRevenue && data.by_recipient.some((row) => row.revenue_30d);
    const at = (iso: string) => formatDateTime(iso);

    return (
        <div className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}>
            <TileGrid>
                <StatTile
                    icon={<Gift />}
                    label="Redemptions"
                    value={formatNumber(totals.redemptions)}
                    sub={`${formatNumber(totals.redeemers)} players · ${formatNumber(totals.new_redeemers)} new`}
                />
                <StatTile
                    icon={<MousePointerClick />}
                    label="Attempts"
                    value={formatNumber(totals.attempts)}
                    sub={`${formatNumber(totals.failed_attempts)} failed${
                        totals.attempts
                            ? `, ${formatRate(totals.failed_attempts / totals.attempts)}`
                            : ""
                    }`}
                />
                <StatTile
                    icon={<Coins />}
                    label="Cosmetics given away"
                    value={formatUsd(totals.cost_usd)}
                    sub={`${formatNumber(totals.cosmetics_granted)} cosmetics granted`}
                />
                <StatTile
                    icon={<Ticket />}
                    label="Other rewards"
                    value={formatNumber(
                        totals.coupons_issued + totals.external_rewards_issued,
                    )}
                    sub={`${formatNumber(totals.coupons_issued)} coupons · ${formatNumber(totals.external_rewards_issued)} other`}
                />
            </TileGrid>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <ChartCard
                    title="Attempts per day"
                    subtitle="Redeemed next to each way an attempt can fail"
                    className="xl:col-span-2"
                    table={{
                        columns: ["Day", ...OUTCOMES.map((one) => one.label)],
                        rows: days.map((day) => [
                            day.day,
                            ...OUTCOMES.map((one) => formatNumber(day[one.key])),
                        ]),
                    }}
                >
                    <ColumnChart
                        labels={labels}
                        x={days.map((day) => day.day)}
                        series={series}
                        stacked
                    />
                </ChartCard>
                <ChartCard
                    title="Outcomes"
                    subtitle="Every attempt in the range"
                    table={{
                        columns: ["Outcome", "Attempts", "Share"],
                        rows: outcomes.map((item) => [
                            item.label,
                            formatNumber(item.value),
                            item.sub ?? "—",
                        ]),
                    }}
                >
                    <HBarList
                        items={outcomes}
                        formatValue={formatNumber}
                        empty="Nobody tried a code in this range."
                    />
                </ChartCard>
            </div>

            <ChartCard
                title="By who it's for"
                subtitle="Groups added up by their kind and name. Groups, codes and codes redeemed count all time; the rest covers the range. Bought means any order within 30 days of the player's first redemption in the range."
                table={{
                    columns: [
                        "Who it's for",
                        "Kind",
                        "Groups, all time",
                        "Codes, all time",
                        "Codes redeemed, all time",
                        "Redemptions",
                        "Players",
                        "Bought within 30 days",
                        ...(showRevenue ? ["Revenue within 30 days"] : []),
                        "Cosmetics given away",
                    ],
                    rows: data.by_recipient.map((row) => [
                        row.recipient_kind === null ? "Codes outside a group" : (row.recipient ?? "No name"),
                        row.recipient_kind === null ? "" : kindLabel(row.recipient_kind),
                        formatNumber(row.groups),
                        formatNumber(row.codes),
                        formatNumber(row.redeemed_codes),
                        formatNumber(row.redemptions),
                        formatNumber(row.redeemers),
                        formatNumber(row.purchasers_30d),
                        ...(showRevenue ? [formatRevenue(row.revenue_30d)] : []),
                        formatUsd(row.cost_usd),
                    ]),
                }}
            />

            <ChartCard
                title="Top groups"
                subtitle="The 50 groups with the most redemptions in the range. Redemptions cover the range; the other counts are all time. Open one for its full breakdown."
                table={{
                    columns: [
                        "Group",
                        "Who it's for",
                        "Codes, all time",
                        "Exported, all time",
                        "Codes redeemed, all time",
                        "Redemptions",
                        "Redeemed, all time",
                    ],
                    rows: data.groups.map((group) => [
                        <GroupButton id={group.id} onOpen={onOpen}>
                            {groupLabel(group.id, group.name)}
                        </GroupButton>,
                        group.recipient
                            ? `${group.recipient} (${kindLabel(group.recipient_kind)})`
                            : kindLabel(group.recipient_kind),
                        formatNumber(group.codes),
                        formatNumber(group.exported_codes),
                        formatNumber(group.redeemed_codes),
                        formatNumber(group.redemptions),
                        optional(group.redemption_rate, formatRate),
                    ]),
                }}
            />

            <div className="flex flex-col gap-1 pt-2">
                <h3 className="text-base font-semibold tracking-tight">
                    Suspicious activity
                </h3>
                <p className="text-sm text-muted-foreground">
                    Patterns worth a second look. None of them is proof on its
                    own.
                </p>
            </div>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <ChartCard
                    title="Shared addresses"
                    subtitle="Several accounts redeeming from one IP address. Could be alts farming codes, or a shared network like a school."
                    table={{
                        columns: [
                            "Address",
                            "Accounts",
                            "Redemptions",
                            "Groups",
                            "First",
                            "Last",
                            "Players",
                        ],
                        rows: suspicious.shared_addresses.map((row) => [
                            <span className="font-mono">{row.address}</span>,
                            formatNumber(row.accounts),
                            formatNumber(row.redemptions),
                            formatNumber(row.groups),
                            at(row.first_at),
                            at(row.last_at),
                            <Players players={row.players} total={row.accounts}>
                                {row.players.map(playerLabel).join(", ")}
                            </Players>,
                        ]),
                    }}
                />
                <ChartCard
                    title="Guessers"
                    subtitle="Players who keep typing codes that don't exist, likely trying to guess real ones."
                    table={{
                        columns: [
                            "Player",
                            "Codes that don't exist",
                            "Too many tries",
                            "Last try",
                        ],
                        rows: suspicious.guessers.map((row) => [
                            <PlayerCell player={row.player}>
                                {playerLabel(row.player)}
                            </PlayerCell>,
                            formatNumber(row.unknown_attempts),
                            formatNumber(row.rate_limited),
                            at(row.last_at),
                        ]),
                    }}
                />
                <ChartCard
                    title="Possibly leaked codes"
                    subtitle="Codes that turned away many different players because they were used up, or the player already had this code or another one from its group. That usually means someone posted them publicly."
                    table={{
                        columns: [
                            "Code",
                            "Group",
                            "Blocked tries",
                            "Players",
                            "Last try",
                        ],
                        rows: suspicious.leaked_codes.map((row) => [
                            <span className="font-mono">{row.code}</span>,
                            <GroupButton id={row.group_id} onOpen={onOpen}>
                                {groupLabel(row.group_id, row.group_name)}
                            </GroupButton>,
                            formatNumber(row.blocked_attempts),
                            formatNumber(row.distinct_players),
                            at(row.last_at),
                        ]),
                    }}
                />
                <ChartCard
                    title="Fast redemptions after export"
                    subtitle="Codes redeemed very soon after their CSV was exported, before they were likely handed out."
                    table={{
                        columns: [
                            "Code",
                            "Group",
                            "Player",
                            "Exported",
                            "Redeemed",
                            "Gap",
                        ],
                        rows: suspicious.fast_redemptions.map((row) => [
                            <span className="font-mono">{row.code}</span>,
                            <GroupButton id={row.group_id} onOpen={onOpen}>
                                {groupLabel(row.group_id, row.group_name)}
                            </GroupButton>,
                            <PlayerCell player={row.player}>
                                {playerLabel(row.player)}
                            </PlayerCell>,
                            at(row.exported_at),
                            at(row.redeemed_at),
                            formatDuration(row.seconds),
                        ]),
                    }}
                />
            </div>
        </div>
    );
}
