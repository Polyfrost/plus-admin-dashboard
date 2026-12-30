// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Suggestion } from "@/lib/support/types";
import { TicketContext, type TicketContextValue } from "@/components/support/ticket/context";
import { Suggestions } from "./Suggestions";

const request = vi.hoisted(() => vi.fn(async (..._: unknown[]) => new Response(null, { status: 204 })));
vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "test" }), apiFetch: request }));

afterEach(cleanup);

const item = { rule_id: "r1", rule_name: "Rule", macro_id: "m1", macro_name: "Macro", content: "Hi" } as Suggestion;

function show(manage: boolean) {
    const value = { ticket: { id: "t1" }, access: { manage } } as unknown as TicketContextValue;
    render(
        <QueryClientProvider client={new QueryClient()}>
            <TicketContext.Provider value={value}>
                <Suggestions items={[item]} onUse={vi.fn()} onSend={vi.fn()} sending={null} disabled={false} hint={null} />
            </TicketContext.Provider>
        </QueryClientProvider>,
    );
}

test("dismissing a suggestion removes it on the server", async () => {
    show(true);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss Macro for everyone" }));
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(request.mock.calls[0]![1]).toBe("/v1/admin/support/tickets/t1/suggestions/r1");
    expect(request.mock.calls[0]![2]).toMatchObject({ method: "DELETE" });
});

test("staff who can't manage tickets get no dismiss button", () => {
    show(false);
    expect(screen.queryByRole("button", { name: /Dismiss/ })).toBeNull();
});
