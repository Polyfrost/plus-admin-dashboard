import { Fragment, useRef, useState, type ReactNode } from "react";
import { Braces, ChevronDown, Link2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LAUNCHER_LABELS, OS_LABELS, type Launcher, type Os } from "@/components/support/tools/template";

interface Section {
    tag: string;
    text: string;
}

type Segment = { kind: "text"; text: string } | { kind: "block"; intro: string; sections: Section[] };

const BLOCK = /\{\{\s*os\s*\}\}([\s\S]*?)\{\{\s*\/os\s*\}\}/g;
const VARIANT = /\{\{\s*((?:windows|macos|linux|oneclient|vanilla)(?:\s+(?:windows|macos|linux|oneclient|vanilla))?)\s*\}\}/g;

function parseBlock(inner: string): { intro: string; sections: Section[] } {
    const sections: Section[] = [];
    let intro = "";
    let last = 0;
    let current: Section | null = null;
    for (const match of inner.matchAll(VARIANT)) {
        const text = inner.slice(last, match.index);
        if (current) current.text = text;
        else intro = text;
        current = { tag: match[1].replace(/\s+/g, " "), text: "" };
        sections.push(current);
        last = (match.index ?? 0) + match[0].length;
    }
    const rest = inner.slice(last);
    if (current) current.text = rest;
    else intro = rest;
    return { intro, sections };
}

export function parseSegments(body: string): Segment[] {
    const out: Segment[] = [];
    let last = 0;
    for (const match of body.matchAll(BLOCK)) {
        out.push({ kind: "text", text: body.slice(last, match.index) });
        out.push({ kind: "block", ...parseBlock(match[1]) });
        last = (match.index ?? 0) + match[0].length;
    }
    out.push({ kind: "text", text: body.slice(last) });
    return out;
}

function serialize(segments: Segment[]): string {
    return segments
        .map((segment) =>
            segment.kind === "text"
                ? segment.text
                : `{{os}}${segment.intro}${segment.sections.map((section) => `{{${section.tag}}}${section.text}`).join("")}{{/os}}`,
        )
        .join("");
}

function sectionLabel(tag: string): string {
    return tag
        .split(" ")
        .map((word) => OS_LABELS[word as Os] ?? LAUNCHER_LABELS[word as Launcher] ?? word)
        .join(" · ");
}

function Highlighted({ text, marks }: { text: string; marks: string[] }) {
    const words = marks.filter(Boolean).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const sentence = words.length ? `|(?:[^.!?\\s{}*][^.!?\\n{}*]*)?\\b(?:${words.join("|")})\\b[^.!?\\n{}*]*[.!?]?` : "";
    const pattern = new RegExp(`(\\{\\{[^{}]*\\}\\}|\\*\\*${sentence})`, "g");
    const parts = text.split(pattern);
    return (
        <>
            {parts.map((part, index) =>
                index % 2 === 1 ? (
                    part === "**" ? (
                        <span key={index} className="text-muted-foreground/50">
                            {part}
                        </span>
                    ) : part.startsWith("{{") ? (
                        <span key={index} className="relative inline-block rounded-[4px] bg-primary/15 text-primary shadow-[0_0_0_2px_color-mix(in_oklab,var(--primary)_15%,transparent)]">
                            <span className="invisible">{part}</span>
                            <span aria-hidden className="absolute inset-0 overflow-hidden text-center font-mono text-xs whitespace-nowrap">
                                {part}
                            </span>
                        </span>
                    ) : (
                        <span key={index} className="rounded-[3px] bg-amber-500/30">
                            {part}
                        </span>
                    )
                ) : (
                    <Fragment key={index}>{part}</Fragment>
                ),
            )}
            {"​"}
        </>
    );
}

function Area({
    value,
    onChange,
    onFocus,
    disabled,
    marks,
    label,
    placeholder,
}: {
    value: string;
    onChange: (next: string) => void;
    onFocus: (element: HTMLTextAreaElement) => void;
    disabled: boolean;
    marks: string[];
    label: string;
    placeholder?: string;
}) {
    const shared = "col-start-1 row-start-1 m-0 min-h-[21px] w-full p-0 font-sans text-sm leading-[21px] break-words whitespace-pre-wrap";
    return (
        <div className="grid">
            <div aria-hidden className={cn(shared, "pointer-events-none text-foreground")}>
                {value ? <Highlighted text={value} marks={marks} /> : <span className="text-muted-foreground">{placeholder ?? "​"}</span>}
            </div>
            <textarea
                aria-label={label}
                value={value}
                disabled={disabled}
                spellCheck
                rows={1}
                onFocus={(event) => onFocus(event.currentTarget)}
                onSelect={(event) => onFocus(event.currentTarget)}
                onChange={(event) => onChange(event.target.value)}
                className={cn(shared, "resize-none overflow-hidden border-0 bg-transparent text-transparent caret-foreground outline-none selection:bg-primary/30 disabled:cursor-not-allowed")}
            />
        </div>
    );
}

