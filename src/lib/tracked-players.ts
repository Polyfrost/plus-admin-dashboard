import { useMemo, useSyncExternalStore } from "react";
import { useQueries } from "@tanstack/react-query";
import { toast } from "sonner";
import { utcToday } from "@/lib/analytics";
import { Perm, has } from "@/lib/permissions";
import {
    adminPlayerPath,
    isUuid,
    normalizeUuid,
    orderState,
    playerLabel,
    resolvePlayer,
    type PlayerActivity,
    type PlayerOrder,
    type PlayerOrders,
    type PlayerSummary,
} from "@/lib/players-api";
import { apiFetch, useRequiredMe, useSession, type Session } from "@/lib/session";
import { adminRequest, providerLabel } from "@/lib/store-api";

export interface TrackedPlayer {
    /** A lowercase username or a UUID, as it was added. */
    id: string;
    name: string;
    /** Pinned once known, so a later rename doesn't lose them. */
    uuid?: string;
    /** Activity after this, in unix milliseconds, is new. */
    seenAt: number;
}

export interface TrackedEvent {
    at: number;
    text: string;
    cosmeticId?: number;
}

export interface TrackedCheck {
    /** Null when Poly+ has no record of the account. */
    summary: PlayerSummary | null;
    /** Newest first. */
    events: TrackedEvent[];
}

const STALE_MS = 15 * 60_000;
const PACE_MS = 500;

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    window.addEventListener("storage", listener);
    return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
    };
}

function read(key: string): string {
    try {
        return localStorage.getItem(key) ?? "";
    } catch {
        return "";
    }
}

export function parseTracked(raw: string): TrackedPlayer[] {
    try {
        const value: unknown = JSON.parse(raw);
        if (!Array.isArray(value)) return [];
        return value.filter(
            (entry): entry is TrackedPlayer =>
                typeof entry?.id === "string" && typeof entry.name === "string" && typeof entry.seenAt === "number",
        );
    } catch {
        return [];
    }
}

function update(key: string, change: (players: TrackedPlayer[]) => TrackedPlayer[]) {
    try {
        localStorage.setItem(key, JSON.stringify(change(parseTracked(read(key)))));
    } catch {
        toast.error("This browser wouldn't save your tracked players.");
    }
    for (const listener of listeners) listener();
}

/** Adds every name or UUID in `input`; anything that is neither comes back as `invalid`. */
export function addTracked(players: TrackedPlayer[], input: string, now: number) {
    const next = [...players];
    const invalid: string[] = [];
    for (const name of input.split(/[\s,]+/).filter(Boolean)) {
        const uuid = isUuid(name) ? normalizeUuid(name) : undefined;
        if (!uuid && !/^\w{1,16}$/.test(name)) {
            invalid.push(name);
            continue;
        }
        const id = uuid ?? name.toLowerCase();
        if (!next.some((player) => player.id === id || (uuid && player.uuid === uuid))) {
            next.push({ id, name: uuid ?? name, uuid, seenAt: now });
        }
    }
    return { players: next, invalid };
}

export function trackedEvents(
    uuid: string,
    summary: PlayerSummary,
    activity: PlayerActivity,
    orders: PlayerOrder[],
): TrackedEvent[] {
    const events: TrackedEvent[] = [];
    const first = summary.first_login_at ? Date.parse(summary.first_login_at) : null;
    const last = summary.last_login_at ? Date.parse(summary.last_login_at) : null;
    if (first !== null) events.push({ at: first, text: "Logged in for the first time" });
    // The first login is recorded as the latest one too, moments later.
    if (last !== null && (first === null || last - first > 60_000)) events.push({ at: last, text: "Logged in" });

    const paid = orders.filter((order) => !["Pending", "Failed"].includes(orderState(order).label));
    for (const order of paid) {
        const items = order.lines.map((line) => line.product_name ?? line.product_id).join(", ") || `order #${order.id}`;
        const gift = order.buyer && order.buyer.uuid !== order.recipient?.uuid;
        events.push({
            at: Math.max(Date.parse(order.created_at), order.completed_at ? Date.parse(order.completed_at) : 0),
            text: !gift
                ? `Bought ${items}`
                : order.buyer?.uuid === uuid
                  ? `Bought ${items} for ${playerLabel(order.recipient)}`
                  : `Was gifted ${items} by ${playerLabel(order.buyer)}`,
        });
    }

    const orderIds = new Set(paid.map((order) => order.id));
    for (const event of activity.ownership_events) {
        const granted = event.kind === "granted";
        // Already listed as the order or the event claim it came from.
        if (granted && (event.provider === "event" || (event.transaction_id !== null && orderIds.has(event.transaction_id)))) continue;
        events.push({
            at: Date.parse(event.occurred_at),
            text: granted ? `Got a cosmetic (${providerLabel(event.provider)}):` : event.kind === "expired" ? "Cosmetic expired:" : "Lost a cosmetic:",
            cosmeticId: event.cosmetic_id,
        });
    }
    for (const claim of activity.event_claims) {
        events.push({ at: Date.parse(claim.claimed_at), text: `Claimed ${claim.slot} from ${claim.event_name ?? "a deleted event"}` });
    }
    return events.sort((a, b) => b.at - a.at);
}

