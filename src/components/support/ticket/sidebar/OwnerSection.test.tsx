// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { supportAccess } from "@/lib/support/access";
import type { TicketEvent } from "@/lib/support/types";
import { TicketContext, type TicketContextValue } from "../context";
import { OwnerSection } from "./OwnerSection";

vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "test" }), apiFetch: vi.fn() }));

afterEach(cleanup);

function show(takenFromMe: TicketEvent | null) {
    const access = { ...supportAccess(0n, 7, "me"), manage: true };
    const ticket = {
        id: "t1",
        status: "open",
        view: "full",
        ownership: "claimed",
        assignee_id: 8,
        assignee_name: "other",
        can_manage: true,
        can_note: true,
        messages: [],
        events: [],
    };
    const value = { ticket, access, mine: false, takenFromMe, selection: { active: false }, composer: {} } as unknown as TicketContextValue;
    render(
        <QueryClientProvider client={new QueryClient()}>
            <TicketContext.Provider value={value}>
                <OwnerSection />
            </TicketContext.Provider>
        </QueryClientProvider>,
    );
    return screen.queryByRole("button", { name: /Whisper/ });
}

test("Whisper is offered on someone else's ticket, but not while the composer can't whisper", () => {
    expect(show(null)).not.toBeNull();
    cleanup();
    expect(show({ kind: "takeover" } as TicketEvent)).toBeNull();
});
