import { useEffect, useState } from "react";
import { toast } from "sonner";
import { errorText, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import { REQUEST_KINDS, REQUEST_LABELS } from "@/lib/support/copy";
import { clockInline } from "@/lib/support/format";
import type { RequestKind, SupportRequest } from "@/lib/support/types";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { BottomSheet } from "@/components/support/ticket/header/BottomSheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

function latestByKind(requests: SupportRequest[]): Map<RequestKind, SupportRequest> {
    const map = new Map<RequestKind, SupportRequest>();
    for (const request of requests) {
        if (request.status === "cancelled") continue;
        const current = map.get(request.kind);
        if (!current || new Date(request.created_at) > new Date(current.created_at)) map.set(request.kind, request);
    }
    return map;
}

function stateText(request: SupportRequest): string {
    if (request.status === "fulfilled") return request.fulfilled_at ? `Sent ${clockInline(request.fulfilled_at)}` : "Sent";
    if (request.status === "declined") return "Declined";
    return "Open";
}

export function RequestSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket } = useTicket();
    const [picked, setPicked] = useState<ReadonlySet<RequestKind>>(() => new Set());
    const add = useSupportMutation<RequestKind[]>(
        (session, kinds) => supportRequest(session, "POST", ticketPath(ticket.id, "/requests"), { kinds }),
        [["ticket", ticket.id]],
    );
    const latest = latestByKind(ticket.requests ?? []);
    const player = ticket.contact_name || ticket.contact?.display_name || "the player";

    useEffect(() => {
        if (open) setPicked(new Set());
    }, [open]);

    const toggle = (kind: RequestKind, on: boolean) =>
        setPicked((current) => {
            const next = new Set(current);
            if (on) next.add(kind);
            else next.delete(kind);
            return next;
        });

    const submit = () => {
        const kinds = REQUEST_KINDS.filter((kind) => picked.has(kind));
        if (!kinds.length) return;
        add.mutate(kinds, {
            onSuccess: () => {
                toast.success(kinds.length === 1 ? `Asked for ${REQUEST_LABELS[kinds[0]].toLowerCase()}.` : `Asked for ${kinds.length} files.`);
                onOpenChange(false);
            },
            onError: (error) => toast.error(errorText(error)),
        });
    };

    return (
        <BottomSheet
            open={open}
            onOpenChange={onOpenChange}
            title={`Request from ${player}`}
            description="A matching file fulfils it on its own."
            bodyClassName="gap-0.5"
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={submit} disabled={picked.size === 0 || add.isPending}>
                        {add.isPending && <Spinner />}
                        {picked.size > 0 ? `Request ${picked.size}` : "Request"}
                    </Button>
                </>
            }
        >
            {REQUEST_KINDS.map((kind) => {
                const request = latest.get(kind);
                const asked = request?.status === "open";
                const id = `request-${kind}`;
                return (
                    <label key={kind} htmlFor={id} className="flex min-h-10 items-center gap-1.5 rounded-md px-1.5 py-1 text-sm">
                        <Checkbox
                            id={id}
                            checked={asked || picked.has(kind)}
                            disabled={asked || add.isPending}
                            onCheckedChange={(value) => toggle(kind, value === true)}
                            className="disabled:opacity-100"
                        />
                        <span>{REQUEST_LABELS[kind]}</span>
                        {request && <span className="ml-auto pl-4 text-xs text-muted-foreground">{stateText(request)}</span>}
                    </label>
                );
            })}
            <ErrorNote error={add.error} />
        </BottomSheet>
    );
}
