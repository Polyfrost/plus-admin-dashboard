import { useState } from "react";
import { formatDayLabel, formatDuration, formatNumber, shiftDay, toHours, utcToday } from "@/lib/analytics";
import { DAY_PERIODS, rangeLabel } from "@/lib/analytics-range";
import {
    cosmeticName,
    formatTime,
    ownedNames,
    usePlayerActivity,
    usePlayerResource,
    type ClaimGranted,
    type PlayerActivity,
    type PlayerCatalog,
    type PlayerInventory,
} from "@/lib/players-api";
import { Skeleton } from "@/components/ui/skeleton";
import { ChartCard, LineChart, SERIES_COLORS, StatTile } from "@/components/viz";
import { ChartMarkersFor } from "@/components/analytics/notes";
import { Badge, Block, ErrorBanner, Muted, OptionSelect, Table } from "@/components/store/shared";

const PERIODS = [...DAY_PERIODS, { value: "1000", label: "Last 1000 days" }];

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

const KIND_TONE = { granted: "green", revoked: "red", expired: "amber" } as const;

export function PlayerActivityTab({ uuid, catalog }: { uuid: string; catalog: PlayerCatalog | undefined }) {
    const [days, setDays] = useState(90);
    const end = utcToday();
    const activity = usePlayerActivity(uuid, shiftDay(end, 1 - days), end);
    // Revoked or expired cosmetics are no longer in the inventory, so the catalog backs it up.
    const inventory = usePlayerResource<PlayerInventory>(uuid, "inventory");
    const owned = ownedNames(inventory.data?.items ?? []);
    const nameOf = (id: number) => owned.get(id) ?? cosmeticName(catalog, id);

    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
                <OptionSelect
                    aria-label="Period"
                    value={String(days)}
                    onChange={(next) => setDays(Number(next))}
                    options={PERIODS}
                    className="w-auto min-w-40"
                />
                {activity.data && <span className="text-xs text-muted-foreground">{rangeLabel(activity.data.start, activity.data.end)}</span>}
            </div>
            <ErrorBanner error={activity.error} />
            {activity.isPending && <Skeleton className="h-80" />}
            {activity.data && <Activity data={activity.data} nameOf={nameOf} />}
        </div>
    );
}

