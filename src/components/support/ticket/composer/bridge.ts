import { useSyncExternalStore } from "react";

type Sender = () => Promise<void>;

const senders = new Map<string, Sender>();

export function setResolveSender(ticketId: string, sender: Sender | null) {
    if (sender) senders.set(ticketId, sender);
    else senders.delete(ticketId);
}

export function resolveSender(ticketId: string): Sender | undefined {
    return senders.get(ticketId);
}

const replyTargets = new Map<string, number>();
const listeners = new Set<() => void>();

export function setReplyTarget(ticketId: string, messageId: number | null) {
    if (messageId === null) replyTargets.delete(ticketId);
    else replyTargets.set(ticketId, messageId);
    for (const listener of listeners) listener();
}

export function replyTarget(ticketId: string): number | null {
    return replyTargets.get(ticketId) ?? null;
}

export function useReplyTarget(ticketId: string): number | null {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => replyTarget(ticketId),
        () => null,
    );
}
