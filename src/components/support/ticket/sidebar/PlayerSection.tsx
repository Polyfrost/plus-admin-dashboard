import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Ban, Copy, ExternalLink, Link2, Unplug } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useMe } from "@/lib/session";
import { Perm, hasAny } from "@/lib/permissions";
import { usePlayerOrders, usePlayerResource, type PlayerSummary } from "@/lib/players-api";
import type { Subscription } from "@/lib/store-api";
import { query, supportRequest, useSupportQuery } from "@/lib/support/api";
import { STATUS_LABELS } from "@/lib/support/copy";
import { ticketTitle } from "@/lib/support/discord-text";
import { day } from "@/lib/support/format";
import type { ClientInfo, Page, StaffContact, TicketSummary } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DiscordMark, ErrorNote, PlayerAvatar, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { Block, Fields, Hint, Row, useAction, useCanWrite } from "@/components/support/ticket/sidebar/common";
import { TkBadge } from "@/components/support/ticket/ui";
import { useAllTickets } from "@/components/support/queue/data";
import { usePhoneSheet } from "@/components/support/ticket/sidebar/ui";

export function blockState(contact: { blocked_until: string | null; block_reason: string | null } | null, now = Date.now()) {
    if (!contact) return null;
    if (contact.blocked_until) {
        if (new Date(contact.blocked_until).getTime() <= now) return null;
        return { until: contact.blocked_until, reason: contact.block_reason };
    }
    if (contact.block_reason) return { until: null, reason: contact.block_reason };
    return null;
}

export function PlayerSection() {
    const { ticket } = useTicket();
    const me = useMe().data;
    const phone = usePhoneSheet();
    const contact = ticket.contact;
    if (!contact) return null;
    const user = ticket.user;
    const discordOnly = !user && !contact.linked;
    const canView = hasAny(me?.permissions ?? 0n, Perm.VIEW_PLAYERS | Perm.MANAGE_PLAYERS);
    if (phone) {
        return (
            <Block title={discordOnly ? "Contact" : "Player"}>
                <PhonePlayer discordOnly={discordOnly} canView={canView} />
            </Block>
        );
    }
    return (
        <Block title={discordOnly ? "Contact" : "Player"}>
            {user && canView ? <LinkedPlayer uuid={user.uuid} /> : <BasicPlayer discordOnly={discordOnly} canView={canView} />}
        </Block>
    );
}

function PhonePlayer({ discordOnly, canView }: { discordOnly: boolean; canView: boolean }) {
    const { ticket } = useTicket();
    const user = ticket.user;
    const discord = ticket.contact?.discord_username ?? null;
    const fallback = discordOnly
        ? "Discord only · not linked"
        : [user?.username ? `Minecraft ${user.username}` : null, discord ? `Discord @${discord}` : null].filter(Boolean).join(" · ") || "Linked account";
    return (
        <>
            {user && canView ? (
                <PhoneLinkedIdentity uuid={user.uuid} />
            ) : (
                <Identity discordOnly={discordOnly} subtitle={fallback} size="lg" />
            )}
            <Flags />
            {discordOnly && <Hint>No player summary until a Minecraft account is linked.</Hint>}
        </>
    );
}

function PhoneLinkedIdentity({ uuid }: { uuid: string }) {
    const { ticket } = useTicket();
    const summary = usePlayerResource<PlayerSummary>(uuid, "");
    const subscriptions = usePlayerResource<Subscription[]>(uuid, "subscriptions");
    const active = subscriptions.data?.find((sub) => sub.status === "active");
    const discord =
        summary.data?.linked_accounts.find((account) => account.provider === "discord")?.username ?? ticket.contact?.discord_username ?? null;
    let subtitle: ReactNode;
    if (summary.isPending || subscriptions.isPending) subtitle = <Skeleton className="mt-0.5 h-3 w-32" />;
    else {
        const plan = active ? (active.plan_name ?? "Poly+") : summary.data ? "Free account" : null;
        subtitle = [plan, discord ? `Discord @${discord}` : null].filter(Boolean).join(" · ") || "Linked account";
    }
    return <Identity discordOnly={false} subtitle={subtitle} uuid={uuid} size="lg" link={false} />;
}

