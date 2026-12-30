import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Clock, Coins, Gamepad2, Package, RefreshCw, ShoppingBag, Trophy, Users } from "lucide-react";
import { useRequiredMe, useSession } from "@/lib/session";
import { formatDuration, formatNumber } from "@/lib/analytics";
import { formatMinor } from "@/lib/store-api";
import { Perm, has, toHex } from "@/lib/permissions";
import { adaptColor } from "@/lib/theme";
import {
    outranksPlayer,
    formatTime,
    playerKey,
    usePlayerResource,
    type PlayerCatalog,
    type PlayerSummary,
} from "@/lib/players-api";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatTile } from "@/components/viz";
import { Badge, ErrorBanner, Fact, Muted } from "@/components/store/shared";
import { PlayerSubscriptionsTab } from "@/components/store/SubscriptionsPanel";
import { PlayerOrdersTab } from "./PlayerOrders";
import { PlayerInventoryTab } from "./PlayerInventory";
import { PlayerSocialTab } from "./PlayerSocial";
import { PlayerActivityTab } from "./PlayerActivity";
import { PlayerDevicesTab } from "./PlayerDevices";
import { ImpersonateButton } from "./ImpersonateButton";
import { ImpersonationTokenCard } from "@/components/moderation/impersonations";
import { AuditHistory, useCanSeeHistory } from "@/components/audit/History";

export const PROFILE_VIEWS = ["overview", "purchases", "subscriptions", "cosmetics", "social", "activity", "devices", "history"] as const;
export type ProfileView = (typeof PROFILE_VIEWS)[number];

export function PlayerProfile({
    uuid,
    view,
    onView,
    canOrders,
    catalog,
    cosmetics,
}: {
    uuid: string;
    view: ProfileView;
    onView: (view: ProfileView) => void;
    canOrders: boolean;
    catalog: PlayerCatalog | undefined;
    /** The MANAGE_COSMETICS view of equipped, colors and sets, when allowed. */
    cosmetics: ReactNode;
}) {
    const session = useSession();
    const me = useRequiredMe();
    const queryClient = useQueryClient();
    const summary = usePlayerResource<PlayerSummary>(uuid, "");
    const canHistory = useCanSeeHistory();
    const views = PROFILE_VIEWS.filter((candidate) => (candidate !== "purchases" || canOrders) && (candidate !== "history" || canHistory));
    const active = views.includes(view) ? view : "overview";

    if (summary.isPending) {
        return (
            <div className="flex flex-col gap-4" role="status" aria-label={`Loading ${uuid}`}>
                <Skeleton className="h-32" />
                <Skeleton className="h-64" />
            </div>
        );
    }
    if (!summary.data) return <ErrorBanner error={summary.error} />;
    const player = summary.data;
    const outranks = outranksPlayer(me, player);
    const canEdit = outranks && has(me.permissions, Perm.MANAGE_PLAYERS);

    return (
        <div className="flex flex-col gap-4">
            <Card>
                <CardHeader>
                    <CardTitle className="flex flex-wrap items-center gap-2 text-xl">
                        {player.username ?? "Unknown name"}
                        {player.online ? <Badge tone="green">Online</Badge> : <Badge>Offline</Badge>}
                        {player.blacklisted && <Badge tone="red">Blacklisted</Badge>}
                        {player.status_override && <Badge tone="amber">Shown as {player.status_override}</Badge>}
                        {player.roles.map((role) => (
                            <span
                                key={role.id}
                                className="rounded-md border px-1.5 py-0.5 text-xs font-medium"
                                style={role.color == null ? undefined : { color: adaptColor(toHex(role.color)), borderColor: adaptColor(toHex(role.color)) }}
                            >
                                {role.name}
                            </span>
                        ))}
                    </CardTitle>
                    <CardDescription className="font-mono text-xs select-all">{player.uuid}</CardDescription>
                    <CardAction className="flex gap-2">
                        <ImpersonateButton player={player} />
                        <Button
                            variant="outline"
                            onClick={() => void queryClient.invalidateQueries({ queryKey: playerKey(session.env, uuid) })}
                            disabled={summary.isFetching}
                        >
                            <RefreshCw className={summary.isFetching ? "animate-spin" : undefined} />
                            Refresh
                        </Button>
                    </CardAction>
                </CardHeader>
            </Card>
            <ImpersonationTokenCard player={player} />
            {!outranks && has(me.permissions, Perm.MANAGE_PLAYERS) && (
                <p className="text-sm text-muted-foreground">You can only edit players whose highest role is below yours.</p>
            )}

            <Tabs value={active} onValueChange={(next) => onView(next as ProfileView)}>
                <TabsList
                    variant="line"
                    className="w-full justify-start overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--border)] [&_[data-slot=tabs-trigger]]:after:bottom-[-4px]!"
                >
                    <TabsTrigger value="overview" className="flex-none">Overview</TabsTrigger>
                    {canOrders && <TabsTrigger value="purchases" className="flex-none">Purchases</TabsTrigger>}
                    <TabsTrigger value="subscriptions" className="flex-none">Subscriptions</TabsTrigger>
                    <TabsTrigger value="cosmetics" className="flex-none">Cosmetics</TabsTrigger>
                    <TabsTrigger value="social" className="flex-none">Social</TabsTrigger>
                    <TabsTrigger value="activity" className="flex-none">Activity</TabsTrigger>
                    <TabsTrigger value="devices" className="flex-none">Devices</TabsTrigger>
                    {canHistory && <TabsTrigger value="history" className="flex-none">History</TabsTrigger>}
                </TabsList>
                <TabsContent value="overview" className="pt-3">
                    <Overview player={player} />
                </TabsContent>
                {canOrders && (
                    <TabsContent value="purchases" className="pt-3">
                        <PlayerOrdersTab uuid={uuid} />
                    </TabsContent>
                )}
                <TabsContent value="subscriptions" className="pt-3">
                    <PlayerSubscriptionsTab uuid={uuid} canGive={canEdit} outranks={outranks} />
                </TabsContent>
                <TabsContent value="cosmetics" className="flex flex-col gap-6 pt-3">
                    <PlayerInventoryTab uuid={uuid} showEquipped={!cosmetics} canEdit={canEdit} />
                    {cosmetics}
                </TabsContent>
                <TabsContent value="social" className="pt-3">
                    <PlayerSocialTab uuid={uuid} linked={player.linked_accounts} canEdit={canEdit} />
                </TabsContent>
                <TabsContent value="activity" className="pt-3">
                    <PlayerActivityTab uuid={uuid} catalog={catalog} />
                </TabsContent>
                <TabsContent value="devices" className="pt-3">
                    <PlayerDevicesTab uuid={uuid} />
                </TabsContent>
                {canHistory && (
                    <TabsContent value="history" className="pt-3">
                        <AuditHistory kind="player" id={player.uuid} name={player.username ?? "this player"} />
                    </TabsContent>
                )}
            </Tabs>
        </div>
    );
}

