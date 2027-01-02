// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { apiFetch } from "@/lib/session";
import { supportAccess } from "@/lib/support/access";
import { TicketContext, type TicketContextValue } from "../context";
import { ActionsSection } from "./ActionsSection";

vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "test" }), apiFetch: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: "a", useNavigate: () => vi.fn(), useSearch: () => false }));

afterEach(() => {
    cleanup();
    vi.mocked(apiFetch).mockReset();
});

const asked = () => vi.mocked(apiFetch).mock.calls.filter(([, path]) => path.endsWith("/gifts")).length;
const button = () => screen.queryByRole("button", { name: "Gift cosmetics" });

function show(answer: () => Response, { manage = true, user = { username: "Steve" } as object | null } = {}) {
    vi.mocked(apiFetch).mockImplementation(async (_, path) => (path.endsWith("/gifts") ? answer() : new Response("[]")));
    const access = { ...supportAccess(0n, 7, "me"), manage };
    const ticket = { id: "t1", status: "open", view: "full", can_manage: true, user, contact: null, project_ids: [], messages: [], events: [] };
    const value = { ticket, access, selection: { active: false }, composer: {} } as unknown as TicketContextValue;
    render(
        <QueryClientProvider client={new QueryClient()}>
            <TicketContext.Provider value={value}>
                <ActionsSection />
            </TicketContext.Provider>
        </QueryClientProvider>,
    );
}

test("gifting is offered only with the endpoint, the permission and a linked player", async () => {
    const options = () => Response.json({ limit: 3, left: 1, cosmetics: [] });
    show(options);
    await waitFor(() => expect(button()).not.toBeNull());

    cleanup();
    show(() => new Response(null, { status: 404 }));
    await waitFor(() => expect(asked()).toBe(2));
    await new Promise((done) => setTimeout(done, 20));
    expect(button()).toBeNull();

    cleanup();
    show(options, { manage: false });
    show(options, { user: null });
    await new Promise((done) => setTimeout(done, 20));
    expect(asked()).toBe(2);
    expect(button()).toBeNull();
});
