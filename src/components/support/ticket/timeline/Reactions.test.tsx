import { describe, expect, it } from "vitest";
import type { StaffMessage, TicketDetail } from "@/lib/support/types";
import { canReactTo } from "./Reactions";

const message = (over: Partial<StaffMessage> = {}) =>
    ({ id: 1, author_kind: "contact", channel: "discord", on_discord: true, deleted_at: null, reaction: null, ...over }) as StaffMessage;

const ticket = (over: object = {}) => ({ status: "open", can_note: true, can_manage: false, ...over }) as unknown as TicketDetail;

describe("reacting to a message", () => {
    it("is only offered where the player can see it", () => {
        expect(canReactTo(message(), ticket())).toBe(true);
        expect(canReactTo(message(), ticket({ status: "closed" }))).toBe(true);
        expect(canReactTo(message({ channel: "ingame", on_discord: false }), ticket())).toBe(false);
        expect(canReactTo(message({ author_kind: "agent" }), ticket())).toBe(false);
        expect(canReactTo(message({ deleted_at: "2026-01-01T00:00:00Z" }), ticket())).toBe(false);
        expect(canReactTo(message({ awaiting_choice: true }), ticket())).toBe(false);
        expect(canReactTo(message({ reaction: undefined }), ticket())).toBe(false);
        expect(canReactTo(message(), ticket({ can_note: false }))).toBe(false);
        expect(canReactTo(message(), ticket({ contact_discord: false }))).toBe(false);
    });
});
