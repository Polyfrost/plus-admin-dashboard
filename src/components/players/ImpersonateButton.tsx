import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Lock, LogIn } from "lucide-react";
import { useRequiredMe, useSession } from "@/lib/session";
import { has, Perm } from "@/lib/permissions";
import { useAdminMutation } from "@/lib/store-api";
import type { PlayerSummary } from "@/lib/players-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ErrorBanner } from "@/components/store/shared";
import { rememberToken, type ImpersonationMode, type IssuedToken } from "@/components/moderation/impersonations";

const MAX_REASON = 500;

interface MintRequest {
    reason: string;
    mode: ImpersonationMode;
    full_reason?: string;
}

/** Administrators only: mints a one hour player token for trying endpoints in the API docs. */
export function ImpersonateButton({ player }: { player: Pick<PlayerSummary, "uuid" | "username"> }) {
    const me = useRequiredMe();
    const session = useSession();
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState("");
    const [mode, setMode] = useState<ImpersonationMode>("read_only");
    const [fullReason, setFullReason] = useState("");
    const mint = useAdminMutation(
        (body: MintRequest) => ({ method: "POST", path: `/v1/admin/players/${player.uuid}/impersonate`, body }),
        ["impersonations"],
    );
    if (!has(me.permissions, Perm.ADMINISTRATOR)) return null;

    const name = player.username ?? player.uuid;
    const close = () => {
        setOpen(false);
        setReason("");
        setMode("read_only");
        setFullReason("");
        mint.reset();
    };
    const trimmed = reason.trim();
    const trimmedFull = fullReason.trim();
    const ready = !!trimmed && (mode === "read_only" || !!trimmedFull);
    const start = () =>
        mint.mutate(mode === "full" ? { reason: trimmed, mode, full_reason: trimmedFull } : { reason: trimmed, mode }, {
            onSuccess: (issued) => {
                rememberToken(queryClient, session.env, player.uuid, issued as IssuedToken);
                close();
            },
        });

    return (
        <>
            <Button variant="outline" onClick={() => setOpen(true)}>
                <LogIn />
                Sign in as
            </Button>
            <Dialog open={open} onOpenChange={(next) => !next && !mint.isPending && close()}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Sign in as {name}?</DialogTitle>
                        <DialogDescription>
                            You get a token that works as {name} for one hour, or until you end it. {name} isn't told.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-3.5">
                        <RequiredField label="Reason" help="Saved to the access log with your name.">
                            <Textarea
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                maxLength={MAX_REASON}
                                rows={2}
                                autoFocus
                            />
                        </RequiredField>
                        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Mode">
                            <span className="text-sm font-medium">Mode</span>
                            <ModeOption value="read_only" current={mode} onPick={setMode} title="Read only">
                                Look only. Nothing can be changed. {name}'s friends don't see them come online, and no read markers move.
                            </ModeOption>
                            <ModeOption
                                value="full"
                                current={mode}
                                onPick={setMode}
                                title="Allow changes"
                                extra={
                                    mode === "full" && (
                                        <RequiredField label="Why do you need to make changes?" className="mt-2.5">
                                            <Textarea
                                                value={fullReason}
                                                onChange={(event) => setFullReason(event.target.value)}
                                                maxLength={MAX_REASON}
                                                rows={2}
                                            />
                                        </RequiredField>
                                    )
                                }
                            >
                                Act as {name} and change things. Every change is logged with your name, and messages you send show "Sent by
                                Polyfrost staff" to others.
                            </ModeOption>
                        </div>
                        <div className="rounded-lg border p-3 text-[13px] leading-[18px]">
                            <div className="flex items-center gap-1.5 font-medium">
                                <Lock className="size-3.5" />
                                Blocked even with changes allowed
                            </div>
                            <p className="mt-1 text-muted-foreground">
                                Deleting the account, store checkout, redeeming gift codes, linking or unlinking accounts (Discord too), and
                                creating other tokens.
                            </p>
                        </div>
                    </div>
                    <ErrorBanner error={mint.error} />
                    <DialogFooter className="items-center">
                        <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Bell className="size-3" />
                            Admins get an alert
                        </span>
                        <Button variant="outline" onClick={close} disabled={mint.isPending}>
                            Cancel
                        </Button>
                        <Button onClick={start} disabled={mint.isPending || !ready}>
                            <LogIn />
                            Sign in as {name}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function RequiredField({ label, help, className, children }: { label: string; help?: string; className?: string; children: ReactNode }) {
    return (
        <label className={cn("flex flex-col gap-1.5 text-sm", className)}>
            <span className="font-medium">
                {label} <span className="font-normal text-muted-foreground">(required)</span>
            </span>
            {children}
            {help && <span className="text-xs text-muted-foreground">{help}</span>}
        </label>
    );
}

function ModeOption({
    value,
    current,
    onPick,
    title,
    extra,
    children,
}: {
    value: ImpersonationMode;
    current: ImpersonationMode;
    onPick: (mode: ImpersonationMode) => void;
    title: string;
    extra?: ReactNode;
    children: ReactNode;
}) {
    const selected = current === value;
    return (
        <div className={cn("flex flex-col rounded-lg border p-3", selected && "border-primary bg-primary/[0.07]")}>
            <label className="flex cursor-pointer items-start gap-2.5">
                <input
                    type="radio"
                    name="impersonation-mode"
                    value={value}
                    checked={selected}
                    onChange={() => onPick(value)}
                    className="peer sr-only"
                />
                <span
                    aria-hidden
                    className={cn(
                        "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-input bg-input/30 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
                        selected && "border-primary",
                    )}
                >
                    {selected && <span className="size-2 rounded-full bg-primary" />}
                </span>
                <span className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">{title}</span>
                    <span className="text-xs text-muted-foreground">{children}</span>
                </span>
            </label>
            {extra && <div className="pl-[26px]">{extra}</div>}
        </div>
    );
}
