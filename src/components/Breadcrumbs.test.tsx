// @vitest-environment jsdom
import { RouterProvider, createHashHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { lastQueueSearch, rememberQueueSearch } from "@/components/support/queue/search";
import { Breadcrumbs } from "./Breadcrumbs";

afterEach(cleanup);

test("parent crumbs are links and the tickets crumb keeps the queue filters", async () => {
    rememberQueueSearch({ tab: "open", category: "crash" });
    const root = createRootRoute({
        component: () => (
            <Breadcrumbs
                crumbs={[
                    { label: "Support", to: "/support" },
                    { label: "Tickets", to: "/support/tickets", search: lastQueueSearch() },
                    { label: "#380" },
                ]}
            />
        ),
    });
    render(<RouterProvider router={createRouter({ routeTree: root, history: createHashHistory() }) as never} />);
    const tickets = await screen.findByRole("link", { name: "Tickets" });
    expect(tickets.getAttribute("href")).toContain("/support/tickets?tab=open&category=crash");
    expect(screen.getByRole("link", { name: "Support" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "#380" })).toBeNull();
    expect(screen.getByText("#380").getAttribute("aria-current")).toBe("page");
});
