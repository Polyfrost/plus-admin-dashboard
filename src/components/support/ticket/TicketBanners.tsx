import { useState } from "react";
import { Check, CircleCheck, CircleHelp } from "lucide-react";
import { toast } from "sonner";
import { errorText } from "@/lib/support/api";
import { resolutionLabel } from "@/lib/support/copy";
import { ago } from "@/lib/support/format";
import type { Resolution, TicketDetail } from "@/lib/support/types";
import { Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { putTicket, useAction, useCanWrite } from "@/components/support/ticket/sidebar/common";
import { canPass, useClearEscalation } from "@/components/support/ticket/sidebar/escalation";
import { PassToDialog } from "@/components/support/ticket/sidebar/PassToDialog";
import { TkBanner } from "@/components/support/ticket/ui";
import { Button } from "@/components/ui/button";

export function EscalationBanner() {
    const { ticket, access } = useTicket();
    const canWrite = useCanWrite();
    const clearEscalation = useClearEscalation(ticket.id);
    const [passing, setPassing] = useState(false);
    if (!ticket.escalated_at || ticket.view !== "full") return null;
    const pass = canPass(ticket, access);
    const maintainer = ticket.escalated_to?.name ?? null;
    const note = ticket.escalation_note?.trim();
    const clear = () =>
        clearEscalation.mutate(undefined, {
            onSuccess: () => toast.success("Escalation cleared."),
            onError: (error) => toast.error(errorText(error)),
        });
    return (
        <TkBanner
            tone="violet"
            icon={<CircleHelp />}
            actions={
                (pass || canWrite) && (
                    <>
                        {pass && (
                            <Button variant="outline" size="xs" onClick={() => setPassing(true)}>
                                Pass to…
                            </Button>
                        )}
                        {canWrite && (
                            <Button variant="outline" size="xs" disabled={clearEscalation.isPending} onClick={clear}>
                                {clearEscalation.isPending && <Spinner />}
                                Clear
                            </Button>
                        )}
                        {pass && <PassToDialog open={passing} onOpenChange={setPassing} />}
                    </>
                )
            }
        >
            Needs dev · asked {maintainer ? `${maintainer} ` : ""}
            {ago(ticket.escalated_at)}
            {note ? `: "${note}"` : ""}
        </TkBanner>
    );
}

function solvedQuote(ticket: TicketDetail): string | null {
    const message = [...ticket.messages]
        .reverse()
        .find((item) => item.author_kind === "contact" && !item.internal && !item.deleted_at && item.content.trim());
    return message ? message.content.trim() : null;
}

function needsDialog(ticket: TicketDetail, resolution: Resolution): boolean {
    if (resolution === "third_party_mod") return true;
    if (resolution !== "bug_filed") return false;
    return !(ticket.issues ?? []).some((issue) => issue.state !== "draft" && !issue.gone_at);
}

export function SolvedBanner() {
    const { ticket, resolve } = useTicket();
    const canWrite = useCanWrite();
    const action = useAction();
    if (!ticket.player_says_solved || ticket.view !== "full" || ticket.status === "resolved" || ticket.status === "closed") return null;
    const resolution: Resolution = ticket.suggested_resolution ?? "fixed";
    const label = resolutionLabel(resolution);
    const quote = solvedQuote(ticket);
    const run = () => {
        if (needsDialog(ticket, resolution)) {
            resolve.open("resolve");
            return;
        }
        void action.run("says-solved", (session) => putTicket(session, ticket.id, { status: "resolved", resolution })).then((result) => {
            if (result.ok) toast.success(`Resolved as ${label}.`);
            else toast.error(errorText(result.error));
        });
    };
    return (
        <TkBanner
            tone="blue"
            icon={<CircleCheck />}
            actions={
                canWrite && (
                    <Button variant="outline" size="xs" disabled={action.busy !== null} onClick={run}>
                        {action.busy === "says-solved" ? <Spinner /> : <Check />}
                        Resolve as {label}
                    </Button>
                )
            }
        >
            {quote ? `Player says solved: "${quote}"` : "Player says solved"}
        </TkBanner>
    );
}
