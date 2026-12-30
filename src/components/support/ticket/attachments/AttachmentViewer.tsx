import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog as SheetPrimitive } from "radix-ui";
import { ChevronDown, ChevronUp, Copy, Download, FileText, FileX, Image, Lock, Plus, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { errorText, supportKey, supportRequest, supportText, ticketPath, useSupportMutation } from "@/lib/support/api";
import { bytes, atClock } from "@/lib/support/format";
import type { Channel, RequestKind, StaffAttachment, TicketDetail } from "@/lib/support/types";
import { DiscordMark, Spinner, useInsetLeft } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import {
    contentPath,
    downloadFile,
    fetchBlob,
    fileErrorText,
    goneText,
    isDownloadOnly,
    isImage,
    isText,
    isVideo,
    UNCHECKED_FILE,
} from "@/components/support/ticket/attachments/files";
import { contactName } from "@/components/support/ticket/timeline/lib";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const MAX_LINES = 50_000;
const REDACTED = /(<(?:removed|user|ip|email|token|uuid|path)>)/g;
const ERROR_LINE = /\b(ERROR|FATAL|Caused by)\b|Exception\b|EXCEPTION_/;
const STACK_LINE = /^\s+(at |\.\.\. \d+ more)/;

const REDACTION_NAMES: Record<string, [string, string]> = {
    removed: ["access token", "access tokens"],
    token: ["access token", "access tokens"],
    ip: ["IP address", "IP addresses"],
    user: ["home folder name", "home folder names"],
    email: ["email address", "email addresses"],
    uuid: ["UUID", "UUIDs"],
    path: ["path", "paths"],
};

const WHERE: Record<Channel, string> = {
    discord: "on Discord",
    ingame: "from the game",
    launcher: "from the launcher",
    panel: "in the panel",
};

function requestKindFor(file: StaffAttachment): RequestKind | null {
    const name = file.file_name.toLowerCase();
    if (name.startsWith("hs_err")) return "hs_err";
    if (name === "latest.log") return "latest_log";
    if (file.kind === "crash_report" || name.startsWith("crash-")) return "crash_report";
    if (name.includes("launcher")) return "launcher_log";
    if (isImage(file) || isVideo(file)) return "screenshot";
    return null;
}

function fileLink(ticketId: string, fileId: string): string {
    const { origin, pathname, search } = window.location;
    return `${origin}${pathname}${search}#/support/tickets/${encodeURIComponent(ticketId)}?file=${encodeURIComponent(fileId)}`;
}

export function AttachmentViewer({
    ticket,
    openId,
    onOpenChange,
}: {
    ticket: TicketDetail;
    openId: string | null;
    onOpenChange: (id: string | null) => void;
}) {
    const file = ticket.attachments.find((item) => item.id === openId) ?? null;
    const discord = file?.storage === "discord_ref";
    const left = useInsetLeft(file !== null && !discord);
    return (
        <Sheet open={file !== null} onOpenChange={(open) => !open && onOpenChange(null)} modal={!discord}>
            {!discord && (
                <SheetPrimitive.Portal>
                    <SheetPrimitive.Overlay
                        className="fixed inset-y-0 right-0 z-50 bg-black/10 backdrop-blur-[2px] dark:bg-black/30"
                        style={{ left }}
                    />
                </SheetPrimitive.Portal>
            )}
            <SheetContent
                overlay={false}
                className="w-full gap-0 data-[side=right]:sm:max-w-[460px] data-[side=right]:lg:max-w-[760px]"
            >
                {file && <ViewerBody key={file.id} ticket={ticket} file={file} onSwitch={onOpenChange} />}
            </SheetContent>
        </Sheet>
    );
}

interface Quote {
    from: number;
    to: number;
    lines: string[];
}

function ViewerBody({
    ticket,
    file,
    onSwitch,
}: {
    ticket: TicketDetail;
    file: StaffAttachment;
    onSwitch: (id: string | null) => void;
}) {
    const session = useSession();
    const { composer } = useTicket();
    const [downloading, setDownloading] = useState(false);
    const [lineCount, setLineCount] = useState<number | null>(null);
    const [quote, setQuote] = useState<Quote | null>(null);
    const message = ticket.messages.find((item) => item.id === file.message_id);
    const sender =
        message?.author_kind === "contact"
            ? contactName(ticket)
            : (message?.author_name ?? (message?.author_kind === "agent" ? ticket.persona : null) ?? "the team");
    const where = message ? ` ${WHERE[message.channel]}` : "";
    const gone = file.gone_at !== null;
    const discord = file.storage === "discord_ref";
    const sent = `sent by ${sender} ${atClock(file.created_at)}${where}`;
    const description = gone
        ? sent.slice(0, 1).toUpperCase() + sent.slice(1)
        : [bytes(file.size_bytes), lineCount !== null && !discord ? `${lineCount.toLocaleString()} lines` : null, sent].filter(Boolean).join(" · ");

    const download = async () => {
        setDownloading(true);
        try {
            await downloadFile(session, file);
        } catch (error) {
            toast.error(fileErrorText(error));
        } finally {
            setDownloading(false);
        }
    };

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(fileLink(ticket.id, file.id));
            toast.success("Link copied.");
        } catch {
            toast.error("Couldn't copy the link.");
        }
    };

    const quoteInNote = () => {
        if (!quote) return;
        const range = quote.from === quote.to ? `line ${quote.from}` : `lines ${quote.from}–${quote.to}`;
        const block = [`${file.file_name}, ${range}:`, ...quote.lines.map((line) => `> ${line}`)].join("\n");
        const current = composer.text.trim();
        composer.setMode("note");
        composer.setText(current ? `${current}\n\n${block}` : block);
        onSwitch(null);
        composer.focus();
    };

    const canQuote = ticket.can_note && ticket.view === "full";

    return (
        <>
            <SheetHeader className="gap-0.5 p-4 pr-12">
                <SheetTitle className="truncate">{file.file_name}</SheetTitle>
                <SheetDescription>{description}</SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
                {ticket.attachments.length > 1 && <FileTabs ticket={ticket} file={file} onSwitch={onSwitch} />}
                {discord && !gone && !isDownloadOnly(file) && (
                    <div className="flex items-start gap-2.5 rounded-xl bg-card p-3 shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent)]">
                        <DiscordMark className="mt-px size-4 shrink-0" />
                        <div className="flex flex-col gap-0.5">
                            <span className="text-sm font-medium">Stored on Discord · fetched and scrubbed when opened</span>
                            <span className="text-xs text-muted-foreground">We keep only a reference. Nothing is saved to our storage.</span>
                        </div>
                    </div>
                )}
                {gone ? (
                    <Gone ticket={ticket} file={file} sender={sender} />
                ) : isText(file) ? (
                    <TextFile file={file} onLines={setLineCount} onQuote={setQuote} />
                ) : isImage(file) || isVideo(file) ? (
                    <MediaFile file={file} />
                ) : (
                    <Notice icon={<FileText />} title="This file can't be shown here">
                        {UNCHECKED_FILE}
                    </Notice>
                )}
            </div>
            {!gone && (
                <div className="flex shrink-0 items-center gap-2 border-t p-4">
                    {!discord && (
                        <Button variant="outline" size="sm" onClick={() => void copyLink()}>
                            <Copy />
                            Copy link
                        </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => void download()} disabled={downloading}>
                        {downloading ? <Spinner /> : <Download />}
                        {discord && isText(file) ? "Download scrubbed copy" : "Download"}
                    </Button>
                    {canQuote && isText(file) && (
                        <Button
                            variant="secondary"
                            size="sm"
                            className="ml-auto"
                            onClick={quoteInNote}
                            disabled={!quote}
                            title="Click a line number to pick lines. Shift-click picks a range."
                        >
                            <Lock />
                            Quote lines in note
                        </Button>
                    )}
                </div>
            )}
        </>
    );
}

