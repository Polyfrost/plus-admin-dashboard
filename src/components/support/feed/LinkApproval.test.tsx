import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LinkApproval } from "@/lib/support/types";
import { LinkApprovalDetails } from "./LinkApproval";

const approval = { url: "https://evil.example/a", host: "evil.example", status: "open" } as unknown as LinkApproval;
const html = (fields: Partial<LinkApproval>) => renderToStaticMarkup(<LinkApprovalDetails approval={{ ...approval, ...fields }} />);

describe("LinkApprovalDetails", () => {
    it("shows Frost's reason as plain text after the real host", () => {
        const out = html({ reason: "[safe.example](https://safe.example) <b>ok</b>", suggest_site: true });
        expect(out).toContain("Frost&#x27;s reason: &quot;[safe.example](https://safe.example) &lt;b&gt;ok&lt;/b&gt;&quot;");
        expect(out).not.toContain("<a");
        expect(out).toContain("Frost suggests always allowing this site.");
        expect(out.indexOf("Goes to evil.example")).toBeLessThan(out.indexOf("reason"));
    });

    it("leaves both out for a backend that doesn't send them", () => {
        expect(html({})).not.toContain("Frost");
        expect(html({ reason: null, suggest_site: false })).not.toContain("Frost");
    });
});
