import { useState, type ReactNode } from "react";
import { Image as ImageIcon, Square, SquareCheck } from "lucide-react";
import { cn } from "@/lib/utils";

type Block =
    | { kind: "p"; text: string }
    | { kind: "h"; level: number; text: string }
    | { kind: "code"; lang: string; text: string }
    | { kind: "quote"; children: Block[] }
    | { kind: "list"; ordered: boolean; start: number; items: { task: boolean | null; children: Block[] }[] }
    | { kind: "hr" };

const FENCE = /^( {0,3})(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}> ?/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])(?:([ \t]+)(.*))?$/;
const SETEXT_1 = /^ {0,3}=+[ \t]*$/;
const SETEXT_2 = /^ {0,3}-+[ \t]*$/;
const TASK = /^\[([ xX])\][ \t]+/;

const isBlank = (line: string) => line.trim() === "";
const indentOf = (line: string) => line.length - line.trimStart().length;

function startsBlock(line: string): boolean {
    return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line);
}

function parseList(lines: string[], from: number): { block: Block; next: number } {
    const first = ITEM.exec(lines[from])!;
    const ordered = /\d/.test(first[2]);
    const start = ordered ? parseInt(first[2], 10) : 1;
    const items: { task: boolean | null; children: Block[] }[] = [];
    let index = from;
    while (index < lines.length) {
        const match = ITEM.exec(lines[index]);
        if (!match || /\d/.test(match[2]) !== ordered) break;
        const spaces = match[3]?.length ?? 1;
        const width = match[1].length + match[2].length + (spaces > 4 ? 1 : spaces);
        const body = [spaces > 4 ? `${" ".repeat(spaces - 1)}${match[4] ?? ""}` : (match[4] ?? "")];
        index += 1;
        while (index < lines.length) {
            const line = lines[index];
            if (isBlank(line)) {
                const after = lines.slice(index + 1).find((candidate) => !isBlank(candidate));
                if (after !== undefined && indentOf(after) >= width) {
                    body.push("");
                    index += 1;
                    continue;
                }
                break;
            }
            if (indentOf(line) >= width) {
                body.push(line.slice(width));
                index += 1;
                continue;
            }
            if (startsBlock(line) || isBlank(lines[index - 1])) break;
            body.push(line.trim());
            index += 1;
        }
        let task: boolean | null = null;
        const taskMatch = TASK.exec(body[0]);
        if (taskMatch) {
            task = taskMatch[1] !== " ";
            body[0] = body[0].slice(taskMatch[0].length);
        }
        items.push({ task, children: parseBlocks(body) });
        while (index < lines.length && isBlank(lines[index])) {
            const after = lines.slice(index + 1).find((candidate) => !isBlank(candidate));
            const again = after !== undefined ? ITEM.exec(after) : null;
            if (!again || /\d/.test(again[2]) !== ordered) break;
            index += 1;
        }
    }
    return { block: { kind: "list", ordered, start, items }, next: index };
}