function FileTabs({ ticket, file, onSwitch }: { ticket: TicketDetail; file: StaffAttachment; onSwitch: (id: string) => void }) {
    return (
        <div
            role="tablist"
            aria-label="Files"
            className="flex h-8 max-w-full shrink-0 items-center overflow-x-auto rounded-lg bg-muted p-[3px] text-muted-foreground"
        >
            {ticket.attachments.map((item) => {
                const Icon = item.gone_at ? FileX : isImage(item) ? Image : FileText;
                const on = item.id === file.id;
                return (
                    <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => onSwitch(item.id)}
                        className={cn(
                            "flex h-full max-w-56 shrink-0 items-center gap-1.5 rounded-md border border-transparent px-2.5 text-sm font-medium whitespace-nowrap transition-colors",
                            on ? "border-input bg-input/30 text-foreground" : "hover:text-foreground",
                        )}
                    >
                        <Icon className="size-3.5 shrink-0" />
                        <span className="truncate">{item.file_name}</span>
                    </button>
                );
            })}
        </div>
    );
}

function Gone({ ticket, file, sender }: { ticket: TicketDetail; file: StaffAttachment; sender: string }) {
    const kind = requestKindFor(file);
    const ask = useSupportMutation<RequestKind>(
        (session, value) => supportRequest(session, "POST", ticketPath(ticket.id, "/requests"), { kinds: [value] }),
        [["ticket", ticket.id]],
    );
    const discord = file.storage === "discord_ref";
    return (
        <Notice icon={<FileX />} title={goneText(file)}>
            {discord ? `${sender} deleted the message, and we never kept a copy.` : "The file couldn't be saved when it arrived."}
            {kind && ticket.can_manage && ticket.status !== "closed" && (
                <span className="mt-4 flex justify-center">
                    <Button
                        variant="outline"
                        size="sm"
                        className="text-foreground"
                        disabled={ask.isPending}
                        onClick={() =>
                            ask.mutate(kind, {
                                onSuccess: () => toast.success("Asked for it again."),
                                onError: (error) => toast.error(errorText(error)),
                            })
                        }
                    >
                        {ask.isPending ? <Spinner /> : <Plus />}
                        Request it again
                    </Button>
                </span>
            )}
        </Notice>
    );
}