function Identity({
    discordOnly,
    subtitle,
    uuid,
    size = "xl",
    link = true,
}: {
    discordOnly: boolean;
    subtitle: ReactNode;
    uuid?: string;
    size?: "lg" | "xl";
    link?: boolean;
}) {
    const { ticket } = useTicket();
    const name = ticket.contact?.display_name ?? ticket.contact_name ?? "Player";
    return (
        <div className="flex min-w-0 items-center gap-2.5">
            <PlayerAvatar name={name} uuid={uuid ?? ticket.contact_uuid} discordOnly={discordOnly} size={size} className={discordOnly || size === "lg" ? undefined : "text-base"} />
            <div className="flex min-w-0 flex-col leading-[18px]">
                <b className="truncate text-sm font-medium">{name}</b>
                <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
            </div>
            {uuid && link && (
                <Button variant="ghost" size="icon-sm" className="ml-auto" asChild>
                    <Link to="/players" search={{ tab: "lookup", uuid }} aria-label="Open player" title="Open player">
                        <ExternalLink />
                    </Link>
                </Button>
            )}
        </div>
    );
}

function Flags() {
    const { ticket } = useTicket();
    const contact = ticket.contact;
    const user = ticket.user;
    const discordOnly = !user && !contact?.linked;
    const block = blockState(contact);
    const unreachable = discordOnly && ticket.unreachable;
    if (!unreachable && !block && !user?.blacklisted) return null;
    return (
        <>
            <div className="flex flex-wrap gap-1.5">
                {unreachable && (
                    <TkBadge tone="red" icon={<Unplug />} title="A DM to this player failed, so replies may not reach them on Discord.">
                        Couldn't reach player
                    </TkBadge>
                )}
                {block && (
                    <TkBadge tone="red" icon={<Ban />}>
                        {block.until ? `Blocked until ${day(block.until)}` : "Blocked, no end date"}
                    </TkBadge>
                )}
                {user?.blacklisted && <TkBadge tone="red">Blacklisted</TkBadge>}
            </div>
            {block?.reason && <Hint>Block reason: {block.reason}</Hint>}
        </>
    );
}

function DiscordIdRow() {
    const { ticket } = useTicket();
    const id = ticket.contact?.discord_user_id;
    if (!id) return null;
    return (
        <Row label="Discord ID">
            <span className="truncate font-mono text-xs">{id}</span>
            <CopyButton value={id} label="Discord ID" />
        </Row>
    );
}

function CopyButton({ value, label }: { value: string; label: string }) {
    return (
        <Button
            size="icon-xs"
            variant="ghost"
            aria-label={`Copy ${label}`}
            onClick={() =>
                void navigator.clipboard
                    .writeText(value)
                    .then(() => toast.success(`${label} copied.`))
                    .catch(() => toast.error("Couldn't copy it."))
            }
        >
            <Copy />
        </Button>
    );
}

const DISCORD_EPOCH = 1420070400000;
const UNSOLVED = new Set(["open", "pending", "on_hold"]);
const OPEN_TICKET_LIMIT = 3;
const CONTACT_STATUSES = "open,pending,on_hold,resolved";

function snowflakeDate(id: string): Date | null {
    try {
        return new Date(Number(BigInt(id) >> 22n) + DISCORD_EPOCH);
    } catch {
        return null;
    }
}

function accountAge(created: Date, now: number): string {
    const days = Math.floor((now - created.getTime()) / 86_400_000);
    if (days >= 365) {
        const years = Math.floor(days / 365);
        return `${years} ${years === 1 ? "year" : "years"} ago`;
    }
    if (days >= 60) return `${Math.floor(days / 30)} months ago`;
    if (days >= 1) return `${days} ${days === 1 ? "day" : "days"} ago`;
    return "today";
}

