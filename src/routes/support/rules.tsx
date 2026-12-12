import { createFileRoute } from "@tanstack/react-router";
import { RulesPage } from "@/components/support/tools/RulesPage";

export const Route = createFileRoute("/support/rules")({
    component: RulesPage,
});
