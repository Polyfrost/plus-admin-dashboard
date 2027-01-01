import { useMemo } from "react";
import { isMe, type SupportAccess } from "@/lib/support/access";
import { useSupportQuery, projectsOf } from "@/lib/support/api";
import type { MentionNames } from "@/lib/support/discord-text";
import type { Channel, Project, StaffMessage, SupportRequest, TicketDetail, TicketEvent } from "@/lib/support/types";

export function useProjects() {
    return useSupportQuery<Project[]>(["projects"], "/admin/support/projects", {
        select: projectsOf,
        staleTime: 5 * 60_000,
        retry: false,
    });
}

export function personaName(ticket: TicketDetail): string {
    return ticket.persona ?? "Frost";
}

export function replyAuthor(event: TicketEvent, ticket: TicketDetail): string | null {
    if (event.actor_name) return event.actor_name;
    const message = ticket.messages.find((item) => item.id === event.data.message_id);
    if (!message) return null;
    return message.author_name ?? (message.author_kind === "agent" ? personaName(ticket) : null);
}

/** Without this the composer has no whisper mode, and what's typed goes to the player. */
export function canWhisperOn(ticket: TicketDetail, takenFromMe: boolean): boolean {
    if (!ticket.can_note || takenFromMe) return false;
    return (
        ticket.ownership === "agent" ||
        (ticket.can_manage && ticket.status !== "closed") ||
        !!ticket.info_gathering ||
        ticket.messages.some((message) => message.author_kind === "agent") ||
        ticket.events.some(
            (event) =>
                event.kind === "handoff" || event.kind === "hand_back" || (event.kind === "takeover" && event.data.from === "agent"),
        )
    );
}

export function contactName(ticket: TicketDetail): string {
    return ticket.contact?.display_name ?? ticket.contact_name ?? "Player";
}

export function useMentionNames(ticket: TicketDetail): MentionNames {
    const id = ticket.contact?.discord_user_id ?? null;
    const name = contactName(ticket);
    return useMemo(() => ({ users: id ? new Map([[id, name]]) : new Map<string, string>() }), [id, name]);
}

export function channelPhrase(channel: Channel | string | null | undefined): string {
    if (channel === "discord") return "on Discord";
    if (channel === "ingame") return "in game";
    if (channel === "launcher") return "in the launcher";
    return "in the panel";
}

const ACK_MAX_CHARS = 20;

const RUN_WORDS = new Set([
    "fixed",
    "fix",
    "still",
    "crash",
    "crashes",
    "crashed",
    "crashing",
    "error",
    "errors",
    "broken",
    "broke",
    "again",
    "bug",
    "help",
]);

const ACK_WORDS = new Set([
    "thanks",
    "thank",
    "you",
    "u",
    "ty",
    "tysm",
    "thx",
    "tx",
    "ok",
    "okay",
    "okey",
    "k",
    "kk",
    "cool",
    "nice",
    "great",
    "alright",
    "np",
    "perfect",
    "awesome",
    "got",
    "it",
    "sure",
    "danke",
    "merci",
    "gracias",
    "obrigado",
    "obrigada",
    "dzięki",
    "dziękuję",
    "dzieki",
    "dziekuje",
    "teşekkürler",
    "tesekkurler",
    "sağol",
    "sagol",
    "спасибо",
    "ок",
]);

const EDGE_PUNCTUATION = /^[^\p{Alphabetic}\p{N}]+|[^\p{Alphabetic}\p{N}]+$/gu;

function hasLink(text: string): boolean {
    const lower = text.toLowerCase();
    if (lower.includes("://") || lower.includes("www.")) return true;
    return lower.split(/\p{White_Space}+/u).some((raw) => {
        const token = raw.replace(EDGE_PUNCTUATION, "");
        const dot = token.indexOf(".");
        if (dot <= 0) return false;
        const tld = /^\p{Alphabetic}*/u.exec(token.slice(dot + 1))?.[0] ?? "";
        return [...tld].length >= 2;
    });
}

