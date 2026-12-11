import { createFileRoute } from "@tanstack/react-router";
import { QueuePage } from "@/components/support/queue/QueuePage";
import { validateQueueSearch } from "@/components/support/queue/search";

export const Route = createFileRoute("/support/tickets/")({
    component: QueuePage,
    validateSearch: validateQueueSearch,
});
