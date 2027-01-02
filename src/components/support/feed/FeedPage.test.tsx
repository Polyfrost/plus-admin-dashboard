// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FeedItem, FeedReason } from "@/lib/support/types";

const state = vi.hoisted(() => ({ items: [] as unknown[] }));

vi.mock("@/lib/support/api", async (original) => ({
    ...(await original<typeof import("@/lib/support/api")>()),
    useSupportQuery: (key: string[]) => ({ data: key[0] === "feed" ? state.items : [], isSuccess: true, isPending: false, error: null }),
    useSupportMutation: () => ({ mutate: () => {}, isPending: false }),
}));
vi.mock("@/lib/support/access", () => ({ useSupportAccess: () => ({ view: true, manage: true }) }));
vi.mock("@/lib/issues-api", async (original) => ({
    ...(await original<typeof import("@/lib/issues-api")>()),
    useIssueAccess: () => ({}),
}));
vi.mock("@/components/support/queue/data", () => ({
    canClaim: () => false,
    claimError: () => "",
    isDiscordOnly: () => false,
    useClaim: () => ({ mutate: () => {}, isPending: false }),
    useNow: () => Date.now(),
    useProjectNames: () => ({ names: new Map() }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<typeof import("@tanstack/react-router")>()),
    Link: ({ children }: { children: unknown }) => <a>{children as string}</a>,
    useLocation: () => null,
}));

const { FeedPage } = await import("./FeedPage");

function ticket(number: number, reasons: FeedReason[]): FeedItem {
    return {
        kind: "ticket",
        ticket: {
            summary: { id: `t${number}`, number, subject: `Subject ${number}`, project_ids: [], status: "open", contact_name: "Player" },
            reasons,
            entered_at: new Date().toISOString(),
        },
    } as unknown as FeedItem;
}

beforeEach(() => {
    localStorage.clear();
    state.items = [ticket(1, ["escalated"]), ticket(2, ["handed_off"]), ticket(3, ["escalated", "flagged"]), ticket(4, ["up_for_grabs", "handed_off", "escalated"])];
});
afterEach(cleanup);

it("hides the tickets labelled as escalated, and remembers it", () => {
    render(<FeedPage />);
    expect(screen.queryByText("Subject 1")).not.toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: /Hide escalated \(2\)/ }));
    expect(screen.queryByText("Subject 1")).toBeNull();
    expect(screen.queryByText("Subject 2")).not.toBeNull();
    expect(screen.queryByText("Subject 3")).not.toBeNull();
    expect(screen.queryByText("Subject 4")).toBeNull();
    cleanup();
    render(<FeedPage />);
    expect(screen.queryByText("Subject 1")).toBeNull();
});
