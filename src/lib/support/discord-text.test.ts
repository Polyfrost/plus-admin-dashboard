import { describe, expect, it } from "vitest";
import { discordLinkExpired, discordMedia, parseDiscordMarkdown, type DiscordNode } from "./discord-text";

const show = (nodes: DiscordNode[]): string =>
    nodes
        .map((node) => {
            if (node.kind === "text") return node.text;
            if (node.kind === "list") return `list(${node.items.map((item) => `${item.depth}:${show(item.children)}`).join("|")})`;
            if (node.kind === "masked") return `masked(${show(node.children)}|${node.url}|${node.host})`;
            if ("children" in node) return `${node.kind}(${show(node.children)})`;
            if (node.kind === "link") return `link(${node.url})`;
            if (node.kind === "code" || node.kind === "codeblock") return `${node.kind}(${node.text})`;
            return node.kind;
        })
        .join("");
const parse = (content: string) => show(parseDiscordMarkdown(content));

describe("parseDiscordMarkdown", () => {
    it.each([
        ["set **Graphics API** to **Prefer Vulkan**", "set bold(Graphics API) to bold(Prefer Vulkan)"],
        ["*a* _b_ __c__ ~~d~~", "italic(a) italic(b) underline(c) strike(d)"],
        ["***both***", "bold(italic(both))"],
        ["**a *b* <@123456>**", "bold(a italic(b) user)"],
        ["`**raw**` and ``a`b``", "code(**raw**) and code(a`b)"],
        ["\\*not\\* italic", "*not* italic"],
        ["one\n\ntwo", "one\n\ntwo"],
        ["2 * 3 * 4, **open", "2 * 3 * 4, **open"],
    ])("formats %j", (content, expected) => expect(parse(content)).toBe(expected));

    it.each(["foo_bar_baz", "_foo_bar.jar", "mods/_foo_.jar", "a __init__.py b", "C:\\Users\\me\\.minecraft"])(
        "leaves the name %j alone",
        (content) => expect(parse(content)).toBe(content),
    );

    it("keeps emphasis and lists out of code blocks", () => {
        expect(parse("log:\n```js\n- a **b**\n```\nend")).toBe("log:\ncodeblock(- a **b**)end");
        expect(parse("- run ```\n- x\n``` ok")).toBe("- run codeblock(- x) ok");
    });

    it("groups bullet lines into a list", () => {
        expect(parse("Try:\n- **one**\n  * two\nthen")).toBe("Try:\nlist(0:bold(one)|1:two)then");
        expect(parse("- a\r\n- b\r\n")).toBe("list(0:a|0:b)");
        expect(parse("-5 fps\n---")).toBe("-5 fps\n---");
    });

    it("reads headings and quotes at the start of a line", () => {
        expect(parse("# One\n### **Two**\ntext # three\n#four")).toBe("heading(One)heading(bold(Two))text # three\n#four");
        expect(parse("> a **b**\n> - c\nd > e\n>f")).toBe("quote(a bold(b)\nlist(0:c))d > e\n>f");
        expect(parse("> > a")).toBe("quote(> a)");
        expect(parse("```\n# a\n> b\n```")).toBe("codeblock(# a\n> b)");
    });

    it("gives a masked link the host it really opens", () => {
        expect(parse("[https://google.com](https://google.com@evil.example/a_(b)_c)")).toBe(
            "masked(https://google.com|https://google.com@evil.example/a_(b)_c|evil.example)",
        );
        expect(parse("**[site](<https://a.example/x>)**")).toBe("bold(masked(site|https://a.example/x|a.example))");
    });

    it("links only http and https", () => {
        for (const content of ["[x](javascript:alert(1))", "[x](data:text/html,a)", "<img src=x>"]) expect(parse(content)).toBe(content);
        expect(parse("![x](https://a.example/i.png)")).toBe("!masked(x|https://a.example/i.png|a.example)");
    });

    it("keeps bare links whole", () => {
        expect(parse("**see https://a.example/x_y_z.** ok")).toBe("bold(see link(https://a.example/x_y_z).) ok");
        expect(parse("<https://a.example/_a_> <#123456>")).toBe("link(https://a.example/_a_) channel");
    });

    it("survives hostile input", () => {
        const started = performance.now();
        for (const part of ["**a", "*a", "_a ", "__a ", "`a", "[a", "[a](https://", "```", "- ", "~~a", "*_", "`", "*", "_", "~", "```\n", "(", "- \t", "> ", "> a\n", "# ", "# a\n"]) {
            parse(part.repeat(1500));
            parse(`\`\`\`${part.repeat(1500)}`);
            parse(`[a](https://${part.repeat(1500)}`);
        }
        expect(performance.now() - started).toBeLessThan(2000);
        expect(discordMedia("https://cdn.discordapp.com/%E0%.png")?.name).toBe("%E0%.png");
    });

    it("plays mov links and knows when a signed link ended", () => {
        expect(discordMedia("https://cdn.discordapp.com/attachments/1/2/clip.mov")?.kind).toBe("video");
        const link = "https://cdn.discordapp.com/attachments/1/2/togif.gif";
        expect(discordLinkExpired(`${link}?ex=6760a1b0&is=1&hm=2`, 0x6760a1b0 * 1000)).toBe(true);
        expect(discordLinkExpired(`${link}?ex=6760a1b0&is=1&hm=2`, 0x6760a1af * 1000)).toBe(false);
        expect(discordLinkExpired(link)).toBe(false);
    });
});