function Notice({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
            <span className="flex size-8 items-center justify-center rounded-lg bg-muted [&>svg]:size-4">{icon}</span>
            <p className="text-sm font-medium tracking-[-0.01em]">{title}</p>
            {children && <div className="max-w-[360px] text-sm text-muted-foreground">{children}</div>}
        </div>
    );
}

function useFileQuery<T>(file: StaffAttachment, part: string, load: () => Promise<T>) {
    const session = useSession();
    return useQuery<T, Error>({
        queryKey: supportKey(session.env, "attachment", file.id, part),
        queryFn: load,
        enabled: true,
        retry: false,
        staleTime: file.storage === "discord_ref" ? 0 : 10 * 60_000,
        gcTime: file.storage === "discord_ref" ? 0 : 10 * 60_000,
    });
}

function MediaFile({ file }: { file: StaffAttachment }) {
    const session = useSession();
    const query = useFileQuery(file, "blob", () => fetchBlob(session, contentPath(file.id)));
    const [url, setUrl] = useState<string | null>(null);
    const [broken, setBroken] = useState(false);
    useEffect(() => {
        if (!query.data) return;
        const next = URL.createObjectURL(query.data);
        setUrl(next);
        return () => URL.revokeObjectURL(next);
    }, [query.data]);
    if (query.isPending) return <Loading />;
    if (query.error) return <FileError error={query.error} onRetry={() => void query.refetch()} />;
    if (!url) return <Loading />;
    if (broken) {
        return (
            <Notice icon={<FileText />} title={`The ${isVideo(file) ? "video" : "image"} can't be shown here`}>
                Download it to open it.
            </Notice>
        );
    }
    return (
        <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto">
            {isVideo(file) ? (
                <video
                    src={url}
                    controls
                    playsInline
                    onError={() => setBroken(true)}
                    aria-label={`Video: ${file.file_name}`}
                    className="max-h-full max-w-full rounded-lg bg-muted"
                />
            ) : (
                <img src={url} alt={file.file_name} onError={() => setBroken(true)} className="h-auto max-w-full rounded-lg bg-muted" />
            )}
        </div>
    );
}

function TextFile({
    file,
    onLines,
    onQuote,
}: {
    file: StaffAttachment;
    onLines: (count: number) => void;
    onQuote: (quote: Quote | null) => void;
}) {
    const session = useSession();
    const query = useFileQuery(file, "text", () => supportText(session, contentPath(file.id)));
    if (query.isPending) return <Loading />;
    if (query.error) return <FileError error={query.error} onRetry={() => void query.refetch()} />;
    return <TextView text={query.data ?? ""} discord={file.storage === "discord_ref"} onLines={onLines} onQuote={onQuote} />;
}

function Loading() {
    return (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
            <Spinner />
            Loading the file
        </div>
    );
}

function FileError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    return (
        <Notice icon={<FileX />} title={fileErrorText(error)}>
            <span className="mt-2 flex justify-center">
                <Button variant="outline" size="sm" onClick={onRetry}>
                    Try again
                </Button>
            </span>
        </Notice>
    );
}

interface Match {
    line: number;
    start: number;
}

