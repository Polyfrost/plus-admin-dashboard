import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { supportKey } from "@/lib/support/api";
import { DEFAULT_ENV } from "@/lib/settings";
import { SuggestedSites } from "./SuggestedSites";

vi.mock("@tanstack/react-router", () => ({ Link: "a" }));

const site = { host: "acer.com", asks: 3, reason: "Driver page", url: "https://acer.com/x", ticket_id: "t", ticket_number: 12, last_asked_at: "2026-01-01T00:00:00Z" };

function render(items: (typeof site)[], admin: boolean) {
    const client = new QueryClient();
    client.setQueryData(supportKey(DEFAULT_ENV, "link-approvals", "sites"), { items, total: items.length });
    return renderToStaticMarkup(
        <QueryClientProvider client={client}>
            <SuggestedSites admin={admin} />
        </QueryClientProvider>,
    );
}

describe("SuggestedSites", () => {
    it("lets only admins decide", () => {
        expect(render([site], true)).toContain("Dismiss");
        const readOnly = render([site], false);
        expect(readOnly).toContain("Asked 3 times");
        expect(readOnly).not.toContain("<button");
    });

    it("hides when nothing is suggested", () => {
        expect(render([], true)).toBe("");
    });
});
