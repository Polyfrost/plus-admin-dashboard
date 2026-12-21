import type { UseQueryResult } from "@tanstack/react-query";
import {
    Activity,
    Boxes,
    CalendarClock,
    Clock,
    Hourglass,
    Link2,
    Package,
    ShoppingCart,
    Timer,
    UserCheck,
    UserPlus,
    UserX,
    Users,
    UsersRound,
} from "lucide-react";
import {
    formatDuration,
    formatNumber,
    percent,
    percentChange,
    type OverviewResponse,
} from "@/lib/analytics";
import { asOfLabel } from "@/lib/analytics-range";
import { ChartCard, PieChart, Section, StatTile } from "@/components/viz";
import {
    SectionBody,
    TileGrid,
    optional,
    previousData,
    versusLabel,
} from "@/components/analytics/shared";

const DISTRIBUTION_BUCKETS = [
    { key: "0", label: "0 items" },
    { key: "1", label: "1 item" },
    { key: "2_5", label: "2–5 items" },
    { key: "6_10", label: "6–10 items" },
    { key: "11_plus", label: "11+ items" },
] as const;

const averageSession = (data: OverviewResponse) =>
    data.playtime.total_sessions > 0
        ? data.playtime.total_seconds / data.playtime.total_sessions
        : null;

