import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StaffAttachment, StaffMessage, TicketDetail, TicketEvent } from "@/lib/support/types";
import { AttachmentCard } from "../attachments/AttachmentCard";
import { RichText, mediaLinks, onlyMedia } from "./RichText";
import { parseDiscordMarkdown } from "@/lib/support/discord-text";
import { describe as describeEvent } from "./EventLine";
import { isPlayerStatusLine, missingText, replyAuthor, sentBySystem } from "./lib";
import { MAX_STEPS, MAX_STEP_CHARS, NO_STEPS, addStep, currentSteps } from "./steps";

const image = "https://cdn.discordapp.com/attachments/1/2/shot.png";

describe("RichText", () => {
    it("shows a masked link's host and escapes HTML", () => {
        const html = renderToStaticMarkup(<RichText content={"[login](https://evil.example/a) <img src=x> ![p](https://evil.example/p.png)"} />);
        expect(html).toContain("(evil.example)");
        expect(html).toContain('title="https://evil.example/a"');
        expect(html).not.toContain("<img");
    });

    it("renders a time outside the valid range", () => {
        expect(renderToStaticMarkup(<RichText content="<t:9999999999999>" />)).toContain("a date");
    });

    it("previews bare Discord media only", () => {
        expect(mediaLinks(parseDiscordMarkdown(`**${image}** \`${image}?a\` [x](${image}?b)`)).map((item) => item.url)).toEqual([image]);
        expect(onlyMedia(parseDiscordMarkdown(` ${image} `))).toBe(true);
        expect(onlyMedia(parseDiscordMarkdown(`**${image}**`))).toBe(false);
    });
});

describe("staff notes", () => {
    it("formats markdown and highlights names outside code", () => {
        const html = renderToStaticMarkup(<RichText content="**ask @Ref** `@Mixin`" staffMentions />);
        expect(html).toMatch(/<strong[^>]*>ask <span[^>]*>@Ref<\/span><\/strong>/);
        expect(html).toMatch(/<code[^>]*>@Mixin<\/code>/);
    });
});

describe("AttachmentCard", () => {
    const file = { id: "a", file_name: "shot.png", content_type: "image/png", kind: "image", storage: "discord_ref", size_bytes: 2048, gone_at: null, ready: true, redacted: false } as unknown as StaffAttachment;

    it("says why a file can't be shown", () => {
        const html = renderToStaticMarkup(<AttachmentCard file={file} onOpen={() => {}} problem="This file is no longer on Discord" />);
        expect(html).toContain("This file is no longer on Discord");
        expect(html).not.toContain("Stored on Discord");
    });
});

describe("replyAuthor", () => {
    const ticket = {
        persona: "Frost",
        messages: [
            { id: 1, author_kind: "agent", author_name: null },
            { id: 2, author_kind: "staff", author_name: "Ref" },
        ],
    } as unknown as TicketDetail;
    const event = (message_id: number, actor_name: string | null = null) => ({ actor_name, data: { message_id } }) as unknown as TicketEvent;

    it("names the agent, then the staff member, and admits when it doesn't know", () => {
        expect(replyAuthor(event(1), ticket)).toBe("Frost");
        expect(replyAuthor(event(2), ticket)).toBe("Ref");
        expect(replyAuthor(event(2, "Sam"), ticket)).toBe("Sam");
        expect(replyAuthor(event(3), ticket)).toBeNull();
    });
});

