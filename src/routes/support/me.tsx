import { createFileRoute } from "@tanstack/react-router";
import { MyStatusPage } from "@/components/support/me/MyStatusPage";

export const Route = createFileRoute("/support/me")({
    component: MyStatusPage,
});
