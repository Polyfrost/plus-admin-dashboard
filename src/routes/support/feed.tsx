import { createFileRoute } from "@tanstack/react-router";
import { FeedPage } from "@/components/support/feed/FeedPage";

export const Route = createFileRoute("/support/feed")({
    component: FeedPage,
});
