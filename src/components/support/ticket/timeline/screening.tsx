import { Check, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { errorText, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import { clock } from "@/lib/support/format";
import type { TicketDetail, TicketEvent } from "@/lib/support/types";
import { Spinner } from "@/components/support/shared";
import { dataNumber, dataString, personaName } from "@/components/support/ticket/timeline/lib";
import { SysLine, TkNote } from "@/components/support/ticket/ui";
import { Button } from "@/components/ui/button";

const SOURCES: Record<string, string> = {
    message: "a message",
    display_name: "the display name",
    file_name: "a file name",
    digest: "a log digest",
    log_slice: "a log slice",
};

const REASONS: Record<string, string> = {
    prompt_injection: "possible prompt injection",
    usage_policy: "may break the usage policy",
    jailbreak: "looks like a jailbreak",
    encoded: "hidden or encoded text",
    repeated: "long repeated text",
    refusal: "the classifier refused to check it",
};

export interface FlagCleared {
    event_id: number;
    cutoff_lifted: boolean;
}

export function screenReason(value: unknown): string | null {
    if (typeof value !== "string" || !value.trim()) return null;
    return REASONS[value] ?? value.replace(/_/g, " ");
}

export function clearedText(result: FlagCleared | undefined, persona: string): string {
    return result?.cutoff_lifted
        ? `Flag cleared and the cutoff lifted. ${persona} sees it again from its next turn.`
        : `Flag cleared. ${persona} sees it again from its next turn.`;
}

export function screenedItem(event: TicketEvent): string {
    const source = dataString(event.data, "source");
    return (source && SOURCES[source]) ?? "something the player sent";
}

export function screenLayer(event: TicketEvent): string | null {
    const layer = dataString(event.data, "layer_name") ?? dataString(event.data, "layer");
    if (!layer) return null;
    if (layer === "1" || layer === "local" || layer === "filter") return "Layer 1, local filter";
    if (layer === "2" || layer === "classifier" || layer === "haiku") return "Layer 2, classifier";
    return `Layer ${layer}`;
}

function clearTarget(event: TicketEvent): number | null {
    return (
        dataNumber(event.data, "cleared_event_id") ??
        dataNumber(event.data, "flag_event_id") ??
        (event.data.action === "cleared" || event.data.action === "clear" ? dataNumber(event.data, "event_id") : null)
    );
}

export function isClearRecord(event: TicketEvent): boolean {
    return (
        event.kind === "screen" &&
        (clearTarget(event) !== null || event.data.action === "cleared" || event.data.action === "clear")
    );
}

export function isCleared(ticket: TicketDetail, event: TicketEvent): boolean {
    if (event.data.cleared === true || typeof event.data.cleared_at === "string") return true;
    return ticket.events.some((other) => other.kind === "screen" && clearTarget(other) === event.id);
}

export function openScreenFlags(ticket: TicketDetail): TicketEvent[] {
    return ticket.events.filter((event) => event.kind === "screen" && !isClearRecord(event) && !isCleared(ticket, event));
}

export function NotAProblem({ ticket, event }: { ticket: TicketDetail; event: TicketEvent }) {
    const clear = useSupportMutation<void, FlagCleared>(
        (session) => supportRequest<FlagCleared>(session, "POST", ticketPath(ticket.id, `/screen-flags/${event.id}/clear`)),
        [["ticket", ticket.id]],
    );
    if (!ticket.can_manage) return null;
    return (
        <Button
            variant="outline"
            size="xs"
            disabled={clear.isPending}
            onClick={() =>
                clear.mutate(undefined, {
                    onSuccess: (result) => toast.success(clearedText(result, personaName(ticket))),
                    onError: (error) => toast.error(errorText(error)),
                })
            }
        >
            {clear.isPending ? <Spinner className="size-3" /> : <Check />}
            Not a problem
        </Button>
    );
}

export function ScreenCard({ ticket, event, held }: { ticket: TicketDetail; event: TicketEvent; held?: boolean }) {
    const persona = personaName(ticket);
    const cleared = isCleared(ticket, event);
    const reason = screenReason(event.data.reason);
    const detail = dataString(event.data, "detail");
    const layer = screenLayer(event);
    const item = dataString(event.data, "item");
    const label = held
        ? `Message held back from ${persona}${reason ? `: ${reason}` : ""}`
        : `Screening flagged ${screenedItem(event)}${reason ? `: ${reason}` : ""}`;
    return (
        <TkNote
            kind="held"
            icon={<ShieldAlert />}
            label={label}
            right={
                <>
                    {cleared && <span>Cleared</span>}
                    <span>{clock(event.created_at)}</span>
                </>
            }
            actions={!cleared && ticket.can_manage ? <NotAProblem ticket={ticket} event={event} /> : undefined}
        >
            <p>
                {detail ?? layer ?? "Screening flagged it."} {persona} never saw it.
            </p>
            {item && <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{item}</p>}
        </TkNote>
    );
}

export function ScreenEvent({ ticket, event }: { ticket: TicketDetail; event: TicketEvent }) {
    if (isClearRecord(event)) {
        return (
            <SysLine icon={<Check />}>
                {event.actor_name ?? "Someone"} cleared a screening flag on {screenedItem(event)} · {clock(event.created_at)}
            </SysLine>
        );
    }
    return <ScreenCard ticket={ticket} event={event} />;
}
