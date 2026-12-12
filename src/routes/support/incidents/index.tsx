import { createFileRoute } from "@tanstack/react-router";
import { INCIDENT_TABS, IncidentsPage, type IncidentTab } from "@/components/support/incidents/IncidentsPage";

interface IncidentsSearch {
    tab?: IncidentTab;
}

export const Route = createFileRoute("/support/incidents/")({
    component: IncidentsRoute,
    validateSearch: (search: Record<string, unknown>): IncidentsSearch => ({
        tab: INCIDENT_TABS.find((tab) => tab === search.tab),
    }),
});

function IncidentsRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
        <IncidentsPage
            tab={search.tab ?? "active"}
            onTab={(tab) => void navigate({ search: { tab: tab === "active" ? undefined : tab }, replace: true })}
        />
    );
}
