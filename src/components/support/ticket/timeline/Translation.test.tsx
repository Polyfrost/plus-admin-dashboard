// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StaffMessage, TicketDetail } from "@/lib/support/types";
import { TranslatedText, Translation, translationFor, translationVersion } from "./Translation";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "test" }), apiFetch: request }));

afterEach(cleanup);

const message = (over: Partial<StaffMessage>) =>
    ({
        id: 1,
        author_kind: "contact",
        author_name: null,
        content: "hola",
        internal: false,
        to_agent: false,
        delivery: "sent",
        deleted_at: null,
        edited_at: null,
        attachment_ids: [],
        ...over,
    }) as StaffMessage;

describe("translations", () => {
    const data = { translations: [{ message_id: 1, source_language: "es", content: "<i>hello</i>" }], pending: false };

    it("belong to one public message and are shown as plain text", () => {
        expect(translationFor(data, message({ id: 2 }))).toBeNull();
        expect(translationFor(data, message({ internal: true }))).toBeNull();
        const html = renderToStaticMarkup(<TranslatedText translation={translationFor(data, message({}))!} />);
        expect(html).toContain("&lt;i&gt;hello&lt;/i&gt;");
        expect(html).toContain("Machine translation from Spanish");
    });

    it("are asked for again after a new or edited public message only", () => {
        const before = translationVersion([message({})]);
        expect(translationVersion([message({}), message({ id: 2, internal: true })])).toBe(before);
        expect(translationVersion([message({}), message({ id: 2 })])).not.toBe(before);
        expect(translationVersion([message({ edited_at: "2026-01-01T00:00:00Z" })])).not.toBe(before);
    });

    it("load although the app turns queries off by default", async () => {
        request.mockImplementation(async () => new Response(JSON.stringify(data)));
        const ticket = { id: "t1", messages: [message({})] } as TicketDetail;
        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}>
                <Translation message={ticket.messages[0]} ticket={ticket} />
            </QueryClientProvider>,
        );
        expect(await screen.findByText("<i>hello</i>")).toBeTruthy();
    });
});