type Target = { segment: number; section: number | null; element: HTMLTextAreaElement };

export function ReplyEditor({
    value,
    onChange,
    disabled,
    marks = [],
    invalid,
}: {
    value: string;
    onChange: (next: string) => void;
    disabled: boolean;
    marks?: string[];
    invalid?: boolean;
}) {
    const segments = parseSegments(value);
    const [tabs, setTabs] = useState<Record<number, number>>({});
    const [menuOpen, setMenuOpen] = useState(false);
    const target = useRef<Target | null>(null);

    const update = (index: number, next: Segment) => onChange(serialize(segments.map((segment, other) => (other === index ? next : segment))));

    const focusAt = (position: number) =>
        requestAnimationFrame(() => {
            const element = target.current?.element;
            if (!element) return;
            element.focus();
            element.setSelectionRange(position, position);
        });

    const insertText = (text: string) => {
        const where = target.current;
        if (!where) {
            const last = segments.length - 1;
            const segment = segments[last] as { kind: "text"; text: string };
            update(last, { kind: "text", text: segment.text + text });
            return;
        }
        const start = where.element.selectionStart;
        const end = where.element.selectionEnd;
        const segment = segments[where.segment];
        if (segment.kind === "text") {
            update(where.segment, { kind: "text", text: segment.text.slice(0, start) + text + segment.text.slice(end) });
        } else if (where.section === null) {
            update(where.segment, { ...segment, intro: segment.intro.slice(0, start) + text + segment.intro.slice(end) });
        } else {
            const sections = segment.sections.map((section, index) =>
                index === where.section ? { ...section, text: section.text.slice(0, start) + text + section.text.slice(end) } : section,
            );
            update(where.segment, { ...segment, sections });
        }
        focusAt(start + text.length);
    };

    const insertBlock = () => {
        const where = target.current;
        const index = where && segments[where.segment].kind === "text" ? where.segment : segments.length - 1;
        const segment = segments[index] as { kind: "text"; text: string };
        const at = where && where.segment === index ? where.element.selectionStart : segment.text.length;
        const block: Segment = {
            kind: "block",
            intro: "",
            sections: [
                { tag: "windows", text: "" },
                { tag: "macos", text: "" },
                { tag: "linux", text: "" },
            ],
        };
        const next = [
            ...segments.slice(0, index),
            { kind: "text" as const, text: segment.text.slice(0, at) },
            block,
            { kind: "text" as const, text: segment.text.slice(at) },
            ...segments.slice(index + 1),
        ];
        onChange(serialize(next));
    };

    const removeBlock = (index: number) => {
        const before = segments[index - 1] as { kind: "text"; text: string };
        const after = segments[index + 1] as { kind: "text"; text: string };
        const next = [...segments.slice(0, index - 1), { kind: "text" as const, text: before.text + after.text }, ...segments.slice(index + 2)];
        onChange(serialize(next));
    };

    const inBlock = target.current !== null && segments[target.current.segment]?.kind === "block";

    return (
        <div
            className={cn(
                "rounded-lg border border-input px-2.5 py-2 transition-[color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
                menuOpen && "border-ring ring-3 ring-ring/50",
                invalid && "border-destructive",
                disabled && "opacity-60",
            )}
        >
            <div className="-mx-1.5 -mt-1 mb-1.5 flex items-center gap-0.5 border-b pb-1.5">
                <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Insert a link"
                    disabled={disabled}
                    onClick={() => insertText("[text](https://)")}
                >
                    <Link2 className="size-4" />
                </Button>
                <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="xs" disabled={disabled} className="data-[state=open]:bg-muted">
                            <Braces />
                            Insert
                            <ChevronDown />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-[380px] max-w-[calc(100vw-2rem)]">
                        <DropdownMenuLabel>Placeholders</DropdownMenuLabel>
                        <InsertItem token="{{player}}" hint="Player's display name" onSelect={() => insertText("{{player}}")} />
                        <InsertItem token="{{ticket}}" hint="Ticket number, e.g. #4821" onSelect={() => insertText("{{ticket}}")} />
                        <InsertItem
                            token="{{os}}"
                            hint="Block with Windows, macOS and Linux versions"
                            disabled={inBlock}
                            onSelect={insertBlock}
                        />
                    </DropdownMenuContent>
                </DropdownMenu>
                <span className="ml-auto text-xs text-muted-foreground">Markdown subset</span>
            </div>
            {segments.map((segment, index) =>
                segment.kind === "text" ? (
                    <Area
                        key={index}
                        label={index === 0 ? "Reply" : "Reply, continued"}
                        value={segment.text}
                        disabled={disabled}
                        marks={marks}
                        placeholder={index === 0 && segments.length === 1 ? "Write the reply" : undefined}
                        onFocus={(element) => (target.current = { segment: index, section: null, element })}
                        onChange={(text) => update(index, { kind: "text", text })}
                    />
                ) : (
                    <OsBlock
                        key={index}
                        segment={segment}
                        tab={Math.min(tabs[index] ?? 0, Math.max(0, segment.sections.length - 1))}
                        onTab={(tab) => setTabs((current) => ({ ...current, [index]: tab }))}
                        disabled={disabled}
                        marks={marks}
                        onFocus={(section, element) => (target.current = { segment: index, section, element })}
                        onChange={(next) => update(index, next)}
                        onRemove={() => removeBlock(index)}
                    />
                ),
            )}
        </div>
    );
}

