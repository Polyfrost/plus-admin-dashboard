import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OwnershipPrompt } from "./OwnershipPrompt";

vi.mock("@/components/support/shared", async (original) => ({
    ...(await original<object>()),
    InsetDialog: ({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) => (
        <div>
            {title}
            {children}
            {footer}
        </div>
    ),
}));

describe("OwnershipPrompt on the agent's ticket", () => {
    const render = (thenResolve: boolean) =>
        renderToStaticMarkup(
            <OwnershipPrompt
                kind="agent"
                onClose={() => {}}
                onChoose={() => {}}
                busy={false}
                error={null}
                agent="Frost"
                player="Steve"
                owner={null}
                canAssign
                canWhisper={false}
                thenResolve={thenResolve}
            />,
        );

    it("offers a helper reply after the take-over default", () => {
        const html = render(false);
        expect(html).toContain("Reply as helper, Frost keeps the ticket");
        expect(html.indexOf("Take over from Frost")).toBeLessThan(html.indexOf("Reply as helper"));
        expect(html).toMatch(/aria-checked="true"[^>]*>(?:(?!role="radio").)*Take over from Frost/);
        expect(render(true)).not.toContain("Reply as helper");
    });
});

describe("OwnershipPrompt on someone else's ticket", () => {
    const render = (thenResolve: boolean) =>
        renderToStaticMarkup(
            <OwnershipPrompt
                kind="owner"
                onClose={() => {}}
                onChoose={() => {}}
                busy={false}
                error={null}
                agent="Frost"
                player="Steve"
                owner="Alex"
                canAssign
                canWhisper
                thenResolve={thenResolve}
            />,
        );

    it("offers a whisper, but never as the default", () => {
        const html = render(false);
        expect(html).toContain("Whisper it to Frost instead");
        expect(html).toMatch(/aria-checked="true"[^>]*>(?:(?!role="radio").)*Reply as helper/);
        expect(render(true)).not.toContain("Whisper it to Frost");
    });
});
