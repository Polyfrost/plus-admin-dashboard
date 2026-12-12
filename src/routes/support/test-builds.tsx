import { createFileRoute } from "@tanstack/react-router";
import { TestBuildsPage } from "@/components/support/test-builds/TestBuildsPage";
import { parseTab, type Tab } from "@/components/support/test-builds/model";

export const Route = createFileRoute("/support/test-builds")({
    component: TestBuildsPage,
    validateSearch: (search: Record<string, unknown>): { tab?: Tab } => ({
        tab: parseTab(search.tab),
    }),
});