function InsertItem({ token, hint, onSelect, disabled }: { token: string; hint: string; onSelect: () => void; disabled?: boolean }) {
    return (
        <DropdownMenuItem onSelect={onSelect} disabled={disabled} className="min-h-7 justify-between gap-4">
            <code className="rounded-[4px] bg-primary/15 px-1 font-mono text-xs text-primary">{token}</code>
            <span className="text-xs text-muted-foreground">{hint}</span>
        </DropdownMenuItem>
    );
}

function OsBlock({
    segment,
    tab,
    onTab,
    disabled,
    marks,
    onFocus,
    onChange,
    onRemove,
}: {
    segment: Extract<Segment, { kind: "block" }>;
    tab: number;
    onTab: (tab: number) => void;
    disabled: boolean;
    marks: string[];
    onFocus: (section: number | null, element: HTMLTextAreaElement) => void;
    onChange: (next: Segment) => void;
    onRemove: () => void;
}) {
    const section = segment.sections[tab];
    let body: ReactNode = null;
    if (section) {
        body = (
            <Area
                key={tab}
                label={`${sectionLabel(section.tag)} version`}
                value={section.text}
                disabled={disabled}
                marks={marks}
                onFocus={(element) => onFocus(tab, element)}
                onChange={(text) =>
                    onChange({ ...segment, sections: segment.sections.map((item, index) => (index === tab ? { ...item, text } : item)) })
                }
            />
        );
    }
    return (
        <div className="group/block my-1.5 rounded-lg border border-dashed border-primary/45 bg-primary/5 px-2.5 py-2">
            <div role="tablist" aria-label="Versions" className="-mx-2.5 -mt-2 mb-2 flex items-center border-b px-1.5">
                {segment.sections.map((item, index) => (
                    <button
                        key={`${item.tag}-${index}`}
                        type="button"
                        role="tab"
                        aria-selected={index === tab}
                        onClick={() => onTab(index)}
                        className={cn(
                            "-mb-px border-b-2 px-2 py-1.5 text-xs font-medium",
                            index === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {sectionLabel(item.tag)}
                    </button>
                ))}
                <span className="ml-auto flex items-center gap-1.5 pr-1 text-xs text-muted-foreground">
                    <Braces className="size-3" />
                    {"{{os}} block"}
                    {!disabled && (
                        <button type="button" aria-label="Remove the {{os}} block" className="rounded-sm opacity-0 hover:text-foreground focus-visible:opacity-100 group-focus-within/block:opacity-100 group-hover/block:opacity-100" onClick={onRemove}>
                            <X className="size-3" />
                        </button>
                    )}
                </span>
            </div>
            {segment.intro.trim() && (
                <Area
                    label="Text before the versions"
                    value={segment.intro}
                    disabled={disabled}
                    marks={marks}
                    onFocus={(element) => onFocus(null, element)}
                    onChange={(intro) => onChange({ ...segment, intro })}
                />
            )}
            {body}
        </div>
    );
}