export function useContactTickets() {
    const { ticket } = useTicket();
    const name = ticket.contact?.display_name ?? ticket.contact_name;
    const all = useAllTickets({ q: name ?? "", status: CONTACT_STATUSES }, !!name, 60_000);
    const items = (all.data ?? []).filter((item) => item.contact_id === ticket.contact_id);
    if (!items.some((item) => item.id === ticket.id)) items.push(ticket);
    return { query: all, items };
}

function AccountRow() {
    const { ticket } = useTicket();
    const contact = ticket.contact as (StaffContact & { guild_joined_at?: string | null }) | null;
    const id = contact?.discord_user_id;
    if (!id) return null;
    const created = snowflakeDate(id);
    const joined = contact?.guild_joined_at;
    const parts = [
        created ? `Created ${accountAge(created, Date.now())}` : null,
        joined ? `in server since ${monthYear(joined)}` : "not in the server",
    ].filter(Boolean);
    return (
        <Row label="Account">
            <span className="min-w-0 break-words">{parts.join(" · ")}</span>
        </Row>
    );
}

function PlayerTicketsLink({ children }: { children: ReactNode }) {
    const { ticket } = useTicket();
    const id = ticket.contact_uuid ?? ticket.contact?.discord_user_id;
    if (!id) return <span className="min-w-0 break-words">{children}</span>;
    return (
        <Link
            to="/support/tickets"
            search={{ tab: "all", q: id }}
            className="min-w-0 break-words text-primary underline underline-offset-[3px] dark:no-underline dark:hover:underline"
            title="Show all tickets from this player"
        >
            {children}
        </Link>
    );
}

function TicketCountRow() {
    const contactTickets = useContactTickets();
    if (contactTickets.query.isPending) {
        return (
            <Row label="Tickets">
                <Skeleton className="h-4 w-32" />
            </Row>
        );
    }
    if (contactTickets.query.error) {
        return (
            <Row label="Tickets">
                <ErrorNote error={contactTickets.query.error} className="text-xs" />
            </Row>
        );
    }
    const open = contactTickets.items.filter((item) => UNSOLVED.has(item.status)).length;
    const left = Math.max(0, OPEN_TICKET_LIMIT - open);
    return (
        <Row label="Tickets">
            <PlayerTicketsLink>
                {open} open · {left > 0 ? `can open ${left} more` : "at the open ticket limit"}
            </PlayerTicketsLink>
        </Row>
    );
}

function BasicPlayer({ discordOnly, canView }: { discordOnly: boolean; canView: boolean }) {
    const { ticket, access } = useTicket();
    const user = ticket.user;
    const subtitle = discordOnly ? "Discord only · no Minecraft account linked" : user?.username ? `Minecraft ${user.username}` : "Linked account";
    return (
        <>
            <Identity discordOnly={discordOnly} subtitle={subtitle} />
            <Flags />
            <Fields>
                <DiscordIdRow />
                {discordOnly ? (
                    <>
                        <AccountRow />
                        <TicketCountRow />
                    </>
                ) : (
                    <RecentTickets />
                )}
                {user && (access.orders ? <Orders uuid={user.uuid} /> : <OrdersLocked />)}
                {ticket.client_info && <GameRow info={ticket.client_info} />}
            </Fields>
            {user && !canView && <Hint>The player summary needs View players.</Hint>}
            {discordOnly && (
                <>
                    <SendLinkButton />
                    <Hint>No player summary, orders or game info until a Minecraft account is linked.</Hint>
                </>
            )}
        </>
    );
}

