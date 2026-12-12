type Sender = () => Promise<void>;

const senders = new Map<string, Sender>();

export function setResolveSender(ticketId: string, sender: Sender | null) {
    if (sender) senders.set(ticketId, sender);
    else senders.delete(ticketId);
}

export function resolveSender(ticketId: string): Sender | undefined {
    return senders.get(ticketId);
}
