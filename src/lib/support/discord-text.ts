export type DiscordToken =
    | { kind: "text"; text: string }
    | { kind: "link"; url: string }
    | { kind: "user"; id: string }
    | { kind: "role"; id: string }
    | { kind: "channel"; id: string }
    | { kind: "emoji"; name: string }
    | { kind: "time"; at: number; style: string | null };

export interface DiscordMedia {
    kind: "image" | "video";
    url: string;
    name: string;
}

const TOKEN =
    /<(https?:\/\/[^\s<>]+)>|(https?:\/\/[^\s<>]+)|<@!?(\d{5,25})>|<@&(\d{5,25})>|<#(\d{5,25})>|<a?:([\w~]{1,32}):\d{5,25}>|<t:(-?\d{1,13})(?::([tTdDfFR]))?>/g;

const MEDIA_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
const IMAGE_FILE = /\.(png|jpe?g|gif|webp)$/i;
const VIDEO_FILE = /\.(mp4|mov|webm)$/i;

function trimUrl(raw: string): { url: string; rest: string } {
    let url = raw;
    let rest = "";
    while (url.length > 0) {
        const last = url.at(-1)!;
        if (/[.,;:!?'"]/.test(last) || (last === ")" && !url.includes("("))) {
            rest = last + rest;
            url = url.slice(0, -1);
        } else {
            break;
        }
    }
    return { url, rest };
}

export function tokenize(content: string): DiscordToken[] {
    const tokens: DiscordToken[] = [];
    const push = (text: string) => {
        if (!text) return;
        const previous = tokens.at(-1);
        if (previous?.kind === "text") previous.text += text;
        else tokens.push({ kind: "text", text });
    };
    let index = 0;
    for (const match of content.matchAll(TOKEN)) {
        const start = match.index ?? 0;
        push(content.slice(index, start));
        index = start + match[0].length;
        const [, wrapped, bare, user, role, channel, emoji, time, style] = match;
        if (wrapped) {
            tokens.push({ kind: "link", url: wrapped });
        } else if (bare) {
            const { url, rest } = trimUrl(bare);
            if (url) tokens.push({ kind: "link", url });
            push(rest);
        } else if (user) {
            tokens.push({ kind: "user", id: user });
        } else if (role) {
            tokens.push({ kind: "role", id: role });
        } else if (channel) {
            tokens.push({ kind: "channel", id: channel });
        } else if (emoji) {
            tokens.push({ kind: "emoji", name: emoji });
        } else if (time) {
            tokens.push({ kind: "time", at: Number(time) * 1000, style: style ?? null });
        }
    }
    push(content.slice(index));
    return tokens;
}

export type DiscordNode =
    | DiscordToken
    | { kind: "bold" | "italic" | "underline" | "strike"; children: DiscordNode[] }
    | { kind: "heading"; level: number; children: DiscordNode[] }
    | { kind: "quote"; children: DiscordNode[] }
    | { kind: "code"; text: string }
    | { kind: "codeblock"; text: string }
    | { kind: "masked"; url: string; host: string; children: DiscordNode[] }
    | { kind: "list"; items: { depth: number; children: DiscordNode[] }[] };

const BLOCK =
    /```(?:[\w+#.-]+\n)?(?<codeblock>[\s\S]+?)```\n?|^(?<hashes>#{1,3})[ \t]+(?!.*```)(?<heading>\S.*)(?:\n|$)|(?<quote>(?:^> (?!.*```).*(?:\n|$))+)|(?:^[ \t]*[-*][ \t]+(?!.*```)\S.*(?:\n|$))+/gm;
const LIST_ITEM = /^([ \t]*)[-*][ \t]+(.*)$/;

// Underscores next to a word, or inside a path or file name, are part of the name.
const BEFORE_UNDERSCORE = String.raw`(?<![\p{L}\p{N}_/\\.])`;
const AFTER_UNDERSCORE = String.raw`(?![./\\]?[\p{L}\p{N}_])`;

const FORMAT = new RegExp(
    [
        String.raw`\\(?<escaped>[\\*_~\x60|[\]<>])`,
        String.raw`(?<!\x60)(?<ticks>\x60+)(?!\x60)(?<code>[\s\S]*?[^\x60])\k<ticks>(?!\x60)`,
        String.raw`\[(?<label>(?:\\.|[^[\]\\\n])+)\]\(<?(?<url>https?://(?:[^\s<>()]|\([^\s<>()]*\))+)>?(?:[ ]+"[^"\n]*")?\)`,
        String.raw`\*\*(?=\S)(?<bold>[\s\S]*?\S)\*\*(?!\*)`,
        String.raw`\*(?=[^\s*])(?<star>(?:\*\*|[^*])*?(?:\*\*|[^\s*]))\*(?!\*)`,
        String.raw`${BEFORE_UNDERSCORE}__(?=\S)(?<underline>[\s\S]*?\S)__${AFTER_UNDERSCORE}`,
        String.raw`${BEFORE_UNDERSCORE}_(?=[^\s_])(?<under>[\s\S]*?\S)_${AFTER_UNDERSCORE}`,
        String.raw`~~(?=\S)(?<strike>[\s\S]*?\S)~~`,
        TOKEN.source,
    ].join("|"),
    "gu",
);

const MAX_NESTING = 6;

function hostOf(url: string): string | null {
    try {
        return new URL(url).hostname;
    } catch {
        return null;
    }
}

function pushNode(nodes: DiscordNode[], node: DiscordNode) {
    const previous = nodes.at(-1);
    if (node.kind !== "text") nodes.push(node);
    else if (previous?.kind === "text") previous.text += node.text;
    else if (node.text) nodes.push(node);
}

function parseInline(content: string, links = true, nesting = 0): DiscordNode[] {
    const nodes: DiscordNode[] = [];
    if (nesting > MAX_NESTING) return [{ kind: "text", text: content }];
    const nested = (text: string, inLink = !links) => parseInline(text, !inLink, nesting + 1);
    let index = 0;
    for (const match of content.matchAll(FORMAT)) {
        pushNode(nodes, { kind: "text", text: content.slice(index, match.index) });
        index = match.index + match[0].length;
        const { escaped, code, label, url, bold, star, underline, under, strike } = match.groups!;
        const italic = star ?? under;
        const host = url ? hostOf(url) : null;
        if (escaped) pushNode(nodes, { kind: "text", text: escaped });
        else if (code) nodes.push({ kind: "code", text: code });
        else if (label) {
            if (host) nodes.push({ kind: "masked", url, host, children: nested(label, true) });
            else pushNode(nodes, { kind: "text", text: match[0] });
        } else if (bold) nodes.push({ kind: "bold", children: nested(bold) });
        else if (italic) nodes.push({ kind: "italic", children: nested(italic) });
        else if (underline) nodes.push({ kind: "underline", children: nested(underline) });
        else if (strike) nodes.push({ kind: "strike", children: nested(strike) });
        else {
            for (const token of tokenize(match[0])) {
                pushNode(nodes, token.kind === "link" && !links ? { kind: "text", text: token.url } : token);
            }
        }
    }
    pushNode(nodes, { kind: "text", text: content.slice(index) });
    return nodes;
}

function parseBlocks(content: string, quotes = true): DiscordNode[] {
    const nodes: DiscordNode[] = [];
    let index = 0;
    for (const match of content.matchAll(BLOCK)) {
        const { codeblock, hashes, heading, quote } = match.groups!;
        nodes.push(...parseInline(content.slice(index, match.index)));
        index = match.index + match[0].length;
        if (codeblock !== undefined) {
            nodes.push({ kind: "codeblock", text: codeblock.replace(/^\n+/, "").trimEnd() });
            continue;
        }
        if (heading) {
            nodes.push({ kind: "heading", level: hashes.length, children: parseInline(heading.trimEnd()) });
            continue;
        }
        if (quote) {
            if (quotes) nodes.push({ kind: "quote", children: parseBlocks(quote.replace(/^> /gm, "").replace(/\n$/, ""), false) });
            else nodes.push(...parseInline(quote));
            continue;
        }
        const items = match[0].trimEnd().split("\n").map((line) => {
            const [, indent, text] = LIST_ITEM.exec(line)!;
            return { depth: Math.min(4, Math.floor(indent.replaceAll("\t", "  ").length / 2)), children: parseInline(text) };
        });
        nodes.push({ kind: "list", items });
    }
    nodes.push(...parseInline(content.slice(index)));
    return nodes;
}

export function parseDiscordMarkdown(source: string): DiscordNode[] {
    return parseBlocks(source.replace(/\r\n?/g, "\n"));
}

export function discordLinks(nodes: DiscordNode[]): string[] {
    return nodes.flatMap((node) => {
        if (node.kind === "link") return [node.url];
        if (node.kind === "list") return node.items.flatMap((item) => discordLinks(item.children));
        return "children" in node ? discordLinks(node.children) : [];
    });
}

export function discordMedia(url: string): DiscordMedia | null {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }
    if (parsed.protocol !== "https:" || !MEDIA_HOSTS.has(parsed.hostname)) return null;
    let name = parsed.pathname.split("/").at(-1) ?? "";
    try {
        name = decodeURIComponent(name);
    } catch {
        // A malformed escape stays as written.
    }
    if (IMAGE_FILE.test(parsed.pathname)) return { kind: "image", url: parsed.href, name: name || "image" };
    if (VIDEO_FILE.test(parsed.pathname)) return { kind: "video", url: parsed.href, name: name || "video" };
    return null;
}

/** Discord signs file links with their end time, in hex seconds. */
export function discordLinkExpired(url: string, now = Date.now()): boolean {
    const end = parseInt(new URL(url).searchParams.get("ex") ?? "", 16);
    return end * 1000 <= now;
}

export function formatDiscordTime(at: number, style: string | null): string {
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return "a date";
    if (style === "t") return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    if (style === "T") return date.toLocaleTimeString();
    if (style === "d") return date.toLocaleDateString();
    if (style === "D") return date.toLocaleDateString(undefined, { dateStyle: "long" });
    return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export interface MentionNames {
    users?: Map<string, string>;
}

export function tokenText(token: DiscordToken, names: MentionNames = {}): string {
    switch (token.kind) {
        case "text":
            return token.text;
        case "link":
            return token.url;
        case "user":
            return `@${names.users?.get(token.id) ?? "user"}`;
        case "role":
            return "@role";
        case "channel":
            return "#channel";
        case "emoji":
            return `:${token.name}:`;
        case "time":
            return formatDiscordTime(token.at, token.style);
    }
}

export function plainDiscordText(content: string, names: MentionNames = {}): string {
    return tokenize(content)
        .map((token) => tokenText(token, names))
        .join("");
}

export function ticketTitle(ticket: { subject: string | null | undefined; number: number }, names: MentionNames = {}): { text: string; fallback: boolean } {
    const subject = (ticket.subject ?? "").trim();
    const meaningful = tokenize(subject).some((token) => token.kind === "text" && /[\p{L}\p{N}]/u.test(token.text));
    if (!meaningful) return { text: `Ticket #${ticket.number}`, fallback: true };
    return { text: plainDiscordText(subject, names).replace(/\s+/g, " ").trim(), fallback: false };
}
