import type { Session } from "@/lib/session";
import { SupportError, query, supportRequest, ticketPath, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { REQUEST_LABELS, STATUS_LABELS, resolutionLabel } from "@/lib/support/copy";
import type {
    Macro,
    MacroActions,
    PostMessage,
    PostedMessage,
    Suggestion,
    TicketDetail,
    TicketUpdate,
} from "@/lib/support/types";

export const MAX_CHARS = 4000;

export function charCount(text: string): number {
    return Array.from(text).length;
}

export function postMessage(session: Session, ticketId: string, body: PostMessage) {
    return supportRequest<PostedMessage>(session, "POST", ticketPath(ticketId, "/messages"), body);
}

export function takeOver(session: Session, ticketId: string) {
    return supportRequest<unknown>(session, "POST", ticketPath(ticketId, "/takeover"));
}

export function askHandover(session: Session, ticketId: string) {
    return supportRequest<{ request_id: number } | undefined>(
        session,
        "POST",
        ticketPath(ticketId, "/handover-request"),
    );
}

export function acceptHandover(session: Session, ticketId: string, requestId: number) {
    return supportRequest<unknown>(
        session,
        "POST",
        ticketPath(ticketId, `/handover-request/${requestId}/accept`),
    );
}

export async function keepHandover(session: Session, ticketId: string, requestId: number) {
    try {
        await supportRequest<unknown>(session, "POST", ticketPath(ticketId, `/handover-request/${requestId}/keep`));
    } catch (error) {
        if (error instanceof SupportError && (error.status === 404 || error.status === 405)) return;
        throw error;
    }
}

export function renderMacro(session: Session, macroId: string, ticketId: string) {
    return supportRequest<{ content: string }>(
        session,
        "GET",
        `/admin/support/macros/${macroId}/render${query({ ticket_id: ticketId })}`,
    );
}

export function updateTicket(session: Session, ticketId: string, body: TicketUpdate) {
    return supportRequest<unknown>(session, "PUT", ticketPath(ticketId), body);
}

export function useMacros(enabled: boolean) {
    return useSupportQuery<Macro[]>(["macros"], "/admin/support/macros", { staleTime: 60_000, enabled });
}

export function useSuggestions(ticketId: string, enabled: boolean) {
    return useSupportQuery<Suggestion[]>(
        ["ticket", ticketId, "suggestions"],
        ticketPath(ticketId, "/suggestions"),
        { enabled },
    );
}

export function useDismissSuggestion(ticketId: string) {
    return useSupportMutation<string>(
        (session, ruleId) => supportRequest(session, "DELETE", ticketPath(ticketId, `/suggestions/${ruleId}`)),
        [["ticket", ticketId]],
    );
}

export function macroActionParts(actions: MacroActions | null | undefined, triage = false): string[] {
    const parts: string[] = [];
    if (triage) parts.push("Triage: doesn't claim");
    if (!actions) return parts;
    if (actions.status) parts.push(`status ${STATUS_LABELS[actions.status]}`);
    if (actions.resolution) {
        const detail = actions.resolution_detail ? ` (${actions.resolution_detail})` : "";
        parts.push(`resolves as ${resolutionLabel(actions.resolution)}${detail}`);
    }
    if (actions.tags && actions.tags.length > 0) parts.push(`tags ${actions.tags.join(", ")}`);
    if (actions.requests && actions.requests.length > 0) {
        parts.push(`requests ${actions.requests.map((kind) => REQUEST_LABELS[kind] ?? kind).join(", ")}`);
    }
    return parts;
}

export function agentName(ticket: TicketDetail): string {
    return ticket.persona || "Frost";
}

export function playerName(ticket: TicketDetail): string {
    return ticket.contact_name || ticket.contact?.display_name || "the player";
}