function monthYear(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

function LinkedPlayer({ uuid }: { uuid: string }) {
    const { ticket, access } = useTicket();
    const summary = usePlayerResource<PlayerSummary>(uuid, "");
    const subscriptions = usePlayerResource<Subscription[]>(uuid, "subscriptions");
    const active = subscriptions.data?.find((sub) => sub.status === "active");
    const accounts = summary.data?.linked_accounts ?? [];
    const hasDiscord = accounts.some((account) => account.provider === "discord");

    let subtitle: ReactNode;
    if (summary.isPending || subscriptions.isPending) subtitle = <Skeleton className="mt-0.5 h-3 w-40" />;
    else if (active) {
        subtitle = (
            <span title={active.current_period_end ? `Paid until ${day(active.current_period_end)}` : undefined}>
                {active.plan_name ?? "Poly+"} subscriber since {monthYear(active.created_at)}
            </span>
        );
    } else if (summary.data) subtitle = `Free account since ${monthYear(summary.data.created_at)}`;
    else subtitle = ticket.user?.username ? `Minecraft ${ticket.user.username}` : "Couldn't load the player summary";

    return (
        <>
            <Identity discordOnly={false} subtitle={subtitle} uuid={uuid} />
            <Flags />
            <Fields>
                {!hasDiscord && <DiscordIdRow />}
                {summary.data && (
                    <Row label="Linked">
                        {accounts.length === 0 ? (
                            <span className="text-muted-foreground">Nothing linked</span>
                        ) : (
                            accounts.map((account) =>
                                account.provider === "discord" ? (
                                    <span key={`discord-${account.provider_user_id}`} className="flex min-w-0 items-center gap-1.5">
                                        <DiscordMark className="size-3.5 shrink-0" />
                                        <button
                                            type="button"
                                            className="truncate hover:underline"
                                            title={`Copy Discord ID ${account.provider_user_id}`}
                                            onClick={() =>
                                                void navigator.clipboard
                                                    .writeText(account.provider_user_id)
                                                    .then(() => toast.success("Discord ID copied."))
                                                    .catch(() => toast.error("Couldn't copy it."))
                                            }
                                        >
                                            @{account.username ?? account.provider_user_id}
                                        </button>
                                        <TkBadge>Discord</TkBadge>
                                    </span>
                                ) : (
                                    <span key={`${account.provider}-${account.provider_user_id}`} className="flex min-w-0 items-center gap-1.5" title={account.provider_user_id}>
                                        <span className="truncate">{account.username ?? account.provider_user_id}</span>
                                        <TkBadge className="capitalize">{account.provider}</TkBadge>
                                    </span>
                                ),
                            )
                        )}
                    </Row>
                )}
                <RecentTickets />
                {access.orders ? <Orders uuid={uuid} /> : <OrdersLocked />}
                {ticket.client_info && <GameRow info={ticket.client_info} />}
            </Fields>
        </>
    );
}

function RecentTickets() {
    const { ticket } = useTicket();
    const name = ticket.contact?.display_name ?? ticket.contact_name;
    const recent = useSupportQuery<Page<TicketSummary>>(
        ["tickets", { q: name, contact: ticket.contact_id }],
        name ? `/admin/support/tickets${query({ q: name })}` : null,
        { staleTime: 60_000 },
    );
    if (!name) return null;
    const items = (recent.data?.items ?? [])
        .filter((item) => item.contact_id === ticket.contact_id && item.id !== ticket.id)
        .slice(0, 3);

    return (
        <Row label="Recent">
            {recent.isPending ? (
                <Skeleton className="h-4 w-32" />
            ) : recent.error ? (
                <ErrorNote error={recent.error} className="text-xs" />
            ) : items.length === 0 ? (
                <span className="text-muted-foreground">None</span>
            ) : (
                <ul className="flex w-full min-w-0 flex-col gap-0.5">
                    {items.map((item) => (
                        <li key={item.id} className="min-w-0">
                            <Link
                                to="/support/tickets/$ticketId"
                                params={{ ticketId: item.id }}
                                className="block truncate hover:underline"
                                title={item.subject}
                            >
                                {ticketTitle(item).fallback ? `#${item.number}` : `#${item.number} ${ticketTitle(item).text}`} · {STATUS_LABELS[item.status]}
                            </Link>
                        </li>
                    ))}
                    <li>
                        <PlayerTicketsLink>All tickets</PlayerTicketsLink>
                    </li>
                </ul>
            )}
        </Row>
    );
}

function OrdersLocked() {
    return (
        <Row label="Orders">
            <span className="text-muted-foreground">Needs View orders</span>
        </Row>
    );
}

function Orders({ uuid }: { uuid: string }) {
    const orders = usePlayerOrders(uuid);
    const first = orders.data?.pages[0];
    const count = first?.orders.items.length ?? 0;
    const more = !!first?.orders.cursor;

    return (
        <Row label="Orders">
            {orders.isPending ? (
                <Skeleton className="h-4 w-20" />
            ) : !first ? (
                <span className="text-muted-foreground">Couldn't load</span>
            ) : count === 0 ? (
                <span className="text-muted-foreground">None</span>
            ) : (
                <span className="min-w-0">
                    {count}
                    {more ? "+" : ""} {count === 1 && !more ? "order" : "orders"} ·{" "}
                    <Link
                        to="/players"
                        search={{ tab: "lookup", uuid, view: "purchases" }}
                        className="text-primary underline underline-offset-[3px] dark:no-underline dark:hover:underline"
                    >
                        Open purchases
                    </Link>
                </span>
            )}
        </Row>
    );
}

function gigabytes(mb: number | undefined): number | null {
    if (mb === undefined || mb === null || !Number.isFinite(mb)) return null;
    return Math.round((mb / 1024) * 10) / 10;
}

function ramText(info: ClientInfo): string | null {
    const allocated = gigabytes(info.allocated_ram_mb);
    const total = gigabytes(info.system_ram_mb);
    if (allocated !== null && total !== null) return `${allocated} of ${total} GB`;
    if (allocated !== null) return `${allocated} GB`;
    if (total !== null) return `${total} GB`;
    return null;
}

function instanceText(info: ClientInfo): string | null {
    const type = info.instance_type?.toLowerCase();
    if (type?.includes("bundle")) return "OneClient bundle";
    if (type?.includes("custom")) return info.launcher ? `${info.launcher} custom instance` : "Custom instance";
    return info.launcher ?? info.instance_type ?? null;
}

export function clientInfoText(info: ClientInfo): string {
    const loaderVersion = typeof info.loader_version === "string" ? info.loader_version : null;
    const parts = [
        info.mc_version,
        info.loader ? [info.loader, loaderVersion].filter(Boolean).join(" ") : null,
        info.polyplus_version ? `PolyPlus ${info.polyplus_version}` : null,
        info.os ? [info.os, info.arch].filter(Boolean).join(" ") : null,
        info.java ? `Java ${info.java}` : null,
        ramText(info),
        instanceText(info),
    ];
    return parts.filter(Boolean).join(" · ");
}

function GameRow({ info }: { info: ClientInfo }) {
    const text = clientInfoText(info);
    return (
        <Row label={info.source === "launcher" ? "Launcher" : "Game"} title={info.source === "launcher" ? "From the launcher" : "From the game"}>
            <span className={cn("min-w-0 break-words", !text && "text-muted-foreground")}>{text || "Nothing reported"}</span>
        </Row>
    );
}

export function ClientInfoBlock({ info }: { info: ClientInfo }) {
    const text = clientInfoText(info);
    return (
        <Fields>
            <GameRow info={info} />
            {!text && <Hint>Nothing reported</Hint>}
        </Fields>
    );
}

export function SendLinkButton() {
    const { ticket } = useTicket();
    const canWrite = useCanWrite();
    const action = useAction();
    const contact = ticket.contact;
    if (!contact || !canWrite || !contact.discord_user_id || ticket.user || contact.linked) return null;

    const send = async () => {
        const result = await action.run("link", (session) =>
            supportRequest(session, "POST", `/admin/support/contacts/${contact.id}/link`, { ticket_id: ticket.id }),
        );
        if (result.ok) toast.success("Link button sent. The player links their account themselves.");
    };

    return (
        <div className="flex flex-col gap-1.5">
            <Button size="sm" variant="outline" className="self-start" onClick={() => void send()} disabled={action.busy !== null}>
                {action.busy ? <Spinner /> : <Link2 />}
                Send link button
            </Button>
            <ErrorNote error={action.error} />
        </div>
    );
}