function parseBlocks(lines: string[]): Block[] {
    const blocks: Block[] = [];
    let index = 0;
    while (index < lines.length) {
        const line = lines[index];
        if (isBlank(line)) {
            index += 1;
            continue;
        }
        const fence = FENCE.exec(line);
        if (fence) {
            const marker = fence[2];
            const indent = fence[1].length;
            const body: string[] = [];
            index += 1;
            while (index < lines.length) {
                const closing = lines[index].trim();
                if (/^(`{3,}|~{3,})$/.test(closing) && closing[0] === marker[0] && closing.length >= marker.length) {
                    index += 1;
                    break;
                }
                const current = lines[index];
                body.push(current.slice(Math.min(indent, indentOf(current))));
                index += 1;
            }
            blocks.push({ kind: "code", lang: fence[3], text: body.join("\n") });
            continue;
        }
        if (indentOf(line) >= 4) {
            const body: string[] = [];
            while (index < lines.length && (indentOf(lines[index]) >= 4 || isBlank(lines[index]))) {
                body.push(lines[index].slice(4));
                index += 1;
            }
            while (body.length && isBlank(body[body.length - 1])) body.pop();
            blocks.push({ kind: "code", lang: "", text: body.join("\n") });
            continue;
        }
        const heading = HEADING.exec(line);
        if (heading) {
            blocks.push({ kind: "h", level: heading[1].length, text: heading[2] ?? "" });
            index += 1;
            continue;
        }
        if (RULE.test(line)) {
            blocks.push({ kind: "hr" });
            index += 1;
            continue;
        }
        if (QUOTE.test(line)) {
            const body: string[] = [];
            while (index < lines.length && QUOTE.test(lines[index])) {
                body.push(lines[index].replace(QUOTE, ""));
                index += 1;
            }
            blocks.push({ kind: "quote", children: parseBlocks(body) });
            continue;
        }
        if (ITEM.test(line)) {
            const { block, next } = parseList(lines, index);
            blocks.push(block);
            index = next;
            continue;
        }
        const body: string[] = [line.trim()];
        index += 1;
        let level = 0;
        while (index < lines.length) {
            const current = lines[index];
            if (isBlank(current)) break;
            if (SETEXT_1.test(current)) {
                level = 1;
                index += 1;
                break;
            }
            if (SETEXT_2.test(current)) {
                level = 2;
                index += 1;
                break;
            }
            if (startsBlock(current)) break;
            body.push(current.trim());
            index += 1;
        }
        blocks.push(level ? { kind: "h", level, text: body.join(" ") } : { kind: "p", text: body.join("\n") });
    }
    return blocks;
}

function safeUrl(raw: string): string | null {
    const url = raw.trim();
    try {
        const parsed = new URL(url);
        if (parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "mailto:") return parsed.href;
    } catch {
        return null;
    }
    return null;
}

function findClose(text: string, from: number, open: string, close: string): number {
    let depth = 0;
    for (let index = from; index < text.length; index += 1) {
        const char = text[index];
        if (char === "\\") {
            index += 1;
            continue;
        }
        if (char === open) depth += 1;
        else if (char === close) {
            depth -= 1;
            if (depth === 0) return index;
        }
    }
    return -1;
}

function destination(text: string, from: number): { url: string; end: number } | null {
    if (text[from] !== "(") return null;
    const end = findClose(text, from, "(", ")");
    if (end < 0) return null;
    let inner = text.slice(from + 1, end).trim();
    if (inner.startsWith("<")) {
        const close = inner.indexOf(">");
        inner = close > 0 ? inner.slice(1, close) : inner;
    } else {
        inner = inner.split(/\s+/)[0] ?? "";
    }
    return { url: inner, end };
}

const PUNCT = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;
const BARE = /^https?:\/\/[^\s<]+/;
const WORD = /[\p{L}\p{N}]/u;

function Inline({ text, links = true }: { text: string; links?: boolean }) {
    return <>{inline(text, links)}</>;
}

function inline(text: string, links: boolean): ReactNode[] {
    const out: ReactNode[] = [];
    let buffer = "";
    let key = 0;
    const flush = () => {
        if (buffer) out.push(buffer);
        buffer = "";
    };
    const push = (node: ReactNode) => {
        flush();
        out.push(<span key={key++} className="contents">{node}</span>);
    };

    let index = 0;
    while (index < text.length) {
        const char = text[index];
        const rest = text.slice(index);

        if (char === "\\" && index + 1 < text.length) {
            const next = text[index + 1];
            if (next === "\n") {
                push(<br />);
                index += 2;
                continue;
            }
            if (PUNCT.test(next)) {
                buffer += next;
                index += 2;
                continue;
            }
        }

        if (char === "\n") {
            buffer = buffer.replace(/ +$/, "");
            push(<br />);
            index += 1;
            continue;
        }

        if (char === "`") {
            const run = /^`+/.exec(rest)![0];
            const close = text.indexOf(run, index + run.length);
            if (close > 0 && text[close + run.length] !== "`") {
                const code = text.slice(index + run.length, close).replace(/\n/g, " ");
                const trimmed = /^ .* $/.test(code) && code.trim() ? code.slice(1, -1) : code;
                push(<code className="rounded-[4px] bg-muted px-1 py-px font-mono text-[12px]">{trimmed}</code>);
                index = close + run.length;
                continue;
            }
            buffer += run;
            index += run.length;
            continue;
        }

        if (char === "!" && text[index + 1] === "[") {
            const close = findClose(text, index + 1, "[", "]");
            const target = close > 0 ? destination(text, close + 1) : null;
            if (target) {
                const alt = text.slice(index + 2, close);
                const url = safeUrl(target.url);
                push(url ? <LazyImage src={url} alt={alt} /> : <span>{text.slice(index, target.end + 1)}</span>);
                index = target.end + 1;
                continue;
            }
        }

        if (char === "[" && links) {
            const close = findClose(text, index, "[", "]");
            const target = close > 0 ? destination(text, close + 1) : null;
            if (target) {
                const label = text.slice(index + 1, close);
                const url = safeUrl(target.url);
                push(
                    url ? (
                        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="text-primary hover:underline">
                            <Inline text={label} links={false} />
                        </a>
                    ) : (
                        <Inline text={label} links={false} />
                    ),
                );
                index = target.end + 1;
                continue;
            }
        }

        if (char === "<" && links) {
            const auto = /^<(https?:\/\/[^\s<>]+)>/.exec(rest);
            const url = auto ? safeUrl(auto[1]) : null;
            if (auto && url) {
                push(
                    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-primary hover:underline">
                        {auto[1]}
                    </a>,
                );
                index += auto[0].length;
                continue;
            }
        }

        if ((char === "h" || char === "H") && links && !WORD.test(text[index - 1] ?? " ")) {
            const bare = BARE.exec(rest);
            if (bare) {
                let raw = bare[0].replace(/[.,;:!?'"*_~]+$/, "");
                while (raw.endsWith(")") && (raw.match(/\(/g)?.length ?? 0) < (raw.match(/\)/g)?.length ?? 0)) raw = raw.slice(0, -1);
                const url = safeUrl(raw);
                if (url) {
                    push(
                        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-primary hover:underline">
                            {raw}
                        </a>,
                    );
                    index += raw.length;
                    continue;
                }
            }
        }

        if (char === "~" && text[index + 1] === "~") {
            const close = text.indexOf("~~", index + 2);
            if (close > index + 2) {
                push(
                    <del>
                        <Inline text={text.slice(index + 2, close)} links={links} />
                    </del>,
                );
                index = close + 2;
                continue;
            }
        }

        if (char === "*" || char === "_") {
            const double = text[index + 1] === char;
            const marker = double ? char + char : char;
            const before = text[index - 1] ?? " ";
            const after = text[index + marker.length] ?? " ";
            const opens = after.trim() !== "" && !(char === "_" && WORD.test(before));
            if (opens) {
                let close = index + marker.length;
                let found = -1;
                while (close < text.length) {
                    close = text.indexOf(marker, close);
                    if (close < 0) break;
                    const prev = text[close - 1];
                    const next = text[close + marker.length] ?? " ";
                    const single = double || text[close + 1] !== char;
                    if (prev.trim() !== "" && prev !== "\\" && single && !(char === "_" && WORD.test(next))) {
                        found = close;
                        break;
                    }
                    close += marker.length;
                }
                if (found > index + marker.length) {
                    const inner = <Inline text={text.slice(index + marker.length, found)} links={links} />;
                    push(double ? <strong className="font-semibold">{inner}</strong> : <em>{inner}</em>);
                    index = found + marker.length;
                    continue;
                }
            }
            buffer += marker;
            index += marker.length;
            continue;
        }

        buffer += char;
        index += 1;
    }
    flush();
    return out;
}

function LazyImage({ src, alt }: { src: string; alt: string }) {
    const [shown, setShown] = useState(false);
    if (shown) {
        return (
            <a href={src} target="_blank" rel="noopener noreferrer nofollow" className="my-1 block w-fit max-w-full">
                <img src={src} alt={alt} referrerPolicy="no-referrer" className="block max-h-[360px] max-w-full rounded-md border" />
            </a>
        );
    }
    return (
        <button
            type="button"
            onClick={() => setShown(true)}
            title={src}
            className="my-0.5 inline-flex h-[22px] max-w-full items-center gap-[5px] rounded-[6px] border px-2 align-middle text-xs text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&>svg]:size-3 [&>svg]:shrink-0 [&>svg]:text-muted-foreground"
        >
            <ImageIcon />
            <span className="truncate">{alt.trim() ? `Show image: ${alt.trim()}` : "Show image"}</span>
        </button>
    );
}

const HEADING_CLASSES = ["", "text-base font-semibold", "text-[15px] font-semibold", "text-sm font-semibold", "text-[13px] font-semibold", "text-[13px] font-semibold", "text-xs font-semibold text-muted-foreground"];

function Blocks({ blocks, tight }: { blocks: Block[]; tight?: boolean }) {
    return (
        <>
            {blocks.map((block, index) => {
                switch (block.kind) {
                    case "p":
                        return tight ? (
                            <span key={index} className="block">
                                <Inline text={block.text} />
                            </span>
                        ) : (
                            <p key={index}>
                                <Inline text={block.text} />
                            </p>
                        );
                    case "h":
                        return (
                            <div key={index} role="heading" aria-level={Math.min(6, block.level + 2)} className={cn("pt-1 leading-6", HEADING_CLASSES[block.level])}>
                                <Inline text={block.text} />
                            </div>
                        );
                    case "code":
                        return (
                            <pre
                                key={index}
                                data-lang={block.lang || undefined}
                                className="max-h-[320px] overflow-auto rounded bg-muted px-2.5 py-2 font-mono text-[11.5px] leading-[17px] whitespace-pre"
                            >
                                {block.text}
                            </pre>
                        );
                    case "quote":
                        return (
                            <blockquote key={index} className="flex flex-col gap-2 border-l-2 pl-3 text-muted-foreground">
                                <Blocks blocks={block.children} />
                            </blockquote>
                        );
                    case "hr":
                        return <hr key={index} className="border-border" />;
                    case "list": {
                        const items = block.items.map((item, itemIndex) => {
                            const single = item.children.length <= 1;
                            return (
                                <li key={itemIndex} className={cn(item.task !== null && "flex list-none items-start gap-1.5 [&>svg]:mt-[3px] [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-muted-foreground")}>
                                    {item.task === true && <SquareCheck aria-label="Done" />}
                                    {item.task === false && <Square aria-label="Not done" />}
                                    <div className={cn("flex min-w-0 flex-col", single ? "gap-0" : "gap-2")}>
                                        <Blocks blocks={item.children} tight={single} />
                                    </div>
                                </li>
                            );
                        });
                        const classes = cn("flex flex-col gap-1 pl-5", block.items.every((item) => item.task !== null) && "pl-0.5");
                        return block.ordered ? (
                            <ol key={index} start={block.start} className={cn("list-decimal", classes)}>
                                {items}
                            </ol>
                        ) : (
                            <ul key={index} className={cn("list-disc", classes)}>
                                {items}
                            </ul>
                        );
                    }
                }
            })}
        </>
    );
}

function parseMarkdown(source: string): Block[] {
    return parseBlocks(source.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"));
}

export function Markdown({ source, className }: { source: string; className?: string }) {
    const blocks = parseMarkdown(source);
    return (
        <div className={cn("flex min-w-0 flex-col gap-2.5 text-[13px] leading-5 break-words", className)}>
            <Blocks blocks={blocks} />
        </div>
    );
}
