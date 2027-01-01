// @vitest-environment jsdom
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { supportAccess } from "@/lib/support/access";
import { paramsFor } from "@/components/support/queue/QueuePage";
import { validateQueueSearch } from "@/components/support/queue/search";
import { TicketContext, type TicketContextValue } from "../context";
import { PlayerSection } from "./PlayerSection";

vi.mock("@/lib/session", () => ({
    useSession: () => ({ env: "test" }),
    useMe: () => ({ data: { permissions: 0n } }),
    apiFetch: vi.fn(),
}));
vi.mock("@/lib/support/api", async (original) => ({
    ...(await original<typeof import("@/lib/support/api")>()),
    supportRequest: async () => ({ items: [], next: null }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<typeof import("@tanstack/react-router")>()),
    Link: ({ children, search }: { children: ReactNode; search?: object }) => <a href="#link" data-search={JSON.stringify(search)}>{children}</a>,
}));

afterEach(cleanup);

test("the ticket count opens the queue with every ticket from that Discord user", async () => {
    const ticket = {
        id: "t1",
        contact_id: "c1",
        status: "open",
        view: "full",
        contact_name: "steve",
        contact: { id: "c1", display_name: "steve", discord_user_id: "123456789012345678", linked: false, blocked_until: null, block_reason: null },
        user: null,
    };
    const value = { ticket, access: supportAccess(0n, 7, "me") } as unknown as TicketContextValue;
    render(
        <QueryClientProvider client={new QueryClient()}>
            <TicketContext.Provider value={value}>
                <PlayerSection />
            </TicketContext.Provider>
        </QueryClientProvider>,
    );
    const link = await screen.findByRole("link", { name: /1 open · can open 2 more/ });
    const search = validateQueueSearch(JSON.parse(link.dataset.search!));
    const params = paramsFor(search.tab!, search)!;
    expect(params).toMatchObject({ q: "123456789012345678" });
    expect(params.status).toBeUndefined();
});