function Overview({ player }: { player: PlayerSummary }) {
    const { counts, client, geo } = player;
    const spend = player.lifetime_spend;

    return (
        <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatTile icon={<Clock />} label="Playtime" value={formatDuration(player.playtime_seconds)} sub={`${formatNumber(player.session_count)} sessions`} />
                <StatTile icon={<Package />} label="Owned cosmetics" value={formatNumber(counts.owned_cosmetics)} sub="Variants of a group count once" />
                <StatTile icon={<Users />} label="Friends" value={formatNumber(counts.friends)} sub={`Blocked ${counts.blocks} · blocked by ${counts.blocked_by}`} />
                <StatTile icon={<ShoppingBag />} label="Orders" value={formatNumber(counts.orders)} sub={`${player.refund_count} refunds · ${player.chargeback_count} chargebacks`} />
                <StatTile icon={<Trophy />} label="Event claims" value={formatNumber(counts.event_claims)} />
                {spend && (
                    <StatTile
                        icon={<Coins />}
                        label="Lifetime spend"
                        value={spend.length === 0 ? "—" : spend.map((one) => formatMinor(one.amount_minor, one.currency)).join(" + ")}
                        sub="Charged minus refunded, chargebacks excluded"
                    />
                )}
                <StatTile
                    icon={<Gamepad2 />}
                    label="Client"
                    value={client?.client_version ?? "—"}
                    sub={client ? [client.minecraft_version, client.loader].filter(Boolean).join(" · ") || undefined : "Never reported"}
                />
            </div>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Fact label="Account created">{formatTime(player.created_at)}</Fact>
                <Fact label="First login">{formatTime(player.first_login_at)}</Fact>
                <Fact label="Last login">{player.last_login_at ? formatTime(player.last_login_at) : (player.last_login_day ?? "Never")}</Fact>
                <Fact label="Last seen">{formatTime(player.last_seen_at)}</Fact>
                <Fact label="Country">
                    {geo ? (
                        <>
                            {geo.country}
                            <span className="block text-xs text-muted-foreground">
                                Seen {formatTime(geo.first_seen_at)} to {formatTime(geo.last_seen_at)}
                            </span>
                        </>
                    ) : (
                        <Muted>Unknown</Muted>
                    )}
                </Fact>
                <Fact label="System">
                    {client ? (
                        <>
                            {[client.os, client.os_version].filter(Boolean).join(" ") || <Muted>Unknown OS</Muted>}
                            <span className="block text-xs text-muted-foreground">
                                Java {client.java_version ?? "unknown"} · last reported {formatTime(client.last_seen_at)}
                            </span>
                        </>
                    ) : (
                        <Muted>Never reported</Muted>
                    )}
                </Fact>
                <Fact label="Invite code">
                    {player.invite_code ? <span className="font-mono">{player.invite_code}</span> : <Muted>None</Muted>}
                </Fact>
                <Fact label="Linked accounts">
                    {player.linked_accounts.length === 0 ? (
                        <Muted>None</Muted>
                    ) : (
                        player.linked_accounts.map((account) => (
                            <span key={account.provider} className="block capitalize">
                                {account.provider}: {account.username ?? account.provider_user_id}
                            </span>
                        ))
                    )}
                </Fact>
            </dl>
        </div>
    );
}
