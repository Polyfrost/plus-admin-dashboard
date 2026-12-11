import { createFileRoute } from "@tanstack/react-router";
import { StatsPage } from "@/components/support/tools/StatsPage";

export const Route = createFileRoute("/support/stats")({
    component: StatsPage,
});
