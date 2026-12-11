import { useSyncExternalStore } from "react";
import type { TicketSummary } from "@/lib/support/types";
import { span } from "./data";

export interface HandoverAsk {
    requestId: number;
    ticketId: string;
    number: number;
    requesterId: number;
    requesterName: string | null;
    player: string | null;
    subject: string | null;
    at: number;
}

const store = { asks: new Map<string, HandoverAsk>() };
const listeners = new Set<() => void>();

function emit() {
    for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function putHandoverAsk(ask: HandoverAsk) {
    store.asks = new Map(store.asks).set(ask.ticketId, ask);
    emit();
}

export function patchHandoverAsk(ticketId: string, requestId: number, patch: Partial<HandoverAsk>) {
    const current = store.asks.get(ticketId);
    if (!current || current.requestId !== requestId) return;
    store.asks = new Map(store.asks).set(ticketId, { ...current, ...patch });
    emit();
}

export function dropHandoverAsk(ticketId: string) {
    if (!store.asks.has(ticketId)) return;
    const next = new Map(store.asks);
    next.delete(ticketId);
    store.asks = next;
    emit();
}

export function handoverAskOf(ticketId: string): HandoverAsk | undefined {
    return store.asks.get(ticketId);
}

export function useHandoverAsks(): ReadonlyMap<string, HandoverAsk> {
    return useSyncExternalStore(subscribe, () => store.asks);
}

export function useHandoverAskEntry(ticketId: string): HandoverAsk | undefined {
    return useSyncExternalStore(subscribe, () => store.asks.get(ticketId));
}

export function useHandoverAsk(ticketId: string): { requesterName: string; at: number } | null {
    const ask = useHandoverAskEntry(ticketId);
    if (!ask) return null;
    return { requesterName: ask.requesterName ?? "Someone", at: ask.at };
}

export function useRowHandoverAsk(ticket: TicketSummary): { requesterName: string; at: number } | null {
    const live = useHandoverAsk(ticket.id);
    if (live) return live;
    const open = ticket.handover_requests?.at(-1);
    if (!open) return null;
    return { requesterName: open.requester_name ?? "Someone", at: Date.parse(open.created_at) };
}

export function handoverAskLine(ask: { requesterName: string; at: number }, now: number): string {
    return `${ask.requesterName} asked to take over · ${span(Math.max(0, now - ask.at))}`;
}
