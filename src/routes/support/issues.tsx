import { createFileRoute, redirect } from "@tanstack/react-router";

const VIEWS: Record<string, string> = { drafts: "drafts", open: "all-open" };

export const Route = createFileRoute("/support/issues")({
    validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
        tab: typeof search.tab === "string" ? search.tab : undefined,
    }),
    beforeLoad: ({ search }) => {
        throw redirect({ to: "/issues", search: { view: VIEWS[search.tab ?? ""] ?? "needs-you" }, replace: true });
    },
});
