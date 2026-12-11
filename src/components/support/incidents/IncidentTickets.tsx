import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Bot, Ellipsis, ExternalLink, Inbox, Plus, Split } from "lucide-react";
import { toast } from "sonner";
import { query, supportRequest, useSupportMutation } from "@/lib/support/api";
import { STATUS_LABELS } from "@/lib/support/copy";
import type { Page, TicketSummary } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErrorNote, InsetDialog, PlayerAvatar, QueryState, Spinner } from "@/components/support/shared";
import { FormField, useTicketPage, type IncidentTicket } from "@/components/support/incidents/fields";
import { AgentAvatar, StaffAvatar } from "@/components/support/incidents/parts";

const FOLDED = 7;

export function IncidentTickets({ incidentId, canEdit, total }: { incidentId: string; canEdit: boolean; total?: number }) {
    const [cursors, setCursors] = useState<(string | null)[]>([null]);
    const [expanded, setExpanded] = useState(false);
    const [detaching, setDetaching] = useState<IncidentTicket | null>(null);

    return (
        <div className="flex min-w-0 flex-col">
            <div className="overflow-hidden rounded-xl border bg-card">
                {cursors.map((cursor, index) => (
                    <TicketPageRows
                        key={cursor ?? "first"}
                        incidentId={incidentId}
                        cursor={cursor}
                        first={index === 0}
                        last={index === cursors.length - 1}
                        canEdit={canEdit}
                        expanded={expanded}
                        total={total}
                        onExpand={() => setExpanded(true)}
                        onDetach={setDetaching}
                        onMore={(next) => setCursors((current) => [...current, next])}
                    />
                ))}
            </div>
            <DetachDialog incidentId={incidentId} ticket={detaching} onClose={() => setDetaching(null)} />
        </div>
    );
}

function TicketPageRows({
    incidentId,
    cursor,
    first,
    last,
    canEdit,
    expanded,
    total,
    onExpand,
    onDetach,
    onMore,
}: {
    incidentId: string;
    cursor: string | null;
    first: boolean;
    last: boolean;
    canEdit: boolean;
    expanded: boolean;
    total?: number;
    onExpand: () => void;
    onDetach: (ticket: IncidentTicket) => void;
    onMore: (cursor: string) => void;
}) {
    const page = useTicketPage(incidentId, cursor);
    const items = page.data?.items ?? [];
    const folded = first && !expanded;
    const visible = folded ? items.slice(0, Math.max(FOLDED, items.filter((item) => item.unread).length)) : items;
    const hidden = items.slice(visible.length);
    const hiddenCount = folded ? Math.max(hidden.length, (total ?? items.length) - visible.length) : 0;
    const hiddenStatus = hidden.length > 0 && hidden.every((item) => item.status === hidden[0].status) ? hidden[0].status : null;

    return (
        <QueryState
            query={page}
            what="Tickets"
            rows={first ? 4 : 1}
            isEmpty={first && items.length === 0}
            empty="No tickets in this incident yet."
        >
            <ul className="border-b last:border-b-0">
                {visible.map((ticket) => (
                    <TicketRow key={ticket.id} ticket={ticket} canEdit={canEdit} onDetach={() => onDetach(ticket)} />
                ))}
            </ul>
            {hiddenCount > 0 ? (
                <button
                    type="button"
                    onClick={onExpand}
                    className="block w-full px-3.5 py-2 text-left text-xs text-muted-foreground hover:text-foreground"
                >
                    + {hiddenCount} more{hiddenStatus ? ` ${STATUS_LABELS[hiddenStatus].toLowerCase()}` : ""}
                </button>
            ) : (
                last &&
                !folded &&
                page.data?.next && (
                    <div className="px-3.5 py-2">
                        <Button variant="ghost" size="xs" onClick={() => onMore(page.data!.next!)}>
                            Show more
                        </Button>
                    </div>
                )
            )}
        </QueryState>
    );
}

function TicketRow({ ticket, canEdit, onDetach }: { ticket: IncidentTicket; canEdit: boolean; onDetach: () => void }) {
    const agent = ticket.ownership === "agent";
    const owner = agent ? "Frost" : ticket.assignee_name;
    const detail = ticket.unread
        ? ticket.last_contact_message
            ? `Player replied: "${ticket.last_contact_message}"`
            : "Player replied"
        : STATUS_LABELS[ticket.status];

    return (
        <li className="flex min-w-0 items-center gap-2.5 border-b px-3.5 py-[9px] last:border-b-0">
            <span
                className={cn("size-2 shrink-0 rounded-full", ticket.unread ? "bg-primary" : "bg-transparent")}
                aria-label={ticket.unread ? "Unread reply" : undefined}
            />
            <Link
                to="/support/tickets/$ticketId"
                params={{ ticketId: ticket.id }}
                className="flex min-w-0 flex-1 items-center gap-2.5"
            >
                <span className="w-12 shrink-0 text-[13px] font-medium tabular-nums">#{ticket.number}</span>
                <PlayerAvatar name={ticket.contact_name} uuid={ticket.contact_uuid} discordOnly={ticket.contact_discord && !ticket.contact_uuid} size="sm" className="rounded-[4px]" />
                <span className="flex min-w-0 flex-col gap-px">
                    <span className="truncate text-[13px] leading-[18px]">{ticket.contact_name ?? "Unknown player"}</span>
                    <span className="truncate text-xs text-muted-foreground">{detail}</span>
                </span>
            </Link>
            {owner && (
                <span className="hidden min-w-0 shrink-0 items-center gap-1.5 text-sm sm:inline-flex">
                    {agent ? <AgentAvatar /> : <StaffAvatar name={owner} />}
                    <span className="truncate">{owner}</span>
                </span>
            )}
            <TicketActions ticket={ticket} canEdit={canEdit} onDetach={onDetach} />
        </li>
    );
}

