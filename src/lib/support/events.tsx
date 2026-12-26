import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import { supportKey } from "@/lib/support/api";

export type StreamEventName =
    | "ticket_created"
    | "ticket_updated"
    | "ticket_removed"
    | "message"
    | "feed_upsert"
    | "feed_remove"
    | "link_approval"
    | "test_build_updated"
    | "handover_request"
    | "handover_kept"
    | "agent_progress"
    | "resync";

export const STREAM_EVENTS: StreamEventName[] = [
    "ticket_created",
    "ticket_updated",
    "ticket_removed",
    "message",
    "feed_upsert",
    "feed_remove",
    "link_approval",
    "test_build_updated",
    "handover_request",
    "handover_kept",
    "agent_progress",
    "resync",
];

type Handler = (name: StreamEventName, data: Record<string, unknown>) => void;

export type StreamState = "connecting" | "open" | "retrying";

interface StreamContext {
    state: StreamState;
    retryAt: number | null;
    retryNow: () => void;
    subscribe: (handler: Handler) => () => void;
}

const Context = createContext<StreamContext | null>(null);

const MIN_DELAY = 2_000;
const MAX_DELAY = 30_000;

function ticketIdOf(data: Record<string, unknown>): string | null {
    if (typeof data.ticket_id === "string") return data.ticket_id;
    const ticket = data.ticket as { id?: unknown } | undefined;
    if (ticket && typeof ticket.id === "string") return ticket.id;
    return null;
}

export function SupportEventsProvider({ children }: { children: ReactNode }) {
    const session = useSession();
    const client = useQueryClient();
    const handlers = useRef(new Set<Handler>());
    const [state, setState] = useState<StreamState>("connecting");
    const [retryAt, setRetryAt] = useState<number | null>(null);
    const [attempt, setAttempt] = useState(0);
    const delay = useRef(MIN_DELAY);
    const pending = useRef(new Set<string>());
    const flush = useRef<number | null>(null);

    const invalidate = useCallback(
        (parts: string) => {
            pending.current.add(parts);
            if (flush.current !== null) return;
            flush.current = window.setTimeout(() => {
                flush.current = null;
                const all = [...pending.current];
                pending.current.clear();
                for (const entry of all) {
                    void client.invalidateQueries({ queryKey: supportKey(session.env, ...JSON.parse(entry)) });
                }
            }, 400);
        },
        [client, session.env],
    );

    const opened = useRef(false);

    useEffect(() => {
        let closed = false;
        let timer: number | null = null;
        setState("connecting");
        setRetryAt(null);
        const source = new EventSource(`${session.env}/v1/admin/support/events`, { withCredentials: true });

        const dispatch = (name: StreamEventName, raw: string) => {
            let data: Record<string, unknown> = {};
            try {
                data = raw ? JSON.parse(raw) : {};
            } catch {
                data = {};
            }
            const ticketId = ticketIdOf(data);
            if (name === "resync") {
                invalidate(JSON.stringify([]));
            } else if (name === "feed_upsert" || name === "feed_remove") {
                invalidate(JSON.stringify(["feed"]));
            } else if (name === "link_approval") {
                invalidate(JSON.stringify(["link-approvals"]));
                invalidate(JSON.stringify(["feed"]));
                if (ticketId) invalidate(JSON.stringify(["ticket", ticketId]));
            } else if (name !== "test_build_updated" && name !== "agent_progress") {
                invalidate(JSON.stringify(["tickets"]));
                if (ticketId) invalidate(JSON.stringify(["ticket", ticketId]));
            }
            for (const handler of handlers.current) handler(name, data);
        };

        for (const name of STREAM_EVENTS) {
            source.addEventListener(name, (event) => dispatch(name, (event as MessageEvent<string>).data));
        }
        source.onopen = () => {
            if (opened.current) {
                invalidate(JSON.stringify(["tickets"]));
                invalidate(JSON.stringify(["ticket"]));
                invalidate(JSON.stringify(["feed"]));
                invalidate(JSON.stringify(["link-approvals"]));
                invalidate(JSON.stringify(["test-builds"]));
            }
            opened.current = true;
            delay.current = MIN_DELAY;
            setState("open");
            setRetryAt(null);
        };
        source.onerror = () => {
            source.close();
            if (closed) return;
            const wait = delay.current;
            delay.current = Math.min(delay.current * 2, MAX_DELAY);
            setState("retrying");
            setRetryAt(Date.now() + wait);
            timer = window.setTimeout(() => setAttempt((value) => value + 1), wait);
        };
        return () => {
            closed = true;
            if (timer !== null) window.clearTimeout(timer);
            source.close();
        };
    }, [session.env, attempt, invalidate]);

    const retryNow = useCallback(() => {
        delay.current = MIN_DELAY;
        setAttempt((value) => value + 1);
    }, []);

    const subscribe = useCallback((handler: Handler) => {
        handlers.current.add(handler);
        return () => {
            handlers.current.delete(handler);
        };
    }, []);

    const value = useMemo(() => ({ state, retryAt, retryNow, subscribe }), [state, retryAt, retryNow, subscribe]);
    return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSupportStream(): StreamContext {
    const context = useContext(Context);
    if (!context) throw new Error("useSupportStream needs SupportEventsProvider");
    return context;
}

export function useStreamEvent(handler: Handler) {
    const { subscribe } = useSupportStream();
    const latest = useRef(handler);
    latest.current = handler;
    useEffect(() => subscribe((name, data) => latest.current(name, data)), [subscribe]);
}
