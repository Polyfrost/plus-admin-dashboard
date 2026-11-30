import { useEffect, useRef, useState, type ReactNode } from "react";
import {
    useInfiniteQuery,
    useMutation,
    useQuery,
    useQueryClient,
    type QueryKey,
} from "@tanstack/react-query";
import { adminRequest } from "@/lib/store-api";
import type { Session } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/* ---------- Shapes, mirroring the backend's groups and social routes ---------- */

export interface Target {
    uuid: string;
    username: string | null;
}

export interface Group {
    id: number;
    kind: "dm" | "group" | "party";
    name: string | null;
    members: string[];
    last_message: { content: string; sender: string; sent_at: string } | null;
    unread: boolean;
    /** An unclaimed Special Chat group. */
    special: boolean;
    /** A Special Chat group whose last message is from the player, not staff. */
    awaiting_reply: boolean;
}

export interface Message {
    id: number;
    sender: string;
    content: string;
    sent_at: string;
    edited_at: string | null;
    session_invite: { id: number; session_id: string; status: string } | null;
}

interface CursorPage<T> {
    items: T[];
    cursor?: string | null;
}

export interface Packet {
    type: string;
    [key: string]: unknown;
}

/** Who the page acts as: the signed-in account, a player who delegated their chats, or a Special Chat target. */
export type Identity =
    | { kind: "self"; uuid: string }
    | { kind: "delegate"; uuid: string }
    | { kind: "target"; uuid: string };

export const identityKey = (identity: Identity) => `${identity.kind}:${identity.uuid}`;

/** Every chat call needs who it acts as, the session to act with, and the cache root to refresh. */
export interface ChatContext {
    player: Session;
    identity: Identity;
    base: QueryKey;
}

/* ---------- Hooks ---------- */

/** Keeps a websocket open for `player`, reconnecting when it drops. */
export function useSocket(player: Session | undefined, onPacket: (packet: Packet) => void) {
    const [state, setState] = useState<"connecting" | "open" | "closed">("closed");
    const socket = useRef<WebSocket | null>(null);
    const handler = useRef(onPacket);
    handler.current = onPacket;
    const env = player?.env;
    const bearer = player?.bearer;
    const actAs = player?.actAs;
    const enabled = !!player;

    useEffect(() => {
        if (!enabled || !env) return;
        let stopped = false;
        let retry: number | undefined;

        const connect = () => {
            setState("connecting");
            // Headers can't be set here either, so act-as is a query parameter.
            const url = `${env.replace(/^http/, "ws")}/websocket${actAs ? `?act_as=${actAs}` : ""}`;
            // Browsers can't set Authorization here: a token rides as the
            // subprotocol, and your own session as the cookie.
            const ws = bearer ? new WebSocket(url, ["bearer", bearer]) : new WebSocket(url);
            socket.current = ws;
            ws.onopen = () => setState("open");
            ws.onmessage = (event) => {
                try {
                    handler.current(JSON.parse(event.data));
                } catch {
                    /* not a packet */
                }
            };
            ws.onclose = () => {
                setState("closed");
                if (!stopped) retry = window.setTimeout(connect, 3000);
            };
        };
        connect();

        return () => {
            stopped = true;
            window.clearTimeout(retry);
            socket.current?.close();
        };
    }, [enabled, env, bearer, actAs]);

    return { state, send: (data: string) => socket.current?.send(data) };
}

/** UUID → username for everyone in `ids`, resolved once. */
export function useNames(player: Session, base: QueryKey, ids: string[]) {
    const unique = [...new Set(ids)].sort();
    const names = useQuery({
        queryKey: [...base, "names", unique.join()],
        queryFn: async () => {
            const { players } = (await adminRequest(player, "POST", "/players/resolve", {
                ids: unique,
            })) as { players: { id: string; username: string }[] };
            return new Map(players.map((p) => [p.id, p.username]));
        },
        enabled: unique.length > 0,
        staleTime: Infinity,
    });
    return (uuid: string) => names.data?.get(uuid) ?? uuid.slice(0, 8);
}

/** A UUID as is, or a username looked up first. */
export async function toUuid(player: Session, input: string): Promise<string> {
    const value = input.trim();
    if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(value)) return value;
    const found = (await adminRequest(
        { env: player.env },
        "GET",
        `/players/by-username/${encodeURIComponent(value)}`,
    )) as { id: string };
    return found.id;
}

/** A write that refreshes everything this identity has loaded. */
export function useChatMutation<T>(base: QueryKey, run: (input: T) => Promise<unknown>) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: run,
        onSettled: () => queryClient.invalidateQueries({ queryKey: base }),
    });
}

/** A cursor-paged list with "Load more". */
export function useCursorList<T>(player: Session, key: QueryKey, path: string) {
    return useInfiniteQuery({
        queryKey: [...key, path],
        queryFn: ({ pageParam }) =>
            adminRequest(
                player,
                "GET",
                `${path}${path.includes("?") ? "&" : "?"}limit=50${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
            ) as Promise<CursorPage<T>>,
        initialPageParam: "",
        getNextPageParam: (last) => last.cursor ?? undefined,
        enabled: true,
    });
}

/* ---------- Small pieces ---------- */

export function MoreButton({
    list,
    className,
}: {
    list: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown };
    className?: string;
}) {
    if (!list.hasNextPage) return null;
    return (
        <Button
            variant="outline"
            size="sm"
            onClick={() => list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
            className={cn("self-center", className)}
        >
            {list.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
    );
}

/** An icon-only button: the label is both its accessible name and its tooltip. */
export function IconAction({
    label,
    onClick,
    children,
    danger,
    disabled,
    className,
}: {
    label: string;
    onClick: () => void;
    children: ReactNode;
    danger?: boolean;
    disabled?: boolean;
    className?: string;
}) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={label}
                    onClick={onClick}
                    disabled={disabled}
                    className={cn("text-muted-foreground", danger && "hover:text-destructive", className)}
                >
                    {children}
                </Button>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
        </Tooltip>
    );
}

export { ConfirmDialog as Confirm } from "@/components/confirm-dialog";

export const formatTime = (iso: string) => {
    const date = new Date(iso);
    return date.toDateString() === new Date().toDateString()
        ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : date.toLocaleDateString([], { month: "short", day: "numeric" });
};