describe("event wording", () => {
    const line = (kind: string, data: Record<string, unknown>, actor_name: string | null = null) =>
        describeEvent(
            { id: 1, kind, data, actor_name, actor_user_id: null, created_at: "2026-01-01T00:00:00Z" } as unknown as TicketEvent,
            { persona: "Frost", messages: [], events: [] } as unknown as TicketDetail,
            new Map(),
            new Map(),
            false,
            [],
        )?.text;

    it("only says joined for a join", () => {
        expect(line("incident", { action: "join" })).toBe("Joined an incident");
        expect(line("incident", { action: "banner" })).toBe("Asked the player if this is a known issue");
        expect(line("incident", { action: "chosen" })).toBe("The player said this is a known issue");
        expect(line("incident", { action: "not_this_incident" })).toBe("The player said this isn't a known issue");
        expect(line("incident", { action: "fix_sent", delivered: true })).toBe("Told the player the incident's fix is out");
        expect(line("incident", { action: "new_thing" })).toBe("incident update");
        expect(line("incident", { action: "detach", by: "player" })).toBe("The player took this out of its incident");
        expect(line("incident", { action: "detach", by: "fix" })).toBe("Left its incident when its fix came out");
    });

    it("leaves out the status changes every message makes", () => {
        expect(line("status", { reason: "contact_reply", from: "pending", to: "open" })).toBeUndefined();
        expect(line("status", { reason: "reply", from: "open", to: "pending" })).toBeUndefined();
        expect(line("status", { reason: "contact_reply", from: "on_hold", to: "open" })).toBe("The player wrote, so the ticket moved to Open");
        expect(line("status", { reason: "contact_reply", from: "resolved", to: "open" })).toBe("Reopened by the player's reply");
        expect(line("status", { reason: "same_problem", from: "resolved", to: "open" })).toBe("Reopened by the player: same problem");
    });

    it("says the player solved the ticket on every path that hides their solved line", () => {
        for (const reason of ["player_solved", "solve_check_no_turn", "solve_check_takeover"]) {
            expect(line("status", { reason, from: "open", to: "resolved" }, "Steve")).toBe("The player pressed Solved");
        }
    });

    it("says who gave or took back a gift, and why", () => {
        const given = { action: "given", cosmetics: ["Fox Ears", "Red Cape"], reason: "Leaving" };
        expect(line("gift", given, "Ref")).toBe("Ref gave the player Fox Ears and Red Cape: “Leaving”");
        const back = { action: "taken_back", cosmetics: ["Red Cape"], kept: false };
        expect(line("gift", back, "Ref")).toBe("Ref took back the gift of Red Cape");
        expect(line("gift", { ...back, kept: true }, "Ref")).toContain("keeps");
    });

    it("says what was decided about a link", () => {
        const decided = (decision: string) => line("link_approval", { action: "decided", decision, host: "acer.com" }, "Ref");
        expect(decided("deny")).toBe("Ref denied the link to acer.com");
        expect(decided("approve")).toBe("Ref approved the link to acer.com");
        expect(decided("always_allow")).toBe("Ref approved the link to acer.com and always allows the site now");
        expect(line("link_approval", { action: "rewrite" })).toBe("Frost is rewriting the reply without a link");
    });

    it("names who renamed the ticket", () => {
        expect(line("subject", { from: "a", to: "Sodium crash" }, "Ref")).toBe("Ref renamed the ticket to “Sodium crash”");
        expect(line("subject", { from: "a", to: "Sodium crash" })).toBe("Frost renamed the ticket to “Sodium crash”");
    });
});

describe("messages", () => {
    const message = (over: Partial<StaffMessage>) =>
        ({ author_kind: "system", internal: false, to_agent: false, merged_into_id: null, content: "", attachment_ids: [], ...over }) as StaffMessage;

    it("tells a system message the player saw from an internal one", () => {
        expect(sentBySystem(message({}))).toBe(true);
        expect(sentBySystem(message({ internal: true }))).toBe(false);
        expect(sentBySystem(message({ merged_into_id: "x" }))).toBe(false);
        expect(sentBySystem(message({ author_kind: "auto" }))).toBe(false);
    });

    it("finds the lines that tell the player what they did to the ticket", () => {
        expect(isPlayerStatusLine(message({ content: "You marked this as solved" }))).toBe(true);
        expect(isPlayerStatusLine(message({ content: "You reopened this ticket" }))).toBe(true);
        expect(isPlayerStatusLine(message({ content: "You reopened this ticket", author_kind: "contact" }))).toBe(false);
    });

    it("explains a message with nothing to show", () => {
        expect(missingText(message({ content: " " }), 0)).toMatch(/^No text and no file/);
        expect(missingText(message({ attachment_ids: ["a"] }), 1)).toBeNull();
        expect(missingText(message({ content: "hi" }), 0)).toBeNull();
    });
});

describe("turn steps", () => {
    const event = (turn_id: string, text: string, kind = "text") => ({ turn_id, text, kind });

    it("keeps only the current turn and ignores bad data", () => {
        const one = addStep(addStep(NO_STEPS, event("a", "x", "thinking")), event("a", "y", "tool"));
        expect(one.steps.map((step) => step.text)).toEqual(["x", "y"]);
        for (const bad of [{}, event("a", " "), event("a", "z", "other"), { turn_id: "a", kind: "text", text: 4 }]) expect(addStep(one, bad)).toBe(one);
        expect(addStep(one, event("b", "z")).steps.map((step) => step.text)).toEqual(["z"]);
    });

    it("hides the last turn's steps and keeps a step that beats the ticket refresh", () => {
        const old = addStep(NO_STEPS, { ...event("a", "x"), at: "2026-01-01T00:00:05Z" });
        expect(currentSteps(old, "2026-01-01T00:00:00Z")).toHaveLength(1);
        expect(currentSteps(old, "2026-01-01T00:01:00Z")).toEqual([]);
        const next = addStep(old, { ...event("b", "new"), at: "2026-01-01T00:01:02Z" });
        for (const startedAt of ["2026-01-01T00:00:00Z", null, "2026-01-01T00:01:00Z"]) expect(currentSteps(next, startedAt).map((step) => step.text)).toEqual(["new"]);
    });

    it("caps the count and length and keeps ids unique", () => {
        let state = NO_STEPS;
        for (let index = 0; index < MAX_STEPS + 5; index += 1) state = addStep(state, event("a", "x".repeat(MAX_STEP_CHARS + 1)));
        expect(state.steps).toHaveLength(MAX_STEPS);
        expect(state.steps[0].text).toHaveLength(MAX_STEP_CHARS);
        expect(new Set(state.steps.map((step) => step.id)).size).toBe(MAX_STEPS);
    });
});
