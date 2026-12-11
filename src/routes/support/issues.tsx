import { createFileRoute } from "@tanstack/react-router";
import { IssuesPage } from "@/components/support/issues/IssuesPage";
import { parseIssuesTab, type IssuesView } from "@/components/support/issues/data";

export const Route = createFileRoute("/support/issues")({
    component: IssuesPage,
    validateSearch: (search: Record<string, unknown>): { tab?: IssuesView } => ({
        tab: parseIssuesTab(search.tab),
    }),
});