async function checkPlayer(session: Session, player: TrackedPlayer, withOrders: boolean): Promise<TrackedCheck> {
    try {
        const uuid = player.uuid ?? (await resolvePlayer((path, init) => apiFetch(session, path, init), player.id));
        const today = utcToday();
        const [summary, activity, orders] = await Promise.all([
            adminRequest(session, "GET", adminPlayerPath(uuid)) as Promise<PlayerSummary>,
            adminRequest(session, "GET", `${adminPlayerPath(uuid, "activity")}?start=${today}&end=${today}`) as Promise<PlayerActivity>,
            withOrders ? (adminRequest(session, "GET", adminPlayerPath(uuid, "orders")) as Promise<PlayerOrders>) : null,
        ]);
        return { summary, events: trackedEvents(uuid, summary, activity, orders?.orders.items ?? []) };
    } catch (error) {
        if ((error as { status?: number }).status === 404) return { summary: null, events: [] };
        throw error;
    }
}

let queue: Promise<unknown> = Promise.resolve();

/** One at a time and paced: the backend locks an address out past 600 requests a minute. */
function enqueue<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
    const run = queue.then(() => {
        signal.throwIfAborted();
        return task();
    });
    queue = run.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, PACE_MS)));
    return run;
}

/** The accounts tracked in this browser by the signed-in player, checked on sign-in and as they go stale. */
export function useTrackedPlayers() {
    const session = useSession();
    const me = useRequiredMe();
    const key = `plus-admin-tracked:${session.env}:${me.id}`;
    const raw = useSyncExternalStore(subscribe, () => read(key));
    const players = useMemo(() => parseTracked(raw), [raw]);
    const allowed = has(me.permissions, Perm.MANAGE_PLAYERS | Perm.VIEW_PLAYERS);
    const withOrders = has(me.permissions, Perm.VIEW_ORDERS);

    const checks = useQueries({
        queries: players.map((player) => ({
            queryKey: ["tracked-players", key, player.id, withOrders],
            queryFn: ({ signal }: { signal: AbortSignal }) =>
                enqueue(signal, async () => {
                    const check = await checkPlayer(session, player, withOrders);
                    const { summary } = check;
                    if (summary) {
                        update(key, (all) =>
                            all.map((entry) =>
                                entry.id === player.id ? { ...entry, uuid: summary.uuid, name: summary.username ?? entry.name } : entry,
                            ),
                        );
                    }
                    return check;
                }),
            enabled: allowed,
            staleTime: STALE_MS,
        })),
    });

    const rows = players.map((player, index) => ({
        player,
        check: checks[index],
        fresh: checks[index].data?.events.filter((event) => event.at > player.seenAt) ?? [],
    }));

    return {
        allowed,
        rows,
        checking: checks.some((check) => check.isFetching),
        recheck: () => {
            for (const check of checks) void check.refetch({ cancelRefetch: false });
        },
        add: (input: string) => {
            const { invalid } = addTracked(players, input, Date.now());
            update(key, (all) => addTracked(all, input, Date.now()).players);
            return invalid;
        },
        remove: (id: string) => update(key, (all) => all.filter((entry) => entry.id !== id)),
        /** Up to the newest activity on screen, so anything that lands meanwhile still counts as new. */
        markSeen: () =>
            update(key, (all) =>
                all.map((entry) => {
                    const newest = rows.find((row) => row.player.id === entry.id)?.fresh[0];
                    return newest ? { ...entry, seenAt: Math.max(entry.seenAt, newest.at) } : entry;
                }),
            ),
    };
}