function redactionSummary(text: string): string | null {
    const counts = new Map<string, number>(
        Object.values(REDACTION_NAMES).map(([name]) => [name, 0]),
    );
    for (const match of text.matchAll(REDACTED)) {
        const key = match[1].slice(1, -1);
        const name = REDACTION_NAMES[key]?.[0] ?? key;
        counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    for (const [name, count] of counts) if (!count) counts.delete(name);
    if (!counts.size) return null;
    const plural = new Map(Object.values(REDACTION_NAMES).map(([one, many]) => [one, many]));
    return [...counts.entries()]
        .map(([name, count]) => `${count.toLocaleString()} ${count === 1 ? name : (plural.get(name) ?? name)}`)
        .join(", ");
}

function errorRows(lines: string[]): number[] {
    const keep: number[] = [];
    let inTrace = false;
    lines.forEach((line, index) => {
        if (ERROR_LINE.test(line)) {
            keep.push(index);
            inTrace = true;
        } else if (inTrace && STACK_LINE.test(line)) {
            keep.push(index);
        } else {
            inTrace = false;
        }
    });
    return keep;
}

function TextView({
    text,
    discord,
    onLines,
    onQuote,
}: {
    text: string;
    discord: boolean;
    onLines: (count: number) => void;
    onQuote: (quote: Quote | null) => void;
}) {
    const allLines = useMemo(() => text.split(/\r?\n/), [text]);
    const lines = useMemo(() => allLines.slice(0, MAX_LINES), [allLines]);
    const removed = useMemo(() => redactionSummary(text), [text]);
    const [term, setTerm] = useState("");
    const [cursor, setCursor] = useState(0);
    const [errorsOnly, setErrorsOnly] = useState(false);
    const [picked, setPicked] = useState<{ from: number; to: number } | null>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const needle = term.toLowerCase();

    useEffect(() => {
        onLines(allLines.length);
    }, [allLines.length, onLines]);

    const matches = useMemo(() => {
        if (!needle) return [] as Match[];
        const found: Match[] = [];
        lines.forEach((line, index) => {
            const haystack = line.toLowerCase();
            let at = haystack.indexOf(needle);
            while (at !== -1 && found.length < 10_000) {
                found.push({ line: index, start: at });
                at = haystack.indexOf(needle, at + needle.length);
            }
        });
        return found;
    }, [lines, needle]);

    const hitLines = useMemo(() => new Set(matches.map((match) => match.line)), [matches]);
    const visible = useMemo(() => (errorsOnly ? errorRows(lines) : lines.map((_, index) => index)), [errorsOnly, lines]);
    const current = matches.length ? matches[Math.min(cursor, matches.length - 1)] : null;

    useEffect(() => {
        if (!current) return;
        listRef.current?.querySelector(`[data-line="${current.line}"]`)?.scrollIntoView({ block: "center" });
    }, [current]);

    useEffect(() => {
        if (picked) onQuote({ from: picked.from + 1, to: picked.to + 1, lines: lines.slice(picked.from, picked.to + 1) });
        else if (current) onQuote({ from: current.line + 1, to: current.line + 1, lines: [lines[current.line]] });
        else onQuote(null);
    }, [picked, current, lines, onQuote]);

    const step = (by: number) => {
        if (!matches.length) return;
        setCursor((value) => (Math.min(value, matches.length - 1) + by + matches.length) % matches.length);
    };

    const pick = (index: number, extend: boolean) => {
        setPicked((value) => {
            if (extend && value) return { from: Math.min(value.from, index), to: Math.max(value.to, index) };
            if (value && value.from === index && value.to === index) return null;
            return { from: index, to: index };
        });
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
            {!discord && (
                <div className="flex items-center gap-2">
                    <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border border-input bg-input/30 pr-1 pl-2.5 text-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                        <Search className="size-4 shrink-0 text-muted-foreground" />
                        <input
                            value={term}
                            onChange={(event) => {
                                setTerm(event.target.value);
                                setCursor(0);
                            }}
                            onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                    event.preventDefault();
                                    step(event.shiftKey ? -1 : 1);
                                }
                            }}
                            placeholder="Search this file"
                            aria-label="Search this file"
                            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
                        />
                        {needle && (
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums" aria-live="polite">
                                {matches.length ? `${Math.min(cursor, matches.length - 1) + 1} of ${matches.length}` : "No matches"}
                            </span>
                        )}
                        <Button variant="ghost" size="icon-xs" onClick={() => step(-1)} disabled={!matches.length} aria-label="Previous match">
                            <ChevronUp />
                        </Button>
                        <Button variant="ghost" size="icon-xs" onClick={() => step(1)} disabled={!matches.length} aria-label="Next match">
                            <ChevronDown />
                        </Button>
                    </div>
                    <Button
                        variant={errorsOnly ? "secondary" : "outline"}
                        size="sm"
                        aria-pressed={errorsOnly}
                        onClick={() => setErrorsOnly((value) => !value)}
                    >
                        Errors only
                    </Button>
                </div>
            )}
            {removed && (
                <p className="flex items-center gap-2.5 text-xs text-muted-foreground">
                    <ShieldCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    {discord ? "Removed this time" : "Removed before storage"}: {removed}
                </p>
            )}
            {allLines.length > MAX_LINES && (
                <p className="text-xs text-muted-foreground">
                    Showing the first {MAX_LINES.toLocaleString()} of {allLines.length.toLocaleString()} lines. Download the
                    file for the rest.
                </p>
            )}
            <div ref={listRef} className="min-h-0 overflow-auto rounded-lg bg-muted py-2 font-mono text-xs leading-5">
                <div className="w-max min-w-full">
                    {errorsOnly && !visible.length && <Gap>No errors in this file</Gap>}
                    {visible.map((index, position) => {
                        const line = lines[index];
                        const previous = position === 0 ? -1 : visible[position - 1];
                        const skipped = index - previous - 1;
                        const onCurrent = current?.line === index;
                        const chosen = picked !== null && index >= picked.from && index <= picked.to;
                        return (
                            <Fragment key={index}>
                                {skipped > 0 && <Gap>⋯ {skipped.toLocaleString()} {skipped === 1 ? "line" : "lines"}</Gap>}
                                <div
                                    data-line={index}
                                    className={cn(
                                        "flex pr-3 [contain-intrinsic-size:auto_1.25rem] [content-visibility:auto]",
                                        hitLines.has(index) && "bg-amber-500/16",
                                        onCurrent && "bg-amber-500/30",
                                        chosen && "bg-amber-500/30",
                                    )}
                                >
                                    <button
                                        type="button"
                                        onClick={(event) => pick(index, event.shiftKey)}
                                        aria-label={`Pick line ${index + 1}`}
                                        className="w-[52px] shrink-0 pr-3.5 text-right text-muted-foreground tabular-nums select-none hover:text-foreground"
                                    >
                                        {index + 1}
                                    </button>
                                    <span className={cn("whitespace-pre", ERROR_LINE.test(line) && "text-destructive")}>
                                        {needle && line.toLowerCase().includes(needle) ? highlight(line, needle) : plain(line)}
                                    </span>
                                </div>
                            </Fragment>
                        );
                    })}
                    {visible.length > 0 && visible[visible.length - 1] < lines.length - 1 && errorsOnly && (
                        <Gap>
                            ⋯ {(lines.length - 1 - visible[visible.length - 1]).toLocaleString()}{" "}
                            {lines.length - 1 - visible[visible.length - 1] === 1 ? "line" : "lines"}
                        </Gap>
                    )}
                    <Gap>⋯ end of file</Gap>
                </div>
            </div>
        </div>
    );
}

function Gap({ children }: { children: ReactNode }) {
    return <div className="pl-[66px] text-muted-foreground select-none">{children}</div>;
}

function redactedSpan(part: string, key: number): ReactNode {
    return (
        <span key={key} className="rounded-[3px] bg-primary/22 px-0.5 text-primary">
            {part}
        </span>
    );
}

function plain(line: string): ReactNode {
    if (!line) return " ";
    if (!line.includes("<")) return line;
    return line.split(REDACTED).map((part, index) => (index % 2 === 1 ? redactedSpan(part, index) : part));
}

function highlight(line: string, needle: string): ReactNode {
    const parts: ReactNode[] = [];
    const haystack = line.toLowerCase();
    let from = 0;
    let at = haystack.indexOf(needle);
    while (at !== -1) {
        if (at > from) parts.push(plain(line.slice(from, at)));
        parts.push(
            <mark key={at} className="rounded-[2px] bg-amber-500/55 text-inherit">
                {line.slice(at, at + needle.length)}
            </mark>,
        );
        from = at + needle.length;
        at = haystack.indexOf(needle, from);
    }
    if (from < line.length) parts.push(plain(line.slice(from)));
    return parts;
}
