import { createFileRoute } from "@tanstack/react-router";
import { TicketView } from "@/components/support/ticket/TicketView";

export const Route = createFileRoute("/support/tickets/$ticketId")({
    component: TicketRoute,
    validateSearch: (search: Record<string, unknown>): { file?: string } => ({
        file: typeof search.file === "string" && search.file ? search.file : undefined,
    }),
});

function TicketRoute() {
    const { ticketId } = Route.useParams();
    return <TicketView key={ticketId} ticketId={ticketId} />;
}