function Activity({ data, nameOf }: { data: PlayerActivity; nameOf: (id: number) => string }) {
    const playtime = data.daily.reduce((sum, day) => sum + day.playtime_seconds, 0);
    const sessions = data.daily.reduce((sum, day) => sum + day.sessions, 0);
    const loginDays = data.daily.filter((day) => day.logged_in).length;

    return (
        <>
            <div className="grid gap-3 sm:grid-cols-3">
                <StatTile label="Playtime" value={formatDuration(playtime)} />
                <StatTile label="Sessions" value={formatNumber(sessions)} />
                <StatTile label="Days logged in" value={`${loginDays} of ${data.daily.length}`} />
            </div>

            <ChartCard
                title="Playtime and sessions"
                subtitle="Per UTC day. A login with no playtime still counts as a day logged in."
                table={{
                    columns: ["Day", "Logged in", "Playtime", "Sessions"],
                    rows: data.daily.map((day) => [day.day, day.logged_in ? "Yes" : "No", formatDuration(day.playtime_seconds), day.sessions]),
                }}
            >
                <ChartMarkersFor start={data.daily[0]?.day} end={data.daily.at(-1)?.day}>
                    <LineChart
                        labels={data.daily.map((day) => formatDayLabel(day.day))}
                        x={data.daily.map((day) => day.day)}
                        series={[
                            { key: "hours", name: "Playtime (hours)", color: SERIES_COLORS[0], values: data.daily.map((day) => toHours(day.playtime_seconds)) },
                            { key: "sessions", name: "Sessions", color: SERIES_COLORS[1], values: data.daily.map((day) => day.sessions) },
                        ]}
                    />
                </ChartMarkersFor>
            </ChartCard>

            <Block title="Recent sessions" note="Newest first, at most 50.">
                <Table headers={["Started", "Length", "Ended"]} empty={data.sessions.length === 0} emptyText="No sessions.">
                    {data.sessions.map((session) => (
                        <tr key={session.id}>
                            <td>{formatTime(session.started_at)}</td>
                            <td className="tabular-nums">{formatDuration(session.duration_seconds)}</td>
                            <td>
                                {session.ended_at ? (
                                    <>
                                        {formatTime(session.ended_at)}
                                        {session.end_reason && <span className="ml-2 text-xs text-muted-foreground">{label(session.end_reason)}</span>}
                                    </>
                                ) : (
                                    <Badge tone="green">Open · last heartbeat {formatTime(session.last_heartbeat_at)}</Badge>
                                )}
                            </td>
                        </tr>
                    ))}
                </Table>
            </Block>

            <Block title="Clients" note="The client they reported each day in the period, newest first.">
                <Table headers={["Day", "Client", "Minecraft", "Loader", "OS", "Country"]} empty={data.clients.length === 0} emptyText="No client reports in this period.">
                    {data.clients.map((row) => (
                        <tr key={row.day}>
                            <td>{formatDayLabel(row.day)}</td>
                            <td>{row.client_version ?? <Muted>—</Muted>}</td>
                            <td>{row.minecraft_version ?? <Muted>—</Muted>}</td>
                            <td>{row.loader ?? <Muted>—</Muted>}</td>
                            <td>{row.os ?? <Muted>—</Muted>}</td>
                            <td>{row.country ?? <Muted>—</Muted>}</td>
                        </tr>
                    ))}
                </Table>
            </Block>

            <Block title="Performance reports" note={`${formatNumber(data.perf.total_reports)} in total; the latest 5.`}>
                <Table headers={["Reported", "Client", "Hardware", "Mods", "Avg / median / 1% low FPS"]} empty={data.perf.latest.length === 0} emptyText="No performance reports.">
                    {data.perf.latest.map((run) => (
                        <tr key={run.id}>
                            <td>{formatTime(run.reported_at)}</td>
                            <td>
                                {run.client_version}
                                <div className="text-xs text-muted-foreground">
                                    {run.minecraft_version} · {run.loader} · {run.os}
                                </div>
                            </td>
                            <td className="max-w-xs">
                                <div className="truncate">{run.cpu ?? <Muted>Unknown CPU</Muted>}</div>
                                <div className="truncate text-xs text-muted-foreground">
                                    {run.gpu ?? "Unknown GPU"}
                                    {run.shaders != null && ` · shaders ${run.shaders ? "on" : "off"}`}
                                </div>
                            </td>
                            <td className="tabular-nums">{run.mod_count}</td>
                            <td className="tabular-nums">
                                {Math.round(run.avg_fps)} / {Math.round(run.median_fps)} / {Math.round(run.low1_fps)}
                            </td>
                        </tr>
                    ))}
                </Table>
            </Block>

            <Block title="Event claims">
                <Table headers={["Event", "Slot", "Got", "Claimed"]} empty={data.event_claims.length === 0} emptyText="No event claims.">
                    {data.event_claims.map((claim) => (
                        <tr key={`${claim.event_id}:${claim.slot}`}>
                            <td>
                                {claim.event_name ?? <Muted>Deleted event</Muted>}
                                <div className="text-xs text-muted-foreground">#{claim.event_id}</div>
                            </td>
                            <td className="font-mono text-xs">{claim.slot}</td>
                            <td>
                                <Granted granted={claim.granted} nameOf={nameOf} />
                            </td>
                            <td>{formatTime(claim.claimed_at)}</td>
                        </tr>
                    ))}
                </Table>
            </Block>

            <Block title="Ownership history" note="Newest first, at most 100.">
                {data.ownership_events.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No ownership changes.</p>
                ) : (
                    <ol className="flex flex-col border-l pl-4">
                        {data.ownership_events.map((event) => (
                            <li key={event.id} className="relative py-1.5 text-sm">
                                <span aria-hidden className="absolute top-3 -left-[21px] size-2.5 rounded-full border-2 border-background bg-muted-foreground" />
                                <Badge tone={KIND_TONE[event.kind as keyof typeof KIND_TONE] ?? "gray"}>{label(event.kind)}</Badge>{" "}
                                {nameOf(event.cosmetic_id)}
                                <span className="ml-2 text-xs text-muted-foreground">
                                    #{event.cosmetic_id} · {label(event.provider)}
                                    {event.transaction_id != null && ` · order #${event.transaction_id}`}
                                    {event.expires_at && ` · until ${formatTime(event.expires_at)}`}
                                    {" · "}
                                    {formatTime(event.occurred_at)}
                                </span>
                            </li>
                        ))}
                    </ol>
                )}
            </Block>
        </>
    );
}

function Granted({ granted, nameOf }: { granted: ClaimGranted; nameOf: (id: number) => string }) {
    switch (granted.type) {
        case "cosmetic": {
            const ids = [...granted.cosmetic_ids, ...granted.emote_ids];
            return ids.length === 0 ? <Muted>Nothing new</Muted> : <span>{ids.map(nameOf).join(", ")}</span>;
        }
        case "coupon":
            return (
                <span>
                    Coupon <span className="font-mono text-xs">{granted.code}</span>
                    {granted.expires_at && <span className="ml-1 text-xs text-muted-foreground">until {formatTime(granted.expires_at)}</span>}
                </span>
            );
        case "external":
            return <span>{granted.name}</span>;
        default:
            return <Muted>Unknown reward</Muted>;
    }
}
