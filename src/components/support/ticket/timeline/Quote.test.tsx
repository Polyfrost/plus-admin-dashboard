import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StaffMessage, TicketDetail } from "@/lib/support/types";
import { replyTarget, setReplyTarget } from "../composer/bridge";
import { Quote, canReplyTo } from "./Quote";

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

const ticket = (messages: StaffMessage[], over: object = {}) =>
    ({ status: "open", can_note: true, can_manage: true, contact_name: "Steve", persona: "Frost", messages, ...over }) as unknown as TicketDetail;

describe("replying to a message", () => {
    it("shows who and what was replied to", () => {
        const target = message({ id: 1, content: "it <b>crashes</b>\nagain" });
        const reply = message({ id: 2, author_kind: "staff", reply_to_id: 1 });
        const html = renderToStaticMarkup(<Quote message={reply} ticket={ticket([target, reply])} />);
        expect(html).toContain("Steve");
        expect(html).toContain("it &lt;b&gt;crashes&lt;/b&gt; again");
        expect(renderToStaticMarkup(<Quote message={reply} ticket={ticket([reply])} />)).toContain("isn&#x27;t shown here");
        expect(renderToStaticMarkup(<Quote message={target} ticket={ticket([target])} />)).toBe("");
    });

    it("never offers notes, whispers, held or deleted messages", () => {
        const open = ticket([]);
        expect(canReplyTo(message({}), open)).toBe(true);
        expect(canReplyTo(message({ internal: true }), open)).toBe(false);
        expect(canReplyTo(message({ to_agent: true }), open)).toBe(false);
        expect(canReplyTo(message({ delivery: "held" }), open)).toBe(false);
        expect(canReplyTo(message({ deleted_at: "2026-01-01T00:00:00Z" }), open)).toBe(false);
        expect(canReplyTo(message({}), ticket([], { status: "closed" }))).toBe(false);
        expect(canReplyTo(message({}), ticket([], { can_manage: false, can_note: false }))).toBe(false);
    });

    it("keeps the picked message per ticket", () => {
        setReplyTarget("a", 5);
        expect(replyTarget("a")).toBe(5);
        expect(replyTarget("b")).toBeNull();
        setReplyTarget("a", null);
        expect(replyTarget("a")).toBeNull();
    });
});
