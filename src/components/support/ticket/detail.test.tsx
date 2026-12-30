// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { supportKey } from "@/lib/support/api";
import { useTicketDetail } from "./detail";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "test" }), apiFetch: request }));

let visibility = "visible";
const paths = () => request.mock.calls.map((call) => call[1] as string);
const list = { pages: [{ items: [{ id: "t1", unread: true }, { id: "t2", unread: true }], next: null }], pageParams: [null] };

beforeEach(() => {
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility as DocumentVisibilityState);
    request.mockImplementation(async (_: unknown, path: string) => Response.json({ id: "t1", unread: path.includes("mark_read=false") }));
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    request.mockReset();
});

function open() {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
    client.setQueryData(supportKey("test", "tickets", {}), list);
    client.setQueryData(supportKey("test", "ticket", "t1"), { id: "t1", unread: true });
    const View = () => <p>{String(useTicketDetail("t1").data?.unread)}</p>;
    render(
        <QueryClientProvider client={client}>
            <View />
        </QueryClientProvider>,
    );
    const unread = () => (client.getQueryData(supportKey("test", "tickets", {})) as typeof list).pages[0].items.map((item) => item.unread);
    return { unread };
}

test("opening a ticket marks it read on the server and in the cached list, also with a fresh cache", async () => {
    const { unread } = open();
    await waitFor(() => expect(unread()).toEqual([false, true]));
    expect(paths()).toEqual(["/v1/admin/support/tickets/t1"]);
});

test("a hidden tab doesn't mark it read until it's shown", async () => {
    visibility = "hidden";
    const { unread } = open();
    await waitFor(() => expect(paths()).toEqual(["/v1/admin/support/tickets/t1?mark_read=false"]));
    expect(unread()).toEqual([true, true]);
    visibility = "visible";
    act(() => void window.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(unread()).toEqual([false, true]));
});
