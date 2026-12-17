import { createFileRoute } from "@tanstack/react-router";
import { ScoringPage } from "@/components/issues/scoring/ScoringPage";

export const Route = createFileRoute("/issues/scoring")({
    component: ScoringPage,
});
