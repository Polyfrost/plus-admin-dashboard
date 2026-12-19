import { describe, expect, it } from "vitest";
import { agentState, type AgentConfigLite } from "./agent-state";

const ticket = (fields: object) =>
    ({ status: "open", ownership: "up_for_grabs", category: null, project_ids: [], ...fields }) as unknown as Parameters<typeof agentState>[0];

const kind = (config: AgentConfigLite, fields = {}) => agentState(ticket(fields), { config }).kind;

describe("agentState", () => {
    it("counts an uncategorised ticket while any category is on", () => {
        expect(kind({ mode: "off", category_modes: { crash: "off" } })).toBe("not_used");
        expect(kind({ mode: "off", category_modes: { bug: "off", crash: "send" } })).toBe("not_involved");
    });

    it("goes by the ticket's own category once it has one", () => {
        expect(kind({ mode: "off", category_modes: { crash: "send" } }, { category: "bug" })).toBe("not_used");
        expect(kind({ mode: "send", category_modes: { bug: "off" } }, { category: "bug" })).toBe("not_used");
    });

    it("stays off for a project that is off", () => {
        expect(kind({ mode: "send", project_modes: { p: "off" } }, { project_ids: ["p"] })).toBe("not_used");
    });
});
