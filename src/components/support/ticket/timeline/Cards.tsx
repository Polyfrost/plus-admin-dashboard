import { useId, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ChevronDown, FileText, MessageCircleQuestion, StickyNote } from "lucide-react";
import { clock, suspectedLabel, clockInline } from "@/lib/support/format";
import { cn } from "@/lib/utils";
import type { LogException, LogSummary, PackDiff } from "@/lib/support/types";
import { useTicket } from "@/components/support/ticket/context";
import { personaName, type TicketExtras } from "@/components/support/ticket/timeline/lib";
import { SysLine, TkBadge, type BadgeTone } from "@/components/support/ticket/ui";
import { Code } from "@/components/support/tools/ui";
import { issueRef, shortHash, useCrash } from "@/components/support/crashes/data";

function Mini({ icon, title, aside, children }: { icon: ReactNode; title: ReactNode; aside?: ReactNode; children?: ReactNode }) {
    return (
        <section className="min-w-0 flex-1 rounded-[10px] border bg-card px-3 py-2.5 text-[13px] leading-[18px]">
            <h2 className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground [&>svg]:size-3.5 [&>svg]:shrink-0">
                {icon}
                {title}
                {aside && <span className="ml-auto flex min-w-0 items-center gap-1 truncate">{aside}</span>}
            </h2>
            {children}
        </section>
    );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex min-w-0 items-baseline gap-2 [&+&]:mt-[3px]">
            <dt className="w-[76px] shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words">{children}</dd>
        </div>
    );
}

function rendererName(value: string | null | undefined): string | null {
    if (!value) return null;
    const lower = value.toLowerCase();
    if (lower === "vulkan") return "Vulkan";
    if (lower === "opengl") return "OpenGL";
    return value;
}

function gameLine(summary: LogSummary): string {
    const loader = [summary.loader, summary.loader_version].filter(Boolean).join(" ");
    return [
        summary.minecraft_version,
        loader || null,
        summary.java ? `Java ${summary.java}` : null,
        summary.os,
        rendererName(summary.renderer),
        summary.gpu,
    ]
        .filter(Boolean)
        .join(" · ");
}

function modsLine(summary: LogSummary): string | null {
    const mods = summary.mods;
    if (!mods) return null;
    const parts = [
        `${mods.polyfrost?.length ?? 0} Polyfrost`,
        `${mods.bundled?.length ?? 0} bundled`,
        `${mods.player_added?.length ?? 0} added by player`,
    ];
    return parts.join(" · ");
}

function PackDiffLine({ diff }: { diff: PackDiff }) {
    const groups = [
        { label: "Added", mods: diff.added.map((mod) => [mod.id, mod.version].filter(Boolean).join(" ")) },
        { label: "Missing", mods: diff.missing.map((mod) => mod.name ?? mod.id) },
        { label: "Other version", mods: diff.changed.map((mod) => `${mod.id} ${mod.version} (pack: ${mod.pack_file})`) },
    ].filter((group) => group.mods.length > 0);
    if (!groups.length) return <Line label="Modpack">Same mods as the OneClient modpack</Line>;
    return (
        <Line label="Modpack">
            <details>
                <summary className="cursor-pointer">
                    {groups.map((group) => `${group.mods.length} ${group.label.toLowerCase()}`).join(" · ")}
                </summary>
                {groups.map((group) => (
                    <div key={group.label} className="mt-1.5">
                        <span className="text-xs text-muted-foreground">{group.label}</span>
                        <ul>
                            {group.mods.map((mod) => (
                                <li key={mod}>{mod}</li>
                            ))}
                        </ul>
                    </div>
                ))}
            </details>
        </Line>
    );
}

function exceptionText(exception: LogException | null | undefined): string | null {
    if (!exception || typeof exception !== "object" || typeof exception.type !== "string" || !exception.type) return null;
    const short = exception.type === "java.lang.NullPointerException" ? "NPE" : exception.type.slice(exception.type.lastIndexOf(".") + 1);
    const at = typeof exception.at === "string" && exception.at ? exception.at : null;
    if (at) return `${short} in ${at}`;
    return typeof exception.message === "string" && exception.message ? `${short}: ${exception.message}` : short;
}

function FingerprintLine({ fingerprint, project }: { fingerprint: string; project: string | null }) {
    const crash = useCrash(fingerprint).data?.item ?? null;
    const facts = crash
        ? `${crash.tickets_30d} ${crash.tickets_30d === 1 ? "ticket" : "tickets"} · ${crash.issue ? `linked to ${issueRef(crash.issue)}` : "no issue yet"}`
        : null;
    return (
        <div className="flex min-w-0 items-baseline gap-2 [&+&]:mt-[3px]">
            <dt className="w-[76px] shrink-0 text-muted-foreground">Fingerprint</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <Code className="shrink-0">
                    <span title={fingerprint}>{shortHash(fingerprint)}</span>
                </Code>
                {facts && <span className="min-w-0">{facts}</span>}
                <Link
                    to="/support/crashes"
                    search={{ fingerprint, project: crash?.project_id ?? project ?? undefined }}
                    className="inline-flex shrink-0 items-center gap-1 text-primary hover:underline"
                >
                    Open in Crashes
                    <ArrowUpRight className="size-3" />
                </Link>
            </dd>
        </div>
    );
}

