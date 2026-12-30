import { describe, expect, it } from "vitest";
import { supportAccess } from "@/lib/support/access";
import type { Project } from "@/lib/support/types";
import { nobodyElse } from "./PassToDialog";

describe("passing an escalation on", () => {
    const project = (maintainer_ids: number[]) => ({ id: "p", name: "OneClient launcher", maintainer_ids }) as unknown as Project;
    const me = supportAccess(0n, 7, "ref");

    it("says why nobody else can be asked and what to do", () => {
        expect(nobodyElse([project([7])], me).title).toBe("You're the only maintainer of OneClient launcher.");
        expect(nobodyElse([project([])], me).title).toBe("OneClient launcher has no maintainers.");
        expect(nobodyElse([project([])], me).body).toContain("already with OneClient launcher");
        expect(nobodyElse([], me).title).toBe("This ticket has no project.");
    });
});
