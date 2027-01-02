import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog as SheetPrimitive } from "radix-ui";
import { ChevronDown, ChevronUp, Copy, Download, FileText, FileX, Image, Lock, Plus, Search, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { errorText, supportKey, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import { bytes, atClock } from "@/lib/support/format";
import type { Channel, LogNotes, RequestKind, StaffAttachment, TicketDetail } from "@/lib/support/types";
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
    saveBlob,
    UNCHECKED_FILE,
} from "@/components/support/ticket/attachments/files";
import { LEVEL_CLASS, logLevels, type LogLevel } from "@/components/support/ticket/attachments/log-levels";
import { ResizeHandle, useViewerWidth } from "@/components/support/ticket/attachments/viewer-width";
import { contactName } from "@/components/support/ticket/timeline/lib";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const LINE_HEIGHT = 20;
const OVERSCAN = 20;
const UNMEASURED_HEIGHT = 800;
const MAX_FOCUS_CHARS = 300;
const REDACTED = /(<(?:removed|user|ip|email|token|uuid|path)>)/g;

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
    const { className, style, width, setWidth } = useViewerWidth();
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
                className={cn("w-full gap-0", className)}
                style={style}
            >
                {file && <ViewerBody key={file.id} ticket={ticket} file={file} onSwitch={onOpenChange} />}
                <ResizeHandle width={width} setWidth={setWidth} />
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
    const client = useQueryClient();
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

    const loaded = <T,>(part: string) => {
        const state = client.getQueryState<T>(supportKey(session.env, "attachment", file.id, part));
        return state?.status === "success" ? state.data : undefined;
    };

    const download = async () => {
        // A browser can drop a download that starts only after a request, so save what is already on screen.
        const shown = loaded<Blob>("blob") ?? loaded<TextContent>("text")?.blob;
        if (shown) {
            saveBlob(shown, file.file_name);
            return;
        }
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

interface TextContent {
    // Decoding loses bytes that aren't UTF-8, so a download needs the original.
    blob: Blob;
    text: string;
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
    const query = useFileQuery<TextContent>(file, "text", async () => {
        const blob = await fetchBlob(session, contentPath(file.id));
        return { blob, text: await blob.text() };
    });
    if (query.isPending) return <Loading />;
    if (query.error) return <FileError error={query.error} onRetry={() => void query.refetch()} />;
    return <TextView file={file} text={query.data.text} discord={file.storage === "discord_ref"} onLines={onLines} onQuote={onQuote} />;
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

function TextView({
    file,
    text,
    discord,
    onLines,
    onQuote,
}: {
    file: StaffAttachment;
    text: string;
    discord: boolean;
    onLines: (count: number) => void;
    onQuote: (quote: Quote | null) => void;
}) {
    const lines = useMemo(() => text.split(/\r?\n/), [text]);
    const levels = useMemo(() => logLevels(lines), [lines]);
    const width = useMemo(() => lines.reduce((most, line) => Math.max(most, line.length + 7 * (line.split("\t").length - 1)), 0), [lines]);
    const removed = useMemo(() => redactionSummary(text), [text]);
    const [term, setTerm] = useState("");
    const [cursor, setCursor] = useState(0);
    const [errorsOnly, setErrorsOnly] = useState(false);
    const [picked, setPicked] = useState<{ from: number; to: number } | null>(null);
    const [target, setTarget] = useState<number | null>(null);
    const [notes, setNotes] = useState<LogNotes | null>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const [view, setView] = useState({ top: 0, height: UNMEASURED_HEIGHT });
    const needle = term.toLowerCase();

    useEffect(() => {
        onLines(lines.length);
    }, [lines.length, onLines]);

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
    const reasons = useMemo(() => new Map(notes?.notes.map((note) => [note.line - 1, note.reason])), [notes]);
    const rows = useMemo(() => logRows(levels, errorsOnly), [levels, errorsOnly]);
    const current = matches.length ? matches[Math.min(cursor, matches.length - 1)] : null;

    useEffect(() => {
        const list = listRef.current;
        if (!list) return;
        const measure = () => setView({ top: list.scrollTop, height: list.clientHeight || UNMEASURED_HEIGHT });
        const observer = new ResizeObserver(measure);
        observer.observe(list);
        list.addEventListener("scroll", measure, { passive: true });
        return () => {
            observer.disconnect();
            list.removeEventListener("scroll", measure);
        };
    }, []);

    useEffect(() => {
        if (current) setTarget(current.line);
    }, [current]);

    useEffect(() => {
        const list = listRef.current;
        const row = target === null ? -1 : rows.indexOf(target);
        if (!list || row === -1) return;
        list.scrollTop = row * LINE_HEIGHT - (list.clientHeight - LINE_HEIGHT) / 2;
        setTarget(null);
    }, [target, rows]);

    const first = Math.max(0, Math.floor(view.top / LINE_HEIGHT) - OVERSCAN);
    const shown = rows.slice(first, Math.ceil((view.top + view.height) / LINE_HEIGHT) + OVERSCAN);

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
            <LogNotesPanel
                file={file}
                notes={notes}
                onNotes={setNotes}
                onJump={(line) => {
                    if (!rows.includes(line - 1)) setErrorsOnly(false);
                    setTarget(line - 1);
                }}
            />
            <div ref={listRef} className="min-h-0 overflow-auto rounded-lg bg-muted py-2 font-mono text-xs leading-5">
                {errorsOnly && !levels.includes("error") && <Gap>No errors in this file</Gap>}
                <div
                    className="relative min-w-full"
                    style={{ height: rows.length * LINE_HEIGHT, width: `calc(${width}ch + 64px)` }}
                >
                    <div className="absolute inset-x-0" style={{ top: first * LINE_HEIGHT }}>
                        {shown.map((index, position) => {
                            if (index < 0) {
                                return (
                                    <Gap key={`gap-${first + position}`}>
                                        ⋯ {(-index).toLocaleString()} {index === -1 ? "line" : "lines"}
                                    </Gap>
                                );
                            }
                            const line = lines[index];
                            const level = levels[index];
                            const chosen = picked !== null && index >= picked.from && index <= picked.to;
                            const reason = reasons.get(index);
                            return (
                                <div
                                    key={index}
                                    data-line={index}
                                    title={reason}
                                    className={cn(
                                        "flex h-5 pr-3",
                                        reason && "bg-violet-500/15 shadow-[inset_2px_0_0_var(--color-violet-500)]",
                                        hitLines.has(index) && "bg-amber-500/16",
                                        (current?.line === index || chosen) && "bg-amber-500/30",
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
                                    <span className={cn("whitespace-pre", level && LEVEL_CLASS[level])}>
                                        {needle && line.toLowerCase().includes(needle) ? highlight(line, needle) : plain(line)}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
                <Gap>⋯ end of file</Gap>
            </div>
        </div>
    );
}

/** The rows to draw: a line's index, or minus the number of lines left out. */
function logRows(levels: (LogLevel | null)[], errorsOnly: boolean): number[] {
    if (!errorsOnly) return levels.map((_, index) => index);
    const rows: number[] = [];
    let next = 0;
    levels.forEach((level, index) => {
        if (level !== "error") return;
        if (index > next) rows.push(next - index);
        rows.push(index);
        next = index + 1;
    });
    if (next && next < levels.length) rows.push(next - levels.length);
    return rows;
}

function LogNotesPanel({
    file,
    notes,
    onNotes,
    onJump,
}: {
    file: StaffAttachment;
    notes: LogNotes | null;
    onNotes: (notes: LogNotes) => void;
    onJump: (line: number) => void;
}) {
    const [focus, setFocus] = useState("");
    const [asked, setAsked] = useState("");
    const ask = useSupportMutation<string, LogNotes>(
        (session, value) =>
            supportRequest(
                session,
                "POST",
                `/admin/support/attachments/${encodeURIComponent(file.id)}/notes`,
                value ? { focus: value } : undefined,
            ),
        [],
    );
    const form = (
        <form
            className="flex shrink-0 items-center gap-2"
            onSubmit={(event) => {
                event.preventDefault();
                const value = focus.trim();
                if (ask.isPending) return;
                ask.mutate(value, {
                    onSuccess: (result) => {
                        setAsked(value);
                        onNotes(result);
                    },
                    onError: (error) => toast.error(errorText(error)),
                });
            }}
        >
            <input
                value={focus}
                onChange={(event) => setFocus(event.target.value)}
                maxLength={MAX_FOCUS_CHARS}
                placeholder="What should the AI look for? For example: slow start"
                aria-label="What should the AI look for?"
                className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-input/30 px-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <Button type="submit" variant="outline" size="sm" disabled={ask.isPending}>
                {ask.isPending ? <Spinner /> : <Sparkles />}
                {ask.isPending ? "Reading the log" : "AI notes"}
            </Button>
        </form>
    );
    if (!notes) return form;
    return (
        <>
            {form}
            <section aria-label="AI notes" className="flex max-h-52 shrink-0 flex-col gap-1 overflow-y-auto rounded-lg bg-violet-500/10 p-2.5 text-sm">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Sparkles className="size-3.5 shrink-0" />
                    <span>
                        {asked ? `AI notes on “${asked}”.` : "AI notes."} They can be wrong.
                        {notes.partial && " The log is long, so only the parts most likely to matter were read."}
                    </span>
                </p>
                {!notes.notes.length && <p>{asked ? "The AI found nothing about that in this log." : "Nothing in this log stands out."}</p>}
                {notes.notes.map((note) => (
                    <button
                        key={note.line}
                        type="button"
                        onClick={() => onJump(note.line)}
                        className="flex gap-2 rounded-md px-1 py-0.5 text-left hover:bg-violet-500/15"
                    >
                        <span className="shrink-0 font-mono text-xs leading-5 text-violet-700 tabular-nums dark:text-violet-300">
                            {note.line}
                        </span>
                        <span>{note.reason}</span>
                    </button>
                ))}
            </section>
        </>
    );
}

function Gap({ children }: { children: ReactNode }) {
    return <div className="h-5 pl-[66px] whitespace-nowrap text-muted-foreground select-none">{children}</div>;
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
