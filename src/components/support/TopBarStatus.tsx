import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { query, useSupportQuery } from "@/lib/support/api";
import { supportAccess, useMyStatus } from "@/lib/support/access";
import { useSupportStream } from "@/lib/support/events";
import type { FeedItem, Incident, NeedsYouItem, Page, StaffStatus, TicketSummary } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/support/shared";
import { isAway, shortDay } from "@/components/support/me/AwayCard";
import { openMyStatus, useMyStatusOpen } from "@/components/support/me/MyStatusSheet";

export function StreamIndicator() {
    const { state, retryNow } = useSupportStream();
    if (state === "open") {
        return (
            <Tag tone="green" dot>
                Live
            </Tag>
        );
    }
    if (state === "connecting") {
        return (
            <span role="status">
                <Tag tone="amber" dot>
                    Connecting…
                </Tag>
            </span>
        );
    }
    return (
        <button
            type="button"
            role="status"
            title="Live updates stopped. Click to reconnect now."
            onClick={retryNow}
            className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
            <Tag tone="red" dot>
                Disconnected
            </Tag>
        </button>
    );
}

export function StatusMenu() {
    const status = useMyStatus();
    const [open] = useMyStatusOpen();
    const away = isAway(status.data);
    return (
        <Button
            variant="outline"
            size="sm"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={openMyStatus}
            className={cn("gap-1 px-2.5 text-[13px] max-md:size-7 max-md:px-0", open && "bg-muted dark:bg-muted")}
        >
            <span className={cn("size-2 rounded-full", away ? "bg-amber-400" : "bg-emerald-400")} aria-hidden />
            <span className="sr-only md:not-sr-only">
                {away ? `Away until ${shortDay(status.data?.away_until)}` : "Available"}
            </span>
            <ChevronDown className="size-3.5 max-md:hidden" />
        </Button>
    );
}

export interface NavBadge {
    text: string;
    hot: boolean;
}

function listOf<T>(data: T[] | Page<T> | undefined): { items: T[]; more: boolean } | null {
    if (!data) return null;
    if (Array.isArray(data)) return { items: data, more: false };
    return { items: data.items ?? [], more: !!data.next };
}

const NAV_OPTIONS = { staleTime: 30_000, refetchInterval: 60_000, retry: false } as const;

type BadgeNavigator = Navigator & { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

let panelTitle: string | null = null;

function useFeedCount(count: number | null) {
    const support = useRouterState({ select: (state) => state.location.pathname.startsWith("/support") });
    useEffect(() => {
        panelTitle ??= document.title;
        const base = support ? "Support" : panelTitle;
        document.title = count !== null && count > 0 ? `(${count}) ${base}` : base;
    }, [count, support]);
    useEffect(() => {
        if (count === null) return;
        const nav = navigator as BadgeNavigator;
        const update = count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.();
        update?.catch(() => undefined);
    }, [count]);
}

export function useAwayDot(permissions: bigint) {
    const access = supportAccess(permissions);
    const enabled = access.manage || access.dev;
    const status = useSupportQuery<StaffStatus>(["me", "status"], enabled ? "/admin/support/me/status" : null, {
        staleTime: 60_000,
        retry: false,
    });
    return enabled && isAway(status.data);
}

export function useSupportNavBadges(permissions: bigint): Record<string, NavBadge | undefined> {
    const access = supportAccess(permissions);
    const staff = access.view;
    const upForGrabs = useSupportQuery<Page<TicketSummary> | TicketSummary[]>(
        ["tickets", { ownership: "up_for_grabs", for: "nav" }],
        staff ? `/admin/support/tickets${query({ ownership: "up_for_grabs" })}` : null,
        NAV_OPTIONS,
    );
    const escalated = useSupportQuery<Page<TicketSummary> | TicketSummary[]>(
        ["tickets", { ownership: "escalated", for: "nav" }],
        access.devOnly ? `/admin/support/tickets${query({ ownership: "escalated" })}` : null,
        NAV_OPTIONS,
    );
    const incidents = useSupportQuery<Incident[] | Page<Incident>>(
        ["incidents", "active"],
        staff ? "/admin/support/incidents?status=active" : null,
        NAV_OPTIONS,
    );
    const feed = useSupportQuery<FeedItem[] | Page<FeedItem>>(["feed"], staff ? "/admin/support/feed" : null, NAV_OPTIONS);
    const needsYou = useSupportQuery<NeedsYouItem[] | Page<NeedsYouItem>>(
        ["needs-you"],
        staff || access.dev ? "/admin/support/needs-you" : null,
        NAV_OPTIONS,
    );

    const badges: Record<string, NavBadge | undefined> = {};
    const count = (n: number, more: boolean, hot: boolean): NavBadge | undefined =>
        n > 0 ? { text: more ? `${n}+` : String(n), hot } : undefined;

    const active = listOf(incidents.data);
    const activeIds = active ? new Set(active.items.filter((item) => item.status === "active").map((item) => item.id)) : null;
    const grabs = listOf(upForGrabs.data);
    if (grabs) {
        const shown = grabs.items.filter((ticket) => !ticket.incident_id || !activeIds?.has(ticket.incident_id));
        badges["/support/tickets"] = count(shown.length, grabs.more, access.manage);
    } else {
        const mine = listOf(escalated.data);
        if (mine) badges["/support/tickets"] = count(mine.items.length, mine.more, false);
    }
    const items = listOf(feed.data);
    useFeedCount(items ? items.items.length : null);
    if (items) badges["/support/feed"] = count(items.items.length, items.more, true);
    if (activeIds) badges["/support/incidents"] = count(activeIds.size, false, false);
    const asks = listOf(needsYou.data);
    if (asks) badges["/support/issues"] = count(asks.items.length, asks.more, false);
    return badges;
}
