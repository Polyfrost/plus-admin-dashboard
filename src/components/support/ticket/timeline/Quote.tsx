import { Reply } from "lucide-react";
import type { StaffMessage, TicketDetail } from "@/lib/support/types";
import { contactName, personaName } from "@/components/support/ticket/timeline/lib";

const SNIPPET_CHARS = 140;

export const messageAnchor = (id: number) => `ticket-message-${id}`;

export function quoteAuthor(message: StaffMessage, ticket: TicketDetail): string {
    if (message.author_kind === "contact") return contactName(ticket);
    if (message.author_name) return message.author_name;
    if (message.author_kind === "agent") return personaName(ticket);
    return message.author_kind === "staff" ? "Staff" : "Automatic message";
}

export function quoteSnippet(message: StaffMessage): string {
    const text = message.content.replace(/\s+/g, " ").trim();
    if (!text) return message.attachment_ids.length > 0 ? "Attachment" : "Empty message";
    const chars = [...text];
    return chars.length > SNIPPET_CHARS ? `${chars.slice(0, SNIPPET_CHARS).join("")}…` : text;
}

/** Public messages only, so a note can never end up quoted to the player. */
export function canReplyTo(message: StaffMessage, ticket: TicketDetail): boolean {
    return (
        (ticket.can_manage || ticket.can_note) &&
        ticket.status !== "closed" &&
        !message.internal &&
        !message.to_agent &&
        !message.deleted_at &&
        message.author_kind !== "system" &&
        message.delivery === "sent"
    );
}

function jumpTo(id: number) {
    const node = document.getElementById(messageAnchor(id));
    node?.scrollIntoView({ block: "center" });
    node?.animate([{ backgroundColor: "color-mix(in oklab, var(--primary) 22%, transparent)" }, { backgroundColor: "transparent" }], 1500);
}

export function Quote({ message, ticket }: { message: StaffMessage; ticket: TicketDetail }) {
    if (message.reply_to_id == null) return null;
    const target = ticket.messages.find((item) => item.id === message.reply_to_id);
    if (!target) return <span className="text-xs text-muted-foreground italic">Replied to a message that isn't shown here</span>;
    const author = quoteAuthor(target, ticket);
    return (
        <button
            type="button"
            onClick={() => jumpTo(target.id)}
            aria-label={`Reply to ${author}. Go to that message`}
            className="flex max-w-full min-w-0 items-center gap-1.5 rounded-sm border-l-2 pl-2 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
            <Reply className="size-3 shrink-0" aria-hidden />
            <b className="shrink-0 font-medium">{author}</b>
            <span className="min-w-0 truncate">{quoteSnippet(target)}</span>
        </button>
    );
}
