// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StaffMessage, TicketDetail } from "@/lib/support/types";
import { MessageItem } from "./MessageItem";

vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "test" }), useMe: () => ({ data: undefined }), apiFetch: vi.fn() }));
const ticket = { id: "t1", persona: "Support B", messages: [], attachments: [], events: [], requests: [] } as unknown as TicketDetail;
vi.mock("@/components/support/ticket/context", () => ({
    useTicket: () => ({ ticket, access: {}, selection: { active: false, ids: new Set() } }),
}));

afterEach(cleanup);

const bubbles = (over: Partial<StaffMessage>) => {
    const message = {
        id: 1,
        author_kind: "agent",
        channel: "panel",
        content: "one\ntwo",
        delivery: "sent",
        attachment_ids: [],
        created_at: "2027-01-01T00:00:00Z",
        ...over,
    } as StaffMessage;
    const { container } = render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}>
            <MessageItem message={message} extras={{ edit: null, updateFailed: false, screen: null, approvals: [] }} onOpenFile={() => {}} />
        </QueryClientProvider>,
    );
    return [...container.querySelectorAll("[data-bubble]")].map((bubble) => bubble.textContent);
};

describe("an agent reply", () => {
    it("shows a bubble for each Discord message it went out as", () => {
        expect(bubbles({ lines: ["one", "two"] })).toEqual(["one", "two"]);
        cleanup();
        expect(bubbles({ lines: [] })).toEqual(["one\ntwo"]);
        cleanup();
        expect(bubbles({})).toEqual(["one\ntwo"]);
    });
});
