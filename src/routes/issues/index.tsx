import { createFileRoute } from "@tanstack/react-router";
import { IssuesTrackerPage } from "@/components/issues/IssuesTrackerPage";
import { parseIssuesSearch, type IssuesSearch } from "@/components/issues/search";

export const Route = createFileRoute("/issues/")({
    component: IssuesTrackerPage,
    validateSearch: (search: Record<string, unknown>): IssuesSearch => parseIssuesSearch(search),
});
