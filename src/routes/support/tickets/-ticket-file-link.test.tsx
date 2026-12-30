// @vitest-environment jsdom
import { RouterProvider, createHashHistory, createRootRoute, createRouter, useSearch } from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Route } from "./$ticketId";

vi.mock("@/components/support/ticket/TicketView", () => ({
    TicketView: () => <p data-testid="file">{useSearch({ strict: false, select: (search) => (search as { file?: string }).file })}</p>,
}));

afterEach(cleanup);

test("a fresh load of a file link keeps the attachment ID", async () => {
    const file = "0b9f6a52-7c1d-4e7e-9a55-3f0f4f3f8a10";
    window.location.hash = `#/support/tickets/t1?file=${file}`;
    const root = createRootRoute();
    const path = "/support/tickets/$ticketId";
    const ticket = Route.update({ id: path, path, getParentRoute: () => root } as never);
    const router = createRouter({ routeTree: root.addChildren([ticket as never]), history: createHashHistory() });
    render(<RouterProvider router={router as never} />);
    expect((await screen.findByTestId("file")).textContent).toBe(file);
});