function LogSummaryCard({ summary, project }: { summary: LogSummary; project: string | null }) {
    const game = gameLine(summary);
    const mods = modsLine(summary);
    const exception = exceptionText(summary.exception);
    const signatures = [exception, ...(summary.signatures ?? []).map((signature) => `signature: ${signature}`)]
        .filter(Boolean)
        .join(" · ");
    const from = [summary.file_name ? `from ${summary.file_name}` : null, summary.parsed_at ? clock(summary.parsed_at) : null]
        .filter(Boolean)
        .join(", ");
    const suspect = suspectedLabel(summary);
    return (
        <Mini icon={<FileText />} title="Log summary" aside={from || undefined}>
            <dl className="flex flex-col">
                {game && <Line label="Game">{game}</Line>}
                {mods && <Line label="Mods">{mods}</Line>}
                {summary.pack_diff && <PackDiffLine diff={summary.pack_diff} />}
                <Line label="Likely cause">
                    {suspect || signatures ? (
                        <>
                            {suspect && <b className="font-medium">{suspect}</b>}
                            {suspect && signatures ? " · " : ""}
                            {signatures}
                        </>
                    ) : (
                        <span className="text-muted-foreground">Nothing stood out</span>
                    )}
                </Line>
                {summary.fingerprint && <FingerprintLine fingerprint={summary.fingerprint} project={project} />}
            </dl>
        </Mini>
    );
}

const CLASSES = new Set(["fix", "reply", "wait", "leave", "close"]);

const CLASS_TONES: Record<string, BadgeTone> = { fix: "blue", wait: "amber", close: "green" };

interface NoteLine {
    key: string;
    kind: string;
    turn: string;
    text: string;
}

function parseNote(line: string): NoteLine | null {
    const words = line
        .trim()
        .replace(/^[-*]\s+/, "")
        .replace(/\s*[|·]\s*/g, " ")
        .split(/\s+/);
    if (words.length < 3 || !CLASSES.has(words[1].toLowerCase())) return null;
    return { key: words[0], kind: words[1].toLowerCase(), turn: words[2], text: words.slice(3).join(" ") };
}

function AgentNotesCard({ ticket }: { ticket: TicketExtras }) {
    const lines = (ticket.agent_notes ?? "").split(/\r?\n/).filter((line) => line.trim());
    const updated = [
        ticket.agent_notes_updated_at ? `Updated ${clockInline(ticket.agent_notes_updated_at)}` : null,
        ticket.agent_turns ? `turn ${ticket.agent_turns}` : null,
    ]
        .filter(Boolean)
        .join(" · ");
    return (
        <Mini icon={<StickyNote />} title={`${personaName(ticket)}'s notes`} aside={updated || undefined}>
            <div>
                {lines.map((line, index) => {
                    const note = parseNote(line);
                    if (!note) {
                        return (
                            <p key={index} className="break-words [&+*]:mt-[3px]">
                                {line}
                            </p>
                        );
                    }
                    return (
                        <div key={index} className="flex min-w-0 items-baseline gap-2 [&+*]:mt-[3px]">
                            <span className="shrink-0 font-mono text-xs text-muted-foreground">{note.key}</span>
                            <TkBadge tone={CLASS_TONES[note.kind] ?? "gray"} square>
                                {note.kind}
                            </TkBadge>
                            <span className="w-[52px] shrink-0 text-xs text-muted-foreground">{note.turn}</span>
                            <span className="min-w-0 break-words">{note.text}</span>
                        </div>
                    );
                })}
            </div>
        </Mini>
    );
}

const CARDS_KEY = "support.ticketCardsOpen";

function readCardsOpen(): boolean {
    try {
        return localStorage.getItem(CARDS_KEY) === "true";
    } catch {
        return false;
    }
}

export function TicketCards() {
    const { ticket } = useTicket();
    const id = useId();
    const [open, setOpen] = useState(readCardsOpen);
    const toggle = () => {
        setOpen(!open);
        try {
            localStorage.setItem(CARDS_KEY, String(!open));
        } catch {}
    };
    const cards: ReactNode[] = [];
    if (ticket.agent_notes) cards.push(<AgentNotesCard key="notes" ticket={ticket} />);
    if (ticket.log_summary) cards.push(<LogSummaryCard key="log" summary={ticket.log_summary} project={ticket.project_ids[0] ?? null} />);
    if (!cards.length) return null;
    const label = [ticket.agent_notes && `${personaName(ticket)}'s notes`, ticket.log_summary && "Log summary"].filter(Boolean).join(" · ");
    return (
        <div className="shrink-0 border-b">
            <button
                type="button"
                aria-expanded={open}
                aria-controls={open ? id : undefined}
                onClick={toggle}
                className="flex w-full items-center gap-1.5 px-4 py-1.5 text-left text-[13px] leading-5 font-medium text-muted-foreground outline-none hover:bg-muted/50 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
                <StickyNote className="size-3.5 shrink-0" aria-hidden />
                <span className="min-w-0 truncate">{label}</span>
                <span className="ml-auto shrink-0 text-xs font-normal">{open ? "Hide" : "Show"}</span>
                <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
            </button>
            {open && (
                <div id={id} className="flex max-h-[30svh] flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-1 pb-3 md:max-h-[40svh] md:flex-row md:items-start">
                    {cards}
                </div>
            )}
        </div>
    );
}

export function TicketNotices() {
    const { ticket } = useTicket();
    if (!ticket.info_gathering && !ticket.info_gathering_since) return null;
    const persona = personaName(ticket);
    return (
        <SysLine icon={<MessageCircleQuestion />} tone="agent">
            {persona} is gathering info for the owner
            {ticket.info_gathering_since ? ` since ${clockInline(ticket.info_gathering_since)}` : ""}. It only asks questions and
            requests files, and stops when the owner replies or takes over.
        </SysLine>
    );
}
