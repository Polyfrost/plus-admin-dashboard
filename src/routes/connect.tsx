import { createFileRoute } from "@tanstack/react-router";
import { ConnectPage } from "@/components/ConnectPage";

export const Route = createFileRoute("/connect")({
    validateSearch: (search: Record<string, unknown>): { request?: string } =>
        typeof search.request === "string" && search.request ? { request: search.request } : {},
    component: ConnectRoute,
});

function ConnectRoute() {
    const { request } = Route.useSearch();
    return <ConnectPage requestId={request ?? null} />;
}
