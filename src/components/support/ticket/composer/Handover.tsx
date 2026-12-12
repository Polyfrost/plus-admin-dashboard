import { ArrowRightLeft, Hourglass } from "lucide-react";
import { ago } from "@/lib/support/format";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import type { HandoverRequest } from "@/lib/support/types";

export type { HandoverRequest };

export function HandoverAsked({
    request,
    onKeep,
    onHandOver,
    busy,
    error,
}: {
    request: HandoverRequest;
    onKeep: () => void;
    onHandOver: () => void;
    busy: boolean;
    error: unknown;
}) {
    return (
        <div className="flex flex-col gap-2 rounded-lg border bg-popover px-4 py-3.5 text-[13px] text-popover-foreground">
            <div className="flex flex-wrap items-start gap-2.5">
                <ArrowRightLeft className="mt-px size-4 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0 flex-1">
                    <div className="font-medium">{request.requester_name ?? "Someone"} asked to take over</div>
                    <div className="mt-0.5 text-muted-foreground">Asked {ago(request.created_at)}</div>
                </div>
                <span className="flex gap-1.5 self-center">
                    <Button size="sm" variant="ghost" onClick={onKeep} disabled={busy}>
                        Keep
                    </Button>
                    <Button size="sm" onClick={onHandOver} disabled={busy}>
                        {busy && <Spinner className="size-3" />}
                        Hand over
                    </Button>
                </span>
            </div>
            <ErrorNote error={error} />
        </div>
    );
}

export function HandoverWaiting({ owner }: { owner: string | null }) {
    return (
        <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-dashed px-3 py-2 text-[13px] text-muted-foreground"
        >
            <Hourglass className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
                Waiting for {owner ?? "the owner"} to hand it over. Your reply stays here until they do.
            </span>
        </div>
    );
}
