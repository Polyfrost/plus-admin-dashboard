import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { RESOLUTION_LABELS, STAFF_RESOLUTIONS, resolutionLabel } from "@/lib/support/copy";
import type { Resolution, TicketDetail, TicketUpdate } from "@/lib/support/types";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTicket } from "./context";
import { playerName, postMessage, updateTicket } from "./composer/api";
import { resolveSender } from "./composer/bridge";

const HINTS: Partial<Record<Resolution, string>> = {
    fixed: "We fixed it or the problem is gone",
    answered: "A how-to or policy question, answered",
    user_error: "Setup or config they could fix themselves",
    third_party_mod: "A mod that isn't ours. Asks which one",
    player_setup: "Their hardware, drivers, Java or network",
    unsupported: "A setup or version we don't support",
    self_resolved: "They fixed it before we helped",
    bug_filed: "Our bug, with a linked GitHub issue",
    no_reply: "They stopped answering",
    wont_fix: "Not something we will change",
    not_support: "Business, appeals, suggestions",
    spam: "Spam, trolling or empty",
};

export function hasFiledIssue(ticket: TicketDetail): boolean | null {
    if (!ticket.issues) return null;
    return ticket.issues.some((issue) => issue.state !== "draft" && !issue.gone_at);
}

function initialResolution(ticket: TicketDetail, bugFiled: boolean): Resolution | null {
    const candidates = [ticket.resolution, ticket.suggested_resolution];
    for (const candidate of candidates) {
        if (!candidate || !STAFF_RESOLUTIONS.includes(candidate)) continue;
        if (candidate === "bug_filed" && !bugFiled) continue;
        return candidate;
    }
    return null;
}

export function ResolveDialog() {
    const { ticket, refresh, resolve, composer } = useTicket();
    const session = useSession();
    const intent = resolve.intent;
    const bugFiled = hasFiledIssue(ticket) === true;
    const latest = useRef({ ticket, bugFiled });
    latest.current = { ticket, bugFiled };

    const [resolution, setResolution] = useState<Resolution | null>(null);
    const [detail, setDetail] = useState("");
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    useEffect(() => {
        if (!intent) return;
        const current = latest.current;
        const picked = initialResolution(current.ticket, current.bugFiled);
        setResolution(picked);
        setDetail(picked === "third_party_mod" ? (current.ticket.resolution_detail ?? "") : "");
        setSent(false);
        setError(null);
        setBusy(false);
    }, [intent, ticket.id]);

    const closing = intent === "close";
    const sending = intent === "send_and_resolve" && !sent;
    const keepsResolution = closing && ticket.status === "resolved" && !!ticket.resolution;
    const player = playerName(ticket);
    const needsDetail = resolution === "third_party_mod";
    const ready = !busy && (resolution !== null || keepsResolution) && (!needsDetail || detail.trim().length > 0);

    const title = closing ? "Close ticket" : intent === "send_and_resolve" ? "Send and resolve" : "Resolve ticket";
    const description = closing
        ? `A closed ticket takes no more replies. If ${player} writes again, that starts a new ticket.`
        : intent === "send_and_resolve"
          ? sent
              ? "Your reply went out. Pick a resolution to finish."
              : `Your reply goes out, then the ticket is marked resolved. A reply from ${player} reopens it.`
          : `A reply from ${player} reopens it.`;
    const action = closing ? "Close ticket" : sending ? "Send and resolve" : "Resolve";

    const confirm = async () => {
        if (!ready || !intent) return;
        setBusy(true);
        setError(null);
        try {
            if (sending) {
                const sender = resolveSender(ticket.id);
                if (sender) {
                    await sender();
                } else if (composer.text.trim()) {
                    await postMessage(session, ticket.id, { content: composer.text.trim(), internal: false });
                    composer.setText("");
                }
                setSent(true);
            }
            const body: TicketUpdate = { status: closing ? "closed" : "resolved" };
            if (resolution) {
                body.resolution = resolution;
                if (resolution === "third_party_mod") body.resolution_detail = detail.trim();
            }
            await updateTicket(session, ticket.id, body);
            toast.success(closing ? "Closed" : `Resolved as ${resolutionLabel(resolution ?? ticket.resolution)}`);
            await refresh();
            resolve.close();
        } catch (caught) {
            setError(caught);
        } finally {
            setBusy(false);
        }
    };

    return (
        <InsetDialog
            open={intent !== null}
            onOpenChange={(open) => !open && !busy && resolve.close()}
            title={title}
            description={description}
            width={560}
            scrim="dim"
            footerLeft={
                <>
                    <Info className="size-3 shrink-0" aria-hidden />
                    Mods in the OneClient bundle are Bug filed on that project
                </>
            }
            footer={
                <>
                    <Button variant="outline" onClick={resolve.close} disabled={busy}>
                        Cancel
                    </Button>
                    <Button onClick={() => void confirm()} disabled={!ready}>
                        {busy ? <Spinner /> : <Check />}
                        {action}
                    </Button>
                </>
            }
        >
            {keepsResolution && (
                <p className="text-sm text-muted-foreground">
                    It keeps its resolution, {resolutionLabel(ticket.resolution)}, unless you pick another.
                </p>
            )}
            <div role="radiogroup" aria-label="Resolution" className="grid gap-1.5 sm:grid-cols-2">
                {STAFF_RESOLUTIONS.map((value) => {
                    const locked = value === "bug_filed" && !bugFiled;
                    const on = resolution === value;
                    return (
                        <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            disabled={locked || busy}
                            onClick={() => setResolution(on && keepsResolution ? null : value)}
                            className={cn(
                                "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-[13px] leading-[18px] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                                on ? "border-primary bg-primary/7" : "hover:bg-muted/50",
                                locked && "cursor-not-allowed opacity-50 hover:bg-transparent",
                            )}
                        >
                            <span
                                aria-hidden
                                className={cn(
                                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border bg-input/30",
                                    on ? "border-primary" : "border-input",
                                )}
                            >
                                {on && <span className="size-2 rounded-full bg-primary" />}
                            </span>
                            <span className="flex min-w-0 flex-col">
                                <span className="text-sm leading-5 font-medium">{RESOLUTION_LABELS[value]}</span>
                                <span className="text-xs leading-4 text-muted-foreground">
                                    {locked ? "Link a GitHub issue first" : HINTS[value]}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>
            {needsDetail && (
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="resolve-mod">Which mod?</Label>
                    <Input
                        id="resolve-mod"
                        value={detail}
                        maxLength={200}
                        placeholder="The mod's name, like Krypton"
                        onChange={(event) => setDetail(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                event.preventDefault();
                                void confirm();
                            }
                        }}
                        disabled={busy}
                        aria-required
                    />
                </div>
            )}
            <ErrorNote error={error} />
        </InsetDialog>
    );
}