function ackWords(text: string): string[] {
    return text
        .toLowerCase()
        .replaceAll("’", "'")
        .split(/[^\p{Alphabetic}\p{N}']+/u)
        .filter((word) => word.length > 0);
}

export function isAcknowledgement(content: string, attachments: number): boolean {
    const text = content.trim();
    if (attachments > 0 || text.includes("?") || hasLink(text)) return false;
    const words = ackWords(text);
    if (words.some((word) => RUN_WORDS.has(word))) return false;
    if ([...text].length > ACK_MAX_CHARS) return false;
    return words.every((word) => ACK_WORDS.has(word));
}

export function draftHeldForLinks(ticket: TicketDetail): boolean {
    return ticket.messages.some((message) => message.draft_state === "pending" && !message.deleted_at && message.delivery === "held");
}

export function welcomeId(ticket: TicketDetail): number | null {
    let first: StaffMessage | null = null;
    for (const message of ticket.messages) if (!first || message.id < first.id) first = message;
    return first && first.author_kind === "system" && !first.internal ? first.id : null;
}

const OWNERSHIP_EVENTS = new Set(["claim", "release", "auto_release", "away_release", "assign", "takeover", "handoff", "hand_back"]);

export function agentWorkingAt(ticket: TicketDetail, iso: string): boolean {
    const at = new Date(iso).getTime();
    const events = [...ticket.events].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id,
    );
    let agent = false;
    let pausedUntil = 0;
    for (const event of events) {
        if (new Date(event.created_at).getTime() > at) break;
        if (OWNERSHIP_EVENTS.has(event.kind)) {
            agent = event.kind === "hand_back" || (event.kind === "assign" && event.data.to === "agent");
            if (agent) pausedUntil = 0;
        } else if (event.kind === "status" && event.data.reason === "split") {
            agent = event.data.wake === "split";
        } else if (event.kind === "pause") {
            const until = dataString(event.data, "until");
            pausedUntil = until ? new Date(until).getTime() : 0;
        } else if (event.kind === "resume") {
            pausedUntil = 0;
        }
    }
    return agent && pausedUntil <= at;
}

/** Every system message that isn't internal is shown to the player. A merge line has its own link line. */
export function sentBySystem(message: StaffMessage): boolean {
    return message.author_kind === "system" && !message.internal && !message.to_agent && !message.merged_into_id;
}

const PLAYER_STATUS_LINES = new Set(["You reopened this ticket", "You marked this as solved"]);

/** Written to the player. The status event already tells staff. */
export function isPlayerStatusLine(message: StaffMessage): boolean {
    return message.author_kind === "system" && !message.internal && PLAYER_STATUS_LINES.has(message.content);
}

export function missingText(message: StaffMessage, loaded: number): string | null {
    if (message.content.trim() || loaded > 0) return null;
    return "No text and no file. If we refused a file, a note on the ticket says why";
}

export function isTeam(message: StaffMessage): boolean {
    return message.author_kind === "staff" || message.author_kind === "agent" || message.author_kind === "auto";
}

function ownMessage(message: StaffMessage, access: SupportAccess): boolean {
    return message.author_kind === "staff" && isMe(access, message.author_user_id, message.author_name);
}

export function canEditMessage(message: StaffMessage, access: SupportAccess, ticket: TicketDetail): boolean {
    if (!isTeam(message) || message.deleted_at) return false;
    if (access.admin) return true;
    return ownMessage(message, access) && ticket.can_note;
}

export function canDeleteMessage(message: StaffMessage, access: SupportAccess, ticket: TicketDetail): boolean {
    if (!isTeam(message) || message.deleted_at) return false;
    if (access.admin) return true;
    if (message.author_kind === "agent") return access.manage && ticket.can_manage;
    return ownMessage(message, access) && ticket.can_note;
}

export function requestForMessage(ticket: TicketDetail, message: StaffMessage): SupportRequest | null {
    const requests = ticket.requests ?? [];
    const byFile = requests.find(
        (request) => request.attachment_id !== null && message.attachment_ids.includes(request.attachment_id),
    );
    if (byFile) return byFile;
    const link = message.content.trim();
    if (!link) return null;
    return requests.find((request) => request.spark_url !== null && request.spark_url === link) ?? null;
}

export function dataString(data: Record<string, unknown>, key: string): string | null {
    const value = data[key];
    if (typeof value === "string" && value) return value;
    if (typeof value === "number") return String(value);
    return null;
}

export function dataNumber(data: Record<string, unknown>, key: string): number | null {
    const value = data[key];
    return typeof value === "number" ? value : null;
}

export function dataStrings(data: Record<string, unknown>, key: string): string[] {
    const value = data[key];
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export type TicketExtras = TicketDetail & {
    agent_notes_updated_at?: string | null;
    agent_turns?: number | null;
    agent_turn_started_at?: string | null;
};

export function shortDay(iso: string | null | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    const near = Math.abs(date.getTime() - Date.now()) < 180 * 24 * 60 * 60 * 1000;
    return date.toLocaleDateString(undefined, near ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" });
}

export function waited(fromIso: string, toIso: string): string {
    const seconds = Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 1000));
    if (seconds < 60) return `${seconds} s`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} m`;
    return `${Math.round(minutes / 60)} h`;
}
