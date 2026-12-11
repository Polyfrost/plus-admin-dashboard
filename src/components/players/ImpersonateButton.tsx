import { useState } from "react";
import { Check, Copy, ExternalLink, UserCog } from "lucide-react";
import { toast } from "sonner";
import { useRequiredMe, useSession } from "@/lib/session";
import { has, Perm } from "@/lib/permissions";
import { useAdminMutation } from "@/lib/store-api";
import type { PlayerSummary } from "@/lib/players-api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ErrorBanner, Field } from "@/components/store/shared";

const MAX_REASON = 500;

interface Impersonation {
    token: string;
    expires_at: string;
}

/** Administrators only: mints a one hour player token for trying endpoints in the API docs. */
export function ImpersonateButton({ player }: { player: Pick<PlayerSummary, "uuid" | "username"> }) {
    const me = useRequiredMe();
    const session = useSession();
    const [open, setOpen] = useState(false);
    const [copied, setCopied] = useState(false);
    const [reason, setReason] = useState("");
    const mint = useAdminMutation(
        (given: string) => ({ method: "POST", path: `/v1/admin/players/${player.uuid}/impersonate`, body: { reason: given } }),
        ["impersonate"],
    );
    if (!has(me.permissions, Perm.ADMINISTRATOR)) return null;

    const name = player.username ?? player.uuid;
    const issued = mint.data as Impersonation | undefined;
    const close = () => {
        setOpen(false);
        setCopied(false);
        setReason("");
        mint.reset();
    };
    const trimmed = reason.trim();

    return (
        <>
            <Button variant="outline" onClick={() => setOpen(true)}>
                <UserCog />
                Sign in as
            </Button>
            <Dialog open={open} onOpenChange={(next) => !next && close()}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Sign in as {name}</DialogTitle>
                        <DialogDescription>
                            {issued
                                ? `A player token for ${name}, valid until ${new Date(issued.expires_at).toLocaleString()}. Paste it into Authorize in the API docs.`
                                : `Mints a one hour token that acts as ${name} (without their dashboard roles).`}
                        </DialogDescription>
                    </DialogHeader>
                    {issued ? (
                        <code className="block rounded-md border p-3 font-mono text-xs break-all select-all">{issued.token}</code>
                    ) : (
                        <Field label="Reason" help="Required. It goes in the staff access log with your name.">
                            <Textarea
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                maxLength={MAX_REASON}
                                rows={3}
                                placeholder="For example, checking a bug they reported"
                                autoFocus
                            />
                        </Field>
                    )}
                    <ErrorBanner error={mint.error} />
                    <DialogFooter>
                        {issued ? (
                            <>
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        void navigator.clipboard?.writeText(issued.token).then(() => {
                                            setCopied(true);
                                            toast.success("Copied the token");
                                        });
                                    }}
                                >
                                    {copied ? <Check /> : <Copy />}
                                    {copied ? "Copied" : "Copy token"}
                                </Button>
                                <Button asChild>
                                    <a href={`${session.env}/v1/swagger`} target="_blank" rel="noreferrer">
                                        <ExternalLink />
                                        Open API docs
                                    </a>
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button variant="outline" onClick={close}>Cancel</Button>
                                <Button onClick={() => mint.mutate(trimmed)} disabled={mint.isPending || !trimmed}>
                                    Mint token
                                </Button>
                            </>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
