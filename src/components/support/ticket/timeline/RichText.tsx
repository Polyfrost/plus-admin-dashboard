import { useMemo, useState, type ReactNode } from "react";
import { ExternalLink, ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";
import {
    discordLinkExpired,
    discordLinks,
    discordMedia,
    formatDiscordTime,
    parseDiscordMarkdown,
    type DiscordMedia,
    type DiscordNode,
    type MentionNames,
} from "@/lib/support/discord-text";
import type { StaffAttachment } from "@/lib/support/types";

const LINK_REL = "noopener noreferrer";

function Mention({ children, onDark }: { children: ReactNode; onDark: boolean }) {
    return (
        <span
            className={cn(
                "rounded-[4px] px-[3px] font-medium whitespace-nowrap",
                onDark ? "bg-primary-foreground/20 text-primary-foreground" : "bg-primary/12 text-primary",
            )}
        >
            {children}
        </span>
    );
}

export const LINK_TEXT = "text-sky-700 dark:text-sky-400";
const LINK_ON_DARK = "text-sky-300 dark:text-sky-950";

export function useDiscordNodes(content: string): DiscordNode[] {
    return useMemo(() => parseDiscordMarkdown(content), [content]);
}

interface NodeProps {
    names?: MentionNames;
    onDark?: boolean;
    /** Highlights plain @name text, which is how staff mention each other in notes. */
    staffMentions?: boolean;
}

export function RichText({ content, ...props }: NodeProps & { content: string }) {
    return <Nodes nodes={useDiscordNodes(content)} {...props} />;
}

function withStaffMentions(text: string): ReactNode {
    const parts = text.split(/(@[A-Za-z0-9_]{2,32})/g);
    if (parts.length === 1) return text;
    return parts.map((part, index) =>
        index % 2 === 1 ? (
            <Mention key={index} onDark={false}>
                {part}
            </Mention>
        ) : (
            part
        ),
    );
}

export function Nodes({ nodes, names, onDark = false, staffMentions = false }: NodeProps & { nodes: DiscordNode[] }) {
    const inner = (children: DiscordNode[]) => <Nodes nodes={children} names={names} onDark={onDark} staffMentions={staffMentions} />;
    const link = cn("break-words underline underline-offset-2 hover:opacity-80", onDark ? LINK_ON_DARK : LINK_TEXT);
    const code = onDark ? "bg-primary-foreground/20 dark:bg-black/20" : "bg-foreground/10";
    return (
        <>
            {nodes.map((node, index) => {
                switch (node.kind) {
                    case "text":
                        return staffMentions ? withStaffMentions(node.text) : node.text;
                    case "bold":
                        return (
                            <strong key={index} className="font-semibold">
                                {inner(node.children)}
                            </strong>
                        );
                    case "italic":
                        return <em key={index}>{inner(node.children)}</em>;
                    case "underline":
                        return <u key={index}>{inner(node.children)}</u>;
                    case "strike":
                        return <s key={index}>{inner(node.children)}</s>;
                    case "heading":
                        return (
                            <strong key={index} className={cn("block font-semibold", node.level === 1 ? "text-lg" : node.level === 2 && "text-base")}>
                                {inner(node.children)}
                            </strong>
                        );
                    case "quote":
                        return (
                            <blockquote key={index} className="border-l-2 border-current/30 pl-2">
                                {inner(node.children)}
                            </blockquote>
                        );
                    case "code":
                        return (
                            <code key={index} className={cn("rounded-[4px] px-1 py-px text-[0.9em]", code)}>
                                {node.text}
                            </code>
                        );
                    case "codeblock":
                        return (
                            <pre key={index} className={cn("my-1 max-h-80 max-w-full overflow-auto rounded-md px-2.5 py-2 font-mono text-xs whitespace-pre", code)}>
                                {node.text}
                            </pre>
                        );
                    case "list":
                        return (
                            <ul key={index} className="list-disc pl-5">
                                {node.items.map((item, itemIndex) => (
                                    <li key={itemIndex} style={{ marginLeft: `${item.depth}rem` }}>
                                        {inner(item.children)}
                                    </li>
                                ))}
                            </ul>
                        );
                    case "masked":
                        return (
                            <a key={index} href={node.url} target="_blank" rel={LINK_REL} title={node.url} className={link}>
                                <bdi>{inner(node.children)}</bdi> ({node.host})
                            </a>
                        );
                    case "link": {
                        const media = discordMedia(node.url);
                        return (
                            <a key={index} href={node.url} target="_blank" rel={LINK_REL} title={node.url} className={cn(link, "break-all")}>
                                {media ? media.name : node.url}
                            </a>
                        );
                    }
                    case "user": {
                        const name = names?.users?.get(node.id);
                        return (
                            <Mention key={index} onDark={onDark}>
                                @{name ?? "user"}
                            </Mention>
                        );
                    }
                    case "role":
                        return (
                            <Mention key={index} onDark={onDark}>
                                @role
                            </Mention>
                        );
                    case "channel":
                        return (
                            <Mention key={index} onDark={onDark}>
                                #channel
                            </Mention>
                        );
                    case "emoji":
                        return `:${node.name}:`;
                    case "time": {
                        const date = new Date(node.at);
                        return (
                            <time
                                key={index}
                                dateTime={Number.isNaN(date.getTime()) ? undefined : date.toISOString()}
                                className="underline decoration-dotted underline-offset-2"
                            >
                                {formatDiscordTime(node.at, node.style)}
                            </time>
                        );
                    }
                }
            })}
        </>
    );
}

export function mediaLinks(nodes: DiscordNode[]): DiscordMedia[] {
    const media = new Map<string, DiscordMedia>();
    for (const url of discordLinks(nodes)) {
        const found = discordMedia(url);
        if (found) media.set(found.url, found);
    }
    return [...media.values()];
}

export function onlyMedia(nodes: DiscordNode[]): boolean {
    return (
        nodes.some((node) => node.kind === "link") &&
        nodes.every((node) => (node.kind === "link" ? discordMedia(node.url) !== null : node.kind === "text" && !node.text.trim()))
    );
}

function matchingFile(media: DiscordMedia, files: StaffAttachment[]): StaffAttachment | null {
    return files.find((file) => file.storage === "discord_ref" && file.gone_at === null && file.file_name === media.name) ?? null;
}

export function previewedFileIds(links: DiscordMedia[], files: StaffAttachment[]): Set<string> {
    const ids = new Set<string>();
    for (const media of links) {
        if (media.kind !== "image") continue;
        const file = matchingFile(media, files);
        if (file) ids.add(file.id);
    }
    return ids;
}

function MediaItem({ media, file, onOpenFile }: { media: DiscordMedia; file: StaffAttachment | null; onOpenFile: (id: string) => void }) {
    const [failed, setFailed] = useState(false);
    const caption = (
        <a
            href={media.url}
            target="_blank"
            rel={LINK_REL}
            className={cn("inline-flex max-w-full items-center gap-1 text-xs hover:underline", LINK_TEXT)}
        >
            <span className="truncate">{media.name}</span>
            <ExternalLink className="size-3 shrink-0" aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
        </a>
    );
    if (failed) {
        return (
            <div className="flex flex-col gap-1 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                    <ImageOff className="size-3.5 shrink-0" aria-hidden />
                    {discordLinkExpired(media.url)
                        ? "This Discord link has expired. Ask for the file itself."
                        : "No preview. The link may have expired."}
                </span>
                {caption}
            </div>
        );
    }
    if (media.kind === "video") {
        return (
            <figure className="flex max-w-full flex-col gap-1">
                <video
                    src={media.url}
                    controls
                    preload="metadata"
                    onError={() => setFailed(true)}
                    className="max-h-72 max-w-full self-start rounded-lg bg-muted"
                    aria-label={`Video: ${media.name}`}
                />
                <figcaption>{caption}</figcaption>
            </figure>
        );
    }
    const image = (
        <img
            src={media.url}
            alt={`Image: ${media.name}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="block max-h-72 max-w-full rounded-lg bg-muted object-contain"
        />
    );
    return (
        <figure className="flex max-w-full flex-col gap-1">
            {file ? (
                <button
                    type="button"
                    onClick={() => onOpenFile(file.id)}
                    className="w-fit max-w-full cursor-zoom-in rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    aria-label={`Open ${media.name} in the file viewer`}
                >
                    {image}
                </button>
            ) : (
                <a
                    href={media.url}
                    target="_blank"
                    rel={LINK_REL}
                    className="w-fit max-w-full cursor-zoom-in rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                    {image}
                </a>
            )}
            <figcaption>{caption}</figcaption>
        </figure>
    );
}

export function MediaPreviews({
    media,
    files,
    onOpenFile,
}: {
    media: DiscordMedia[];
    files: StaffAttachment[];
    onOpenFile: (id: string) => void;
}) {
    if (!media.length) return null;
    return (
        <div className="flex max-w-full flex-col gap-2">
            {media.map((item) => (
                <MediaItem key={item.url} media={item} file={matchingFile(item, files)} onOpenFile={onOpenFile} />
            ))}
        </div>
    );
}
