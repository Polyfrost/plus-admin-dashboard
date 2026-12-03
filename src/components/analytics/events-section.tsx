import { useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { CalendarDays, Gift, Hand, TrendingUp, UserPlus, Users } from "lucide-react";
import {
    formatDateTime,
    formatDayLabel,
    formatNumber,
    formatRate,
    shiftDay,
    type EventDetail,
    type EventSummary,
} from "@/lib/analytics";
import { useAnalyticsQuery, type QueryOptions } from "@/lib/analytics-query";
import {
    ChartCard,
    ColumnChart,
    HBarList,
    LineChart,
    SERIES_COLORS,
    Section,
    StatTile,
    type ChartSeries,
} from "@/components/viz";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    SectionBody,
    TileGrid,
    optional,
    seriesTable,
} from "@/components/analytics/shared";

const DEFINITION =
    "A player is active on a UTC day they have playtime on. Active players are those active on any day the event touches, from its first to its last UTC day; a running event counts up to today. Participants are distinct players with a claim, and the participation rate is the share of active players who claimed, so a claimer without recorded playtime is not in it. New players are those whose first login falls between the event's start and end. These figures cover each event's own days, not the range picked above.";

const eventPeriod = (event: EventSummary) =>
    event.first_day === event.last_day
        ? formatDayLabel(event.first_day)
        : `${formatDayLabel(event.first_day)} – ${formatDayLabel(event.last_day)}`;