export function OverviewSection({
    query,
    previous,
}: {
    query: UseQueryResult<OverviewResponse>;
    /** The period of the same length before, for percent changes. */
    previous?: UseQueryResult<OverviewResponse>;
}) {
    return (
        <Section
            id="overview"
            title="Overview"
            description="Cumulative figures (total users, owned items) are a snapshot at the end of the range — they ignore its start; flow figures (new users, items acquired, playtime, sessions) only count what happened inside it. Percent changes compare against the period of the same length just before; hover one to see which. A range ending today compares a day still running."
        >
            <SectionBody query={query} what="the overview">
                {(data, dimmed) => {
                    const owned = data.owned_items_per_user;
                    const play = data.playtime;
                    const linked = data.linked_accounts;
                    const buckets = DISTRIBUTION_BUCKETS.map((bucket) => ({
                        key: bucket.key,
                        label: bucket.label,
                        value: owned.distribution[bucket.key],
                    }));
                    const bucketTotal = buckets.reduce(
                        (sum, bucket) => sum + bucket.value,
                        0,
                    );

                    const before = previousData(query, previous);
                    const changeLabel = before
                        ? versusLabel(before.period.start, before.period.end)
                        : undefined;
                    const vs = (
                        read: (data: OverviewResponse) => number | null | undefined,
                    ) => ({
                        change: before ? percentChange(read(data), read(before)) : null,
                        changeLabel,
                    });

                    return (
                        <div
                            className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}
                        >
                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
                                <StatTile
                                    hero
                                    icon={<Users size={16} />}
                                    label="Total users"
                                    value={formatNumber(data.total_users)}
                                    {...vs((one) => one.total_users)}
                                    sub={asOfLabel(data.period.end)}
                                />
                                <StatTile
                                    icon={<UserPlus size={16} />}
                                    label="New users"
                                    value={formatNumber(data.new_users)}
                                    {...vs((one) => one.new_users)}
                                    sub="Signed up inside the range"
                                />
                                <StatTile
                                    icon={<UserCheck size={16} />}
                                    label="Monthly active users"
                                    value={formatNumber(
                                        data.monthly_active_users,
                                    )}
                                    {...vs((one) => one.monthly_active_users)}
                                    sub={`${percent(data.monthly_active_users, data.total_users)} of all users`}
                                />
                                <StatTile
                                    icon={<Activity size={16} />}
                                    label="Sessions"
                                    value={formatNumber(play.total_sessions)}
                                    {...vs((one) => one.playtime.total_sessions)}
                                    sub="Started inside the range"
                                />
                            </div>

                            <TileGrid>
                                <StatTile
                                    icon={<Package size={16} />}
                                    label="Owned items"
                                    value={formatNumber(owned.total_owned_items)}
                                    {...vs(
                                        (one) =>
                                            one.owned_items_per_user
                                                .total_owned_items,
                                    )}
                                    sub={asOfLabel(data.period.end)}
                                />
                                <StatTile
                                    icon={<ShoppingCart size={16} />}
                                    label="Items acquired"
                                    value={formatNumber(owned.items_acquired)}
                                    {...vs(
                                        (one) =>
                                            one.owned_items_per_user
                                                .items_acquired,
                                    )}
                                    sub="Inside the range"
                                />
                                <StatTile
                                    icon={<Boxes size={16} />}
                                    label="Avg items / user"
                                    value={owned.average_per_user.toFixed(2)}
                                    {...vs(
                                        (one) =>
                                            one.owned_items_per_user
                                                .average_per_user,
                                    )}
                                    sub={asOfLabel(data.period.end)}
                                />
                                <StatTile
                                    icon={<Users size={16} />}
                                    label="Users owning anything"
                                    value={formatNumber(owned.users_with_any)}
                                    {...vs(
                                        (one) =>
                                            one.owned_items_per_user
                                                .users_with_any,
                                    )}
                                    sub={`${percent(owned.users_with_any, data.total_users)} of all users`}
                                />
                                <StatTile
                                    icon={<Clock size={16} />}
                                    label="Total playtime"
                                    value={formatDuration(play.total_seconds)}
                                    {...vs((one) => one.playtime.total_seconds)}
                                    sub="Inside the range"
                                />
                                <StatTile
                                    icon={<Timer size={16} />}
                                    label="Avg playtime / user"
                                    value={formatDuration(
                                        play.average_seconds_per_user,
                                    )}
                                    sub="Per player active in the range"
                                    {...vs(
                                        (one) =>
                                            one.playtime
                                                .average_seconds_per_user,
                                    )}
                                />
                                <StatTile
                                    icon={<CalendarClock size={16} />}
                                    label="Playtime, last 30 days"
                                    value={formatDuration(play.last_30d_seconds)}
                                    {...vs((one) => one.playtime.last_30d_seconds)}
                                    sub="Always the last 30 days, not the range"
                                />
                                <StatTile
                                    icon={<Hourglass size={16} />}
                                    label="Avg session length"
                                    value={optional(
                                        averageSession(data),
                                        formatDuration,
                                    )}
                                    {...vs(averageSession)}
                                    sub="Total playtime ÷ sessions"
                                />
                                <StatTile
                                    icon={<Link2 size={16} />}
                                    label="Linked accounts"
                                    value={optional(linked?.total_links)}
                                    {...vs((one) => one.linked_accounts?.total_links)}
                                    sub={asOfLabel(data.period.end)}
                                />
                                <StatTile
                                    icon={<UserCheck size={16} />}
                                    label="Users with a linked account"
                                    value={optional(linked?.linked_users)}
                                    {...vs((one) => one.linked_accounts?.linked_users)}
                                    sub={
                                        linked
                                            ? `${percent(linked.linked_users, data.total_users)} of all users`
                                            : undefined
                                    }
                                />
                                <StatTile
                                    icon={<UsersRound size={16} />}
                                    label="Known Minecraft accounts"
                                    value={optional(data.known_accounts)}
                                    {...vs((one) => one.known_accounts)}
                                    sub={`${asOfLabel(data.period.end)} · logged in or not`}
                                />
                                <StatTile
                                    icon={<UserX size={16} />}
                                    label="Never logged in"
                                    value={optional(data.never_logged_in)}
                                    {...vs((one) => one.never_logged_in)}
                                    sub={
                                        data.known_accounts !== undefined
                                            ? `${percent(data.never_logged_in ?? 0, data.known_accounts)} of known accounts`
                                            : undefined
                                    }
                                />
                            </TileGrid>

                            <ChartCard
                                title="Owned items per user"
                                subtitle={`${formatNumber(bucketTotal)} users · ${asOfLabel(data.period.end)} · a variant group counts as one item, as does a cosmetic without variants`}
                                table={{
                                    columns: ["Bucket", "Users", "Share"],
                                    rows: buckets.map((bucket) => [
                                        bucket.label,
                                        formatNumber(bucket.value),
                                        percent(bucket.value, bucketTotal),
                                    ]),
                                }}
                            >
                                <PieChart items={buckets} />
                            </ChartCard>
                        </div>
                    );
                }}
            </SectionBody>
        </Section>
    );
}