function TicketActions({ ticket, canEdit, onDetach }: { ticket: IncidentTicket; canEdit: boolean; onDetach: () => void }) {
    const navigate = useNavigate();
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" aria-label={`More for #${ticket.number}`}>
                    <Ellipsis />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void navigate({ to: "/support/tickets/$ticketId", params: { ticketId: ticket.id } })}>
                    <ExternalLink />
                    Open ticket
                </DropdownMenuItem>
                {canEdit && (
                    <DropdownMenuItem onSelect={onDetach}>
                        <Split />
                        Detach
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export function PhoneIncidentTickets({ incidentId, canEdit }: { incidentId: string; canEdit: boolean }) {
    const [cursors, setCursors] = useState<(string | null)[]>([null]);
    const [detaching, setDetaching] = useState<IncidentTicket | null>(null);

    return (
        <>
            {cursors.map((cursor, index) => (
                <PhoneTicketPage
                    key={cursor ?? "first"}
                    incidentId={incidentId}
                    cursor={cursor}
                    first={index === 0}
                    last={index === cursors.length - 1}
                    canEdit={canEdit}
                    onDetach={setDetaching}
                    onMore={(next) => setCursors((current) => [...current, next])}
                />
            ))}
            <DetachDialog incidentId={incidentId} ticket={detaching} onClose={() => setDetaching(null)} />
        </>
    );
}

function PhoneTicketPage({
    incidentId,
    cursor,
    first,
    last,
    canEdit,
    onDetach,
    onMore,
}: {
    incidentId: string;
    cursor: string | null;
    first: boolean;
    last: boolean;
    canEdit: boolean;
    onDetach: (ticket: IncidentTicket) => void;
    onMore: (cursor: string) => void;
}) {
    const page = useTicketPage(incidentId, cursor);
    const tickets = page.data?.items ?? [];

    return (
        <QueryState
            query={page}
            what="Tickets"
            rows={first ? 3 : 1}
            isEmpty={first && tickets.length === 0}
            empty="No tickets in this incident yet."
        >
            <ul className="flex flex-col">
                {tickets.map((ticket) => (
                    <li key={ticket.id} className="flex items-center border-b hover:bg-muted/30">
                        <Link
                            to="/support/tickets/$ticketId"
                            params={{ ticketId: ticket.id }}
                            className="flex min-w-0 flex-1 items-start gap-2.5 px-3 py-2.5 text-[13px] leading-[18px]"
                        >
                            <PlayerAvatar
                                name={ticket.contact_name}
                                uuid={ticket.contact_uuid}
                                discordOnly={ticket.contact_discord && !ticket.contact_uuid}
                                size="md"
                                className="rounded-[5px]"
                            />
                            <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                                <span className="truncate font-medium">
                                    #{ticket.number} {ticket.contact_name ?? "Unknown player"}
                                </span>
                                <span className="truncate text-xs text-muted-foreground">
                                    {ticket.unread ? "Player replied" : STATUS_LABELS[ticket.status]}
                                </span>
                            </span>
                            {ticket.unread && <span aria-label="Unread reply" className="size-2 shrink-0 self-center rounded-full bg-primary" />}
                        </Link>
                        {canEdit && (
                            <span className="pr-2">
                                <TicketActions ticket={ticket} canEdit={canEdit} onDetach={() => onDetach(ticket)} />
                            </span>
                        )}
                    </li>
                ))}
            </ul>
            {last && page.data?.next && (
                <div className="px-3 py-2">
                    <Button variant="ghost" size="xs" onClick={() => onMore(page.data!.next!)}>
                        Show more
                    </Button>
                </div>
            )}
        </QueryState>
    );
}

function DetachDialog({
    incidentId,
    ticket,
    onClose,
}: {
    incidentId: string;
    ticket: IncidentTicket | null;
    onClose: () => void;
}) {
    const detach = useSupportMutation(
        (session, ticketId: string) => supportRequest(session, "DELETE", `/admin/support/incidents/${incidentId}/tickets/${ticketId}`),
        [["incidents"], ["incident", incidentId], ["tickets"], ["feed"]],
    );

    if (!ticket) return null;
    const closed = ticket.status === "closed";

    return (
        <InsetDialog
            open
            onOpenChange={(open) => {
                if (!open) {
                    detach.reset();
                    onClose();
                }
            }}
            width={400}
            title={`Detach #${ticket.number}?`}
            description="For a ticket that turned out to be something else."
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        size="sm"
                        disabled={detach.isPending}
                        onClick={() =>
                            detach.mutate(ticket.id, {
                                onSuccess: () => {
                                    toast.success(`Detached #${ticket.number}.`);
                                    onClose();
                                },
                            })
                        }
                    >
                        {detach.isPending ? <Spinner /> : <Split />}
                        Detach
                    </Button>
                </>
            }
        >
            <ul className="flex flex-col gap-1.5 text-[13px] leading-[18px]">
                <li className="flex items-start gap-2">
                    <Inbox className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    {closed ? "Stays closed. It only leaves this incident." : "Goes back to Open and Up for grabs."}
                </li>
                {!closed && ticket.ownership === "agent" && (
                    <li className="flex items-start gap-2">
                        <Bot className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        Frost owned it, so Frost hands off with reason not_this_incident.
                    </li>
                )}
            </ul>
            <ErrorNote error={detach.error} />
        </InsetDialog>
    );
}

function parseNumbers(text: string): number[] {
    const numbers = text
        .split(/[\s,]+/)
        .map((part) => part.replace(/^#/, ""))
        .filter((part) => /^\d+$/.test(part))
        .map(Number);
    return [...new Set(numbers)];
}

export function AddTicketsDialog({
    incidentId,
    open,
    onOpenChange,
}: {
    incidentId: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const [text, setText] = useState("");
    const [missing, setMissing] = useState<number[]>([]);
    const numbers = parseNumbers(text);

    const add = useSupportMutation(
        async (session, wanted: number[]) => {
            const found = await Promise.all(
                wanted.map(async (number) => {
                    let cursor: string | undefined;
                    for (;;) {
                        const page = await supportRequest<Page<TicketSummary>>(session, "GET", `/admin/support/tickets${query({ q: String(number), cursor })}`);
                        const ticket = page.items.find((item) => item.number === number);
                        if (ticket) return { number, ticket };
                        const last = page.items[page.items.length - 1];
                        if (!page.next || !last || last.number < number) return { number, ticket: null };
                        cursor = page.next;
                    }
                }),
            );
            const absent = found.filter((entry) => !entry.ticket).map((entry) => entry.number);
            setMissing(absent);
            if (absent.length > 0) return null;
            const ticketIds = found.map((entry) => entry.ticket!.id);
            const result = await supportRequest<{ joined: number }>(session, "POST", `/admin/support/incidents/${incidentId}/tickets`, {
                ticket_ids: ticketIds,
            });
            return { joined: result.joined, requested: new Set(ticketIds).size };
        },
        [["incidents"], ["incident", incidentId], ["tickets"], ["feed"]],
    );

    const close = (value: boolean) => {
        if (!value) {
            setText("");
            setMissing([]);
            add.reset();
        }
        onOpenChange(value);
    };

    const submit = () => {
        add.mutate(numbers, {
            onSuccess: (result) => {
                if (result === null) return;
                const { joined, requested } = result;
                const skipped = requested - joined;
                if (joined === 0) {
                    toast.warning(
                        requested === 1
                            ? "That ticket wasn't added. It's closed or already in this incident."
                            : "None of those tickets were added. They're closed or already in this incident.",
                    );
                } else if (skipped > 0) {
                    toast.warning(
                        `Added ${joined === 1 ? "1 ticket" : `${joined} tickets`}. Skipped ${skipped} that ${skipped === 1 ? "is" : "are"} closed or already in this incident.`,
                    );
                } else {
                    toast.success(joined === 1 ? "Added 1 ticket." : `Added ${joined} tickets.`);
                }
                close(false);
            },
        });
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={close}
            width={448}
            title="Add tickets"
            description="Each player gets the public message and the ticket moves to On hold. Frost keeps its tickets and answers follow-ups from the incident."
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={() => close(false)}>
                        Cancel
                    </Button>
                    <Button size="sm" onClick={submit} disabled={numbers.length === 0 || add.isPending}>
                        {add.isPending ? <Spinner /> : <Plus />}
                        {numbers.length > 1 ? `Add ${numbers.length} tickets` : "Add"}
                    </Button>
                </>
            }
        >
            <FormField
                label="Ticket numbers"
                htmlFor="incident-add-numbers"
                help="Separate them with spaces or commas, like #4870, #4871."
                error={missing.length > 0 ? `Couldn't find ${missing.map((number) => `#${number}`).join(", ")}.` : undefined}
            >
                <Input
                    id="incident-add-numbers"
                    value={text}
                    inputMode="numeric"
                    onChange={(event) => {
                        setText(event.target.value);
                        setMissing([]);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && numbers.length > 0) submit();
                    }}
                    placeholder="#4870"
                />
            </FormField>
            <ErrorNote error={add.error} />
        </InsetDialog>
    );
}
