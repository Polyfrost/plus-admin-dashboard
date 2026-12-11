import { useMemo } from "react";
import { supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import type { SupportAccess } from "@/lib/support/access";
import type { TicketDetail, TicketEvent } from "@/lib/support/types";
import { useStaff } from "@/components/support/queue/data";
import { useProjects } from "@/components/support/ticket/sidebar/common";

export function useClearEscalation(ticketId: string) {
    return useSupportMutation<void>(
        (session) => supportRequest(session, "DELETE", ticketPath(ticketId, "/escalate")),
        [["ticket", ticketId], ["tickets"], ["feed"]],
    );
}

const STEP_ACTIONS = ["escalate", "next", "pass"];

function userOf(value: unknown): number | null {
    if (typeof value === "number" && Number.isInteger(value)) return value;
    if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
    return null;
}

export function escalationSteps(ticket: TicketDetail): TicketEvent[] {
    if (!ticket.escalated_at) return [];
    const since = new Date(ticket.escalated_at).getTime() - 1000;
    return ticket.events.filter(
        (event) =>
            event.kind === "escalate" &&
            new Date(event.created_at).getTime() >= since &&
            STEP_ACTIONS.includes(typeof event.data.action === "string" ? event.data.action : "escalate"),
    );
}

export function askedIds(ticket: TicketDetail): Set<number> {
    const asked = new Set<number>();
    for (const event of escalationSteps(ticket)) {
        const id = userOf(event.data.notified_user_id);
        if (id !== null) asked.add(id);
    }
    if (ticket.escalated_to) asked.add(ticket.escalated_to.id);
    return asked;
}

export function canPass(ticket: TicketDetail, access: SupportAccess): boolean {
    if (!ticket.escalated_at || ticket.status === "closed") return false;
    if (access.manage && ticket.view === "full") return true;
    return access.userId !== null && askedIds(ticket).has(access.userId);
}

export function latestMoveOn(ticket: TicketDetail): TicketEvent | null {
    const steps = escalationSteps(ticket);
    const last = steps[steps.length - 1];
    return last && last.data.action === "next" ? last : null;
}

export function useStaffNames(ticket: TicketDetail, roster: boolean): Map<number, string> {
    const projects = useProjects();
    const staff = useStaff(roster);
    return useMemo(() => {
        const names = new Map<number, string>();
        for (const project of projects.data ?? []) {
            project.maintainer_ids.forEach((id, index) => {
                const name = project.maintainers?.find((item) => item.id === id)?.name ?? project.maintainer_names?.[index];
                if (name) names.set(id, name);
            });
        }
        for (const member of staff.data?.items ?? []) names.set(member.id, member.name);
        for (const event of ticket.events) {
            if (event.actor_user_id !== null && event.actor_name) names.set(event.actor_user_id, event.actor_name);
        }
        if (ticket.escalated_to?.name) names.set(ticket.escalated_to.id, ticket.escalated_to.name);
        return names;
    }, [projects.data, staff.data, ticket.events, ticket.escalated_to]);
}

export function nameOf(names: Map<number, string>, value: unknown, fallback = "a maintainer"): string {
    const id = userOf(value);
    return (id !== null && names.get(id)) || fallback;
}
