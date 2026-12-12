import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowRightLeft } from "lucide-react";
import { useSession } from "@/lib/session";
import { isMe, useSupportAccess } from "@/lib/support/access";
import { supportKey, supportRequest, ticketPath, useInvalidateSupport } from "@/lib/support/api";
import { useStreamEvent } from "@/lib/support/events";
import type { StaffMember, TicketDetail, TicketSummary } from "@/lib/support/types";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { acceptHandover, keepHandover } from "@/components/support/ticket/composer/api";
import { Button } from "@/components/ui/button";
import { useStaff } from "./data";
import { dropHandoverAsk, handoverAskOf, patchHandoverAsk, putHandoverAsk, useHandoverAskEntry } from "./handover";

const toastId = (ticketId: string) => `handover:${ticketId}`;

function staffName(data: StaffMember[] | { items: StaffMember[] } | undefined, id: number): string | null {
    const list = Array.isArray(data) ? data : (data?.items ?? []);
    return list.find((member) => member.id === id)?.name ?? null;
}

function clear(ticketId: string) {
    dropHandoverAsk(ticketId);
    toast.dismiss(toastId(ticketId));
}

function HandoverToast({ ticketId }: { ticketId: string }) {
    const ask = useHandoverAskEntry(ticketId);
    const session = useSession();
    const invalidate = useInvalidateSupport();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    if (!ask) return null;
    const name = ask.requesterName ?? "Someone";
    const about = [ask.player, ask.subject].filter(Boolean).join(" · ");

    const handOver = async () => {
        setBusy(true);
        setError(null);
        try {
            await acceptHandover(session, ask.ticketId, ask.requestId);
            clear(ask.ticketId);
            toast.success(`Handed over to ${ask.requesterName ?? "them"}`);
            await Promise.all([invalidate("tickets"), invalidate("ticket", ask.ticketId)]);
        } catch (caught) {
            setError(caught);
        } finally {
            setBusy(false);
        }
    };

    const keep = async () => {
        setBusy(true);
        setError(null);
        try {
            await keepHandover(session, ask.ticketId, ask.requestId);
            clear(ask.ticketId);
            await Promise.all([invalidate("tickets"), invalidate("ticket", ask.ticketId)]);
        } catch (caught) {
            setError(caught);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="ml-auto flex w-full items-start gap-2.5 rounded-lg border bg-popover px-4 py-3.5 text-[13px] text-popover-foreground shadow-lg sm:w-[356px]">
            <ArrowRightLeft className="mt-px size-4 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0 grow">
                <div className="font-medium">
                    {name} asked to take over #{ask.number}
                </div>
                {about && <div className="mt-0.5 text-muted-foreground">{about}</div>}
                <ErrorNote error={error} className="mt-1.5 text-[13px]" />
            </div>
            <div className="ml-auto flex gap-1.5 self-center">
                <Button size="sm" variant="ghost" onClick={() => void keep()} disabled={busy}>
                    Keep
                </Button>
                <Button size="sm" onClick={() => void handOver()} disabled={busy}>
                    {busy && <Spinner className="size-3" />}
                    Hand over
                </Button>
            </div>
        </div>
    );
}

export function HandoverNotices() {
    const access = useSupportAccess();
    const session = useSession();
    const client = useQueryClient();
    const staff = useStaff(access.manage);
    const pathname = useRouterState({ select: (state) => state.location.pathname });

    useStreamEvent((event, data) => {
        if (event === "ticket_updated") {
            const ticket = data.ticket as TicketSummary | undefined;
            if (!ticket || typeof ticket.id !== "string" || !handoverAskOf(ticket.id)) return;
            if (ticket.status === "resolved" || ticket.status === "closed" || !isMe(access, ticket.assignee_id, ticket.assignee_name)) clear(ticket.id);
            return;
        }
        if (event === "handover_kept") {
            if (typeof data.ticket_id !== "string" || typeof data.request_id !== "number") return;
            if (handoverAskOf(data.ticket_id)?.requestId === data.request_id) clear(data.ticket_id);
            return;
        }
        if (event !== "handover_request" || !access.manage) return;
        const ticketId = data.ticket_id;
        const requestId = data.request_id;
        const requesterId = data.requester_id;
        if (typeof ticketId !== "string" || typeof requestId !== "number" || typeof requesterId !== "number") return;
        if (typeof data.owner_id !== "number" || !isMe(access, data.owner_id)) return;

        const cached = client.getQueryData<TicketDetail>(supportKey(session.env, "ticket", ticketId));
        putHandoverAsk({
            requestId,
            ticketId,
            number: typeof data.number === "number" ? data.number : (cached?.number ?? 0),
            requesterId,
            requesterName: staffName(staff.data as StaffMember[] | { items: StaffMember[] } | undefined, requesterId),
            player: cached?.contact_name ?? null,
            subject: cached?.subject ?? null,
            at: Date.now(),
        });
        if (pathname !== `/support/tickets/${ticketId}`) {
            toast.custom(() => <HandoverToast ticketId={ticketId} />, { id: toastId(ticketId), duration: Infinity });
        }

        void client
            .fetchQuery({
                queryKey: supportKey(session.env, "ticket", ticketId),
                queryFn: () => supportRequest<TicketDetail>(session, "GET", ticketPath(ticketId)),
            })
            .then((ticket) => {
                const request = ticket.handover_requests?.find((entry) => entry.id === requestId);
                const at = request ? Date.parse(request.created_at) : NaN;
                patchHandoverAsk(ticketId, requestId, {
                    number: ticket.number,
                    player: ticket.contact_name,
                    subject: ticket.subject,
                    ...(request?.requester_name ? { requesterName: request.requester_name } : {}),
                    ...(Number.isFinite(at) ? { at } : {}),
                });
            })
            .catch(() => undefined);
    });

    return null;
}
