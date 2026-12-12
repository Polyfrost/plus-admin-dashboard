import { Link } from "@tanstack/react-router";
import { useSupportQuery, ticketPath } from "@/lib/support/api";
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
    const query = useSupportQuery<TicketDetail>(["ticket", id], ticketPath(id), { staleTime: 10 * 60_000, retry: false });
    return <>#{query.data?.number ?? "…"}</>;
}
