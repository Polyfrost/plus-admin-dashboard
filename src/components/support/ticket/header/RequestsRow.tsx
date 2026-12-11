import { Check, ChevronDown, Clock, Info, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { errorText, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import { REQUEST_KINDS, REQUEST_LABELS } from "@/lib/support/copy";
import { clockInline } from "@/lib/support/format";
import type { RequestKind, SupportRequest } from "@/lib/support/types";
import { Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { TkChip } from "@/components/support/ticket/ui";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function latestByKind(requests: SupportRequest[]): Map<RequestKind, SupportRequest> {
    const map = new Map<RequestKind, SupportRequest>();
    for (const request of requests) {
        if (request.status === "cancelled") continue;
        const current = map.get(request.kind);
        if (!current || new Date(request.created_at) > new Date(current.created_at)) map.set(request.kind, request);
    }
    return map;
}

export function RequestsRow() {
    const { ticket } = useTicket();
    const requests = (ticket.requests ?? []).filter((request) => request.status !== "cancelled");
    const add = useSupportMutation<RequestKind>(
        (session, kind) => supportRequest(session, "POST", ticketPath(ticket.id, "/requests"), { kinds: [kind] }),
        [["ticket", ticket.id]],
    );
    const cancel = useSupportMutation<string>(
        (session, id) => supportRequest(session, "DELETE", ticketPath(ticket.id, `/requests/${id}`)),
        [["ticket", ticket.id]],
    );
    const manage = ticket.can_manage && ticket.status !== "closed";
    if (!requests.length && !manage) return null;
    const latest = latestByKind(requests);

    const ask = (kind: RequestKind) => {
        const request = latest.get(kind);
        if (request?.status === "open") {
            toast(`Already waiting on the ${REQUEST_LABELS[kind].toLowerCase()}.`);
            return;
        }
        add.mutate(kind, {
            onSuccess: () => toast.success(`Asked for ${REQUEST_LABELS[kind].toLowerCase()}.`),
            onError: (error) => toast.error(errorText(error)),
        });
    };

    return (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="w-[62px] shrink-0 text-xs text-muted-foreground">Requests</span>
            {requests.map((request) => (
                <TkChip
                    key={request.id}
                    tone={request.status === "fulfilled" ? "done" : request.status === "open" ? "req" : "default"}
                    icon={request.status === "fulfilled" ? <Check /> : request.status === "open" ? <Clock /> : <X />}
                    className={cn(request.status === "declined" && "text-muted-foreground")}
                    title={`Asked ${clockInline(request.created_at)}${request.requested_by_name ? ` by ${request.requested_by_name}` : request.agent ? " by the agent" : ""}`}
                >
                    {REQUEST_LABELS[request.kind]}
                    {request.status === "open" && " · open"}
                    {request.status === "declined" && " · declined"}
                    {manage && request.status === "open" && (
                        <button
                            type="button"
                            className="-mr-1 inline-flex w-0 items-center overflow-hidden rounded-sm group-hover/chip:w-4 focus-visible:w-4 hover:bg-muted"
                            aria-label={`Cancel the request for ${REQUEST_LABELS[request.kind]}`}
                            disabled={cancel.isPending}
                            onClick={() =>
                                cancel.mutate(request.id, {
                                    onSuccess: () => toast.success("Request cancelled."),
                                    onError: (error) => toast.error(errorText(error)),
                                })
                            }
                        >
                            {cancel.isPending && cancel.variables === request.id ? <Spinner className="size-3" /> : <X className="size-3" />}
                        </button>
                    )}
                </TkChip>
            ))}
            {manage && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="xs" disabled={add.isPending}>
                            {add.isPending ? <Spinner className="size-3" /> : <Plus />}
                            Request log
                            <ChevronDown />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-[260px]">
                        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Request from the player</DropdownMenuLabel>
                        {REQUEST_KINDS.map((kind) => {
                            const request = latest.get(kind);
                            return (
                                <DropdownMenuItem key={kind} onSelect={() => ask(kind)}>
                                    <Check className={cn("size-3.5", !request && "invisible")} />
                                    <span className="flex-1">{REQUEST_LABELS[kind]}</span>
                                    {request && (
                                        <span className="pl-4 text-xs text-muted-foreground">
                                            {request.status === "fulfilled" && request.fulfilled_at
                                                ? `Sent ${clockInline(request.fulfilled_at)}`
                                                : request.status === "declined"
                                                  ? "Declined"
                                                  : "Open"}
                                        </span>
                                    )}
                                </DropdownMenuItem>
                            );
                        })}
                        <DropdownMenuSeparator />
                        <p className="flex min-h-7 items-center gap-1.5 px-1.5 py-1 text-sm opacity-50">
                            <Info className="size-4 shrink-0 text-muted-foreground" />
                            A matching file fulfils a request
                        </p>
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </div>
    );
}