export function EventsSection({
    query,
    fetch,
}: {
    query: UseQueryResult<EventSummary[]>;
    fetch: QueryOptions;
}) {
    const [selected, setSelected] = useState<string>();
    const id = selected ?? (query.data?.[0] ? String(query.data[0].id) : undefined);
    const detail = useAnalyticsQuery<EventDetail>(`/reward-events/${id}`, {
        ...fetch,
        params: {},
        enabled: fetch.enabled && id !== undefined,
    });

    return (
        <Section id="events" title="Events" description={DEFINITION}>
            <SectionBody query={query} what="events">
                {(events, dimmed) => (
                    <div
                        className={`grid grid-cols-1 gap-4 xl:grid-cols-2 ${dimmed ? "opacity-50" : ""}`}
                    >
                        <ChartCard
                            title="Participation rate"
                            subtitle="Share of each event's active players who claimed, latest first"
                        >
                            <HBarList
                                items={events.map((event) => ({
                                    key: String(event.id),
                                    label: event.name,
                                    value: (event.participation_rate ?? 0) * 100,
                                    sub: `${formatNumber(event.active_participants)}/${formatNumber(event.active_players)}`,
                                }))}
                                formatValue={(value) => `${value.toFixed(1)}%`}
                                empty="No events yet."
                            />
                        </ChartCard>
                        <ChartCard
                            title="Every event"
                            table={{
                                columns: [
                                    "Event",
                                    "Days (UTC)",
                                    "Participants",
                                    "Claims",
                                    "Active players",
                                    "Active participants",
                                    "Participation",
                                    "New players",
                                    "New players who claimed",
                                ],
                                rows: events.map((event) => [
                                    event.name,
                                    eventPeriod(event),
                                    formatNumber(event.participants),
                                    formatNumber(event.claims),
                                    formatNumber(event.active_players),
                                    formatNumber(event.active_participants),
                                    optional(event.participation_rate, formatRate),
                                    formatNumber(event.new_players),
                                    formatNumber(event.new_players_claimed),
                                ]),
                            }}
                        />
                    </div>
                )}
            </SectionBody>

            {query.data && query.data.length > 0 && (
                <>
                    <div className="flex items-center gap-2">
                        <Select value={id} onValueChange={setSelected}>
                            <SelectTrigger aria-label="Event" className="min-w-64">
                                <CalendarDays className="text-muted-foreground" />
                                <SelectValue placeholder="Pick an event" />
                            </SelectTrigger>
                            <SelectContent>
                                {query.data.map((event) => (
                                    <SelectItem key={event.id} value={String(event.id)}>
                                        {event.name} · {eventPeriod(event)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <SectionBody query={detail} what="the event">
                        {(event, dimmed) => (
                            <EventDetailView event={event} dimmed={dimmed} />
                        )}
                    </SectionBody>
                </>
            )}
        </Section>
    );
}

export function EventDetailView({
    event,
    dimmed,
}: {
    event: EventDetail;
    dimmed: boolean;
}) {
    const slotLabels = event.slots.map((slot) => slot.slot);
    const slotSeries: ChartSeries[] = [
        {
            key: "claims",
            name: "Claims",
            color: SERIES_COLORS[0],
            values: event.slots.map((slot) => slot.claims),
        },
    ];
    const dayLabels = event.claims_per_day.map((day) => formatDayLabel(day.day));
    const daySeries: ChartSeries[] = [
        {
            key: "claims",
            name: "Claims",
            color: SERIES_COLORS[0],
            values: event.claims_per_day.map((day) => day.claims),
        },
        {
            key: "players",
            name: "Players who claimed",
            color: SERIES_COLORS[1],
            values: event.claims_per_day.map((day) => day.players),
        },
    ];
    const retention = event.retention;
    const retentionSeries: ChartSeries[] = retention
        ? [
              {
                  key: "rate",
                  name: "Played again",
                  color: SERIES_COLORS[2],
                  values: [
                      retention.participant_rate == null
                          ? null
                          : retention.participant_rate * 100,
                      retention.non_participant_rate == null
                          ? null
                          : retention.non_participant_rate * 100,
                  ],
              },
          ]
        : [];
    const at = (value?: string | null) => (value ? formatDateTime(value) : "—");

    return (
        <div className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}>
            <TileGrid>
                <StatTile
                    icon={<Users size={16} />}
                    label="Participants"
                    value={formatNumber(event.participants)}
                    sub={`${formatNumber(event.claims)} claims · ${eventPeriod(event)}`}
                />
                <StatTile
                    icon={<TrendingUp size={16} />}
                    label="Participation rate"
                    value={optional(event.participation_rate, formatRate)}
                    sub={`${formatNumber(event.active_participants)} of ${formatNumber(event.active_players)} active players`}
                />
                <StatTile
                    icon={<UserPlus size={16} />}
                    label="New players"
                    value={formatNumber(event.new_players)}
                    sub={`${formatNumber(event.new_players_claimed)} of them claimed`}
                />
                <StatTile
                    icon={<Gift size={16} />}
                    label="Cosmetics granted"
                    value={formatNumber(event.cosmetics_granted)}
                    sub="Distinct player-item pairs; a group's variants count once"
                />
            </TileGrid>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <ChartCard
                    title="Claims per slot"
                    subtitle="In opening order; slots removed after being claimed come last"
                    table={{
                        columns: ["Slot", "Opens", "Closes", "Claims", "First claim", "Last claim"],
                        rows: event.slots.map((slot) => [
                            slot.slot,
                            at(slot.opens_at),
                            at(slot.closes_at),
                            formatNumber(slot.claims),
                            at(slot.first_claim_at),
                            at(slot.last_claim_at),
                        ]),
                    }}
                >
                    <ColumnChart labels={slotLabels} series={slotSeries} />
                </ChartCard>
                <ChartCard
                    title="Claims per day"
                    subtitle="Per UTC day, through the last day or today"
                    table={seriesTable("Day", dayLabels, daySeries)}
                >
                    <LineChart labels={dayLabels} x={event.claims_per_day.map((day) => day.day)} series={daySeries} />
                </ChartCard>
                <ChartCard
                    title="Cosmetics granted"
                    subtitle="Distinct players the event granted each item to, owned before or not"
                    table={{
                        columns: ["Item", "Players"],
                        rows: event.cosmetics.map((cosmetic) => [
                            cosmetic.name ?? "—",
                            formatNumber(cosmetic.players),
                        ]),
                    }}
                >
                    <HBarList
                        items={event.cosmetics.map((cosmetic) => ({
                            key: `${cosmetic.cosmetic_group_id ?? ""}-${cosmetic.cosmetic_id ?? ""}`,
                            label:
                                cosmetic.name ??
                                (cosmetic.cosmetic_group_id != null
                                    ? `Group #${cosmetic.cosmetic_group_id}`
                                    : `Cosmetic #${cosmetic.cosmetic_id}`),
                            value: cosmetic.players,
                        }))}
                        color={SERIES_COLORS[4]}
                        empty="The event granted nothing."
                    />
                </ChartCard>
                <ChartCard
                    title="Claimers vs non-claimers"
                    subtitle={
                        retention
                            ? `Active players who played again ${formatDayLabel(retention.from)} – ${formatDayLabel(retention.to)}`
                            : undefined
                    }
                    table={
                        retention
                            ? {
                                  columns: ["Group", "Players", "Played again", "Rate"],
                                  rows: [
                                      [
                                          "Claimed",
                                          formatNumber(retention.participants),
                                          formatNumber(retention.participants_retained),
                                          optional(retention.participant_rate, formatRate),
                                      ],
                                      [
                                          "Did not claim",
                                          formatNumber(retention.non_participants),
                                          formatNumber(retention.non_participants_retained),
                                          optional(retention.non_participant_rate, formatRate),
                                      ],
                                  ],
                              }
                            : undefined
                    }
                >
                    {retention ? (
                        <ColumnChart
                            labels={[
                                `Claimed · n=${formatNumber(retention.participants)}`,
                                `Did not claim · n=${formatNumber(retention.non_participants)}`,
                            ]}
                            series={retentionSeries}
                            formatValue={(value) => `${value.toFixed(1)}%`}
                            formatTick={(value) => `${value}%`}
                        />
                    ) : (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Hand className="size-4" />
                            Available once the 7 days after the event have passed,
                            from {formatDayLabel(shiftDay(event.last_day, 8))}.
                        </div>
                    )}
                </ChartCard>
            </div>
        </div>
    );
}
