import { Heart, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { errorText, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import type { Reaction, StaffMessage, TicketDetail } from "@/lib/support/types";
import { useTicket } from "@/components/support/ticket/context";
import { Button } from "@/components/ui/button";

const REACTIONS: { value: Reaction; emoji: string; label: string; icon: typeof Heart }[] = [
    { value: "thumbs_up", emoji: "👍", label: "thumbs up", icon: ThumbsUp },
    { value: "heart", emoji: "❤️", label: "heart", icon: Heart },
];

/** Only a message the player sent on Discord has somewhere to show a reaction. */
export function canReactTo(message: StaffMessage, ticket: TicketDetail): boolean {
    return (
        (ticket.can_manage || ticket.can_note) &&
        message.author_kind === "contact" &&
        message.channel === "discord" &&
        message.on_discord &&
        !message.deleted_at &&
        !message.awaiting_choice &&
        message.reaction !== undefined &&
        ticket.contact_discord !== false
    );
}

type MessageReact = ReturnType<typeof useReact>;

export function useReact(message: StaffMessage) {
    const { ticket, removed } = useTicket();
    const react = useSupportMutation<Reaction | null>(
        (session, reaction) => supportRequest(session, "PUT", ticketPath(ticket.id, `/messages/${message.id}/reaction`), { reaction }),
        [["ticket", ticket.id]],
    );
    return {
        allowed: !removed && canReactTo(message, ticket),
        pending: react.isPending,
        toggle: (value: Reaction) =>
            react.mutate(message.reaction === value ? null : value, { onError: (error) => toast.error(errorText(error)) }),
    };
}

export function ReactionButtons({ message, react }: { message: StaffMessage; react: MessageReact }) {
    const { allowed, pending, toggle } = react;
    if (!allowed) return null;
    return REACTIONS.map(({ value, label, icon: Icon }) => {
        const on = message.reaction === value;
        const action = on ? `Take the ${label} off` : `React with a ${label}. The player sees it on Discord`;
        return (
            <Button
                key={value}
                variant="ghost"
                size="icon-xs"
                className={cn(
                    "-my-1 opacity-0 transition-opacity group-hover/msg:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
                    on && "text-primary",
                )}
                aria-label={action}
                aria-pressed={on}
                title={action}
                disabled={pending}
                onClick={() => toggle(value)}
            >
                <Icon />
            </Button>
        );
    });
}

export function ReactionChip({ message, react, by }: { message: StaffMessage; react: MessageReact; by?: string | null }) {
    const shown = REACTIONS.find((item) => item.value === message.reaction);
    if (!shown) return null;
    const text = by ? `${by} reacted with a ${shown.label}` : `The team reacted with a ${shown.label}`;
    return (
        <button
            type="button"
            className="rounded-full border bg-card px-2 py-0.5 text-xs leading-4 outline-none enabled:hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={`${text}. Take it off`}
            title={text}
            disabled={react.pending || !react.allowed}
            onClick={() => react.toggle(shown.value)}
        >
            {shown.emoji}
        </button>
    );
}
