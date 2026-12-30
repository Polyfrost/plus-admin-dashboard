import { Link } from "@tanstack/react-router";
import { query, useSupportQuery, ticketPath } from "@/lib/support/api";
import type { TicketDetail } from "@/lib/support/types";

export function TicketLink({ id, number }: { id: string | null; number?: number | null }) {
    if (!id) return <span>#{number ?? "?"}</span>;
    return (
        <Link
            to="/support/tickets/$ticketId"
            params={{ ticketId: id }}
            className="underline-offset-4 hover:text-foreground hover:underline"
        >
            {number !== null && number !== undefined ? `#${number}` : <LookupNumber id={id} />}
        </Link>
    );
}

function LookupNumber({ id }: { id: string }) {
    const ticket = useSupportQuery<TicketDetail>(["ticket", id, "preview"], ticketPath(id, query({ mark_read: false })), {
        staleTime: 10 * 60_000,
        retry: false,
    });
    return <>#{ticket.data?.number ?? "…"}</>;
}
