import { createFileRoute } from "@tanstack/react-router";
import { TicketView } from "@/components/support/ticket/TicketView";

export const Route = createFileRoute("/support/tickets/$ticketId")({
    component: TicketRoute,
});

function TicketRoute() {
    const { ticketId } = Route.useParams();
    return <TicketView key={ticketId} ticketId={ticketId} />;
}
