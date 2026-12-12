import { createFileRoute } from "@tanstack/react-router";
import { MacrosPage } from "@/components/support/tools/MacrosPage";

export const Route = createFileRoute("/support/macros")({
    component: MacrosPage,
});
