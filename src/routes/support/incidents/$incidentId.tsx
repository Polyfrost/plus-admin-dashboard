import { createFileRoute } from "@tanstack/react-router";
import { IncidentPage } from "@/components/support/incidents/IncidentPage";

export const Route = createFileRoute("/support/incidents/$incidentId")({
    component: IncidentRoute,
});

function IncidentRoute() {
    const { incidentId } = Route.useParams();
    return <IncidentPage key={incidentId} incidentId={incidentId} />;
}
