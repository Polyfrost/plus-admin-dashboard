import { categoryLabel, handoffLabel } from "@/lib/support/copy";
import { atClock } from "@/lib/support/format";
import type { AgentMode, TicketDetail, TicketEvent, TicketSummary } from "@/lib/support/types";
import { screenReason } from "@/components/support/ticket/timeline/screening";

export type AgentStateKind =
    | "working"
    | "draft"
    | "link_approval"
    | "paused"
    | "waiting_player"
    | "up_next"
    | "owns"
    | "gathering"
    | "handed_off"
    | "taken_over"
    | "cut_off"
    | "not_used"
    | "category_wait"
    | "off"
    | "not_involved"
    | "done";

export type AgentTone = "violet" | "blue" | "amber" | "gray" | "red";

export interface AgentState {
    kind: AgentStateKind;
    label: string;
    detail: string | null;
    tone: AgentTone;
    reason?: string | null;
}

export interface AgentConfigLite {
    enabled?: boolean;
    mode?: AgentMode;
    category_modes?: Record<string, AgentMode>;
    project_modes?: Record<string, AgentMode>;
}

type AnyTicket = TicketSummary & Partial<TicketDetail> & { handoff_detail?: string | null };

function text(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

function future(iso: string | null | undefined, now: number): boolean {
    return !!iso && new Date(iso).getTime() > now;
}

function sentence(value: string): string {
    const trimmed = value.trim();
    const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    return /[.!?]$/.test(capital) ? capital : `${capital}.`;
}

function latestOf(events: TicketEvent[], match: (event: TicketEvent) => boolean): TicketEvent | null {
    for (let index = events.length - 1; index >= 0; index -= 1) {
        if (match(events[index])) return events[index];
    }
    return null;
}

const HANDOVER_KINDS = new Set(["handoff", "hand_back", "takeover"]);

function lastHandover(events: TicketEvent[]): TicketEvent | null {
    return latestOf(events, (event) => HANDOVER_KINDS.has(event.kind) || (event.kind === "assign" && event.data.to === "agent"));
}

export function handoffReason(ticket: AnyTicket): { code: string | null; text: string | null } {
    const events = ticket.events ?? [];
    const event = latestOf(events, (item) => item.kind === "handoff");
    const code = text(event?.data.reason) ?? text(ticket.handoff_reason);
    const detail =
        text(event?.data.detail) ??
        text(event?.data.note) ??
        text(event?.data.summary) ??
        text(event?.data.message) ??
        text(ticket.handoff_detail);
    if (code === "screened") {
        const why = screenReason(event?.data.screen_reason);
        return { code, text: why ? `Screened: ${why}` : handoffLabel(code) };
    }
    if (code === "guardrail") {
        const held = latestOf(events, (item) => item.kind === "held_reply");
        const why = text(held?.data.reason) ?? detail;
        return { code, text: why ? `A reply check stopped a reply: ${why}` : "A reply check stopped a reply" };
    }
    if (code === "agent_off" && ticket.category) return { code, text: `Not used for ${categoryLabel(ticket.category)}` };
    if (!code) return { code: null, text: detail };
    return { code, text: detail ? `${handoffLabel(code)}: ${detail}` : handoffLabel(code) };
}

function modeFor(ticket: AnyTicket, config: AgentConfigLite | null | undefined): AgentMode | null {
    if (!config) return null;
    if (config.enabled === false) return "off";
    const projectModes = ticket.project_ids.map((id) => config.project_modes?.[id]).filter((mode): mode is AgentMode => !!mode);
    if (projectModes.includes("off")) return "off";
    const category = ticket.category ? config.category_modes?.[ticket.category] : undefined;
    return category ?? config.mode ?? null;
}

export function agentState(
    ticket: AnyTicket,
    options: { persona?: string; now?: number; config?: AgentConfigLite | null; draftHeld?: boolean } = {},
): AgentState {
    const persona = options.persona ?? ticket.persona ?? "Frost";
    const now = options.now ?? Date.now();
    const messages = ticket.messages ?? [];
    const events = ticket.events ?? [];
    const closed = ticket.status === "resolved" || ticket.status === "closed";

    if (ticket.ownership === "agent") {
        if (ticket.agent_typing) return { kind: "working", label: "Writing a reply", detail: `${persona} is writing a reply now.`, tone: "violet" };
        if (future(ticket.agent_paused_until, now)) {
            return {
                kind: "paused",
                label: "Paused",
                detail: `${persona} owns this ticket but won't answer until ${atClock(ticket.agent_paused_until).replace(/^at /, "")}.`,
                tone: "amber",
            };
        }
        if (options.draftHeld) {
            return { kind: "link_approval", label: "Waiting for link approval", detail: `${persona}'s reply has a link someone needs to approve.`, tone: "amber" };
        }
        const draftWaiting = !!ticket.draft_ready || messages.some((message) => message.draft_state === "pending" && !message.deleted_at);
        if (draftWaiting) {
            return {
                kind: "draft",
                label: "Draft waiting",
                detail: `${persona} wrote a draft. The player sees nothing until someone sends it.`,
                tone: "blue",
            };
        }
        if (closed) return { kind: "done", label: "Done", detail: `The ticket is ${ticket.status}. ${persona} answers again if the player writes back.`, tone: "gray" };
        if (future(ticket.agent_cutoff_until, now)) {
            return { kind: "cut_off", label: "Off for this player", detail: `${persona} is cut off for this player for now.`, tone: "red" };
        }
        const lastPublic = [...messages]
            .reverse()
            .find((message) => !message.internal && !message.to_agent && !message.deleted_at && message.author_kind !== "system");
        const step = text(ticket.last_agent_action);
        if (ticket.status === "pending" || (lastPublic && lastPublic.author_kind !== "contact")) {
            return {
                kind: "waiting_player",
                label: "Waiting for the player",
                detail: step ? `Last step: ${step}` : `${persona} answered and is waiting to hear back.`,
                tone: "gray",
            };
        }
        if (lastPublic?.author_kind === "contact") {
            return {
                kind: "up_next",
                label: "Answers next",
                detail: `The player wrote last. ${persona} answers once they stop typing for a bit.`,
                tone: "violet",
            };
        }
        return { kind: "owns", label: "Owns this ticket", detail: step ? `Last step: ${step}` : null, tone: "violet" };
    }

    if (ticket.info_gathering && !closed) {
        return {
            kind: "gathering",
            label: "Gathering info",
            detail: `${persona} is asking the player questions for ${ticket.assignee_name ?? "the owner"}. It stops when they reply or take over.`,
            tone: "violet",
        };
    }

    const handover = lastHandover(events);
    if (handover?.kind === "takeover") {
        const by = handover.actor_name ?? "Someone";
        if (handover.data.from === "agent" || !handover.data.from) {
            return { kind: "taken_over", label: "Taken over", detail: `${by} took this from ${persona}. ${persona} stopped answering.`, tone: "gray" };
        }
    }
    if (handover?.kind === "handoff" || (!handover && ticket.handoff_reason)) {
        const reason = handoffReason(ticket);
        if (reason.code === "agent_off") {
            return {
                kind: "not_used",
                label: "Not used here",
                detail: ticket.category ? `${persona} isn't used for ${categoryLabel(ticket.category)}.` : `${persona} is off for this kind of ticket.`,
                tone: "gray",
                reason: reason.text,
            };
        }
        return {
            kind: "handed_off",
            label: "Handed off",
            detail: reason.text ? sentence(reason.text) : `${persona} didn't say why.`,
            tone: "amber",
            reason: reason.text,
        };
    }

    if (closed) return { kind: "done", label: "Not active", detail: `The ticket is ${ticket.status}.`, tone: "gray" };

    const mode = modeFor(ticket, options.config);
    if (options.config?.enabled === false) return { kind: "off", label: "Off", detail: `${persona} is switched off for every ticket right now.`, tone: "red" };
    const touched = messages.some((message) => message.author_kind === "agent");
    if (!ticket.category && ticket.ownership === "up_for_grabs" && !touched) {
        return {
            kind: "category_wait",
            label: "Waiting for a category",
            detail: `The player hasn't picked a category yet. ${persona} can only start after that.`,
            tone: "gray",
        };
    }
    if (mode === "off") {
        return {
            kind: "not_used",
            label: "Not used here",
            detail: ticket.category ? `${persona} isn't used for ${categoryLabel(ticket.category)}.` : `${persona} isn't used for this ticket.`,
            tone: "gray",
        };
    }
    const owner = ticket.ownership === "claimed" || ticket.ownership === "assigned" ? ticket.assignee_name : null;
    return {
        kind: "not_involved",
        label: "Not on this ticket",
        detail: owner ? `${owner} has this ticket. ${persona} isn't answering.` : `${persona} isn't answering this ticket.`,
        tone: "gray",
    };
}
