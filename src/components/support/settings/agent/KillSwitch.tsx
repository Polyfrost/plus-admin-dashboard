import { useState } from "react";
import { EyeOff, History, Inbox, Power, Sparkles, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useSupportAccess } from "@/lib/support/access";
import { Button } from "@/components/ui/button";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { AdaptiveDialog } from "@/components/support/tools/mobile";
import { useAgentSettings, useAgentStatus, useSaveAgent, type AgentConfig } from "@/components/support/settings/agent/data";
import { Card, Head } from "@/components/support/settings/agent/ui";

function KillDialog({ open, onOpenChange, on }: { open: boolean; onOpenChange: (open: boolean) => void; on: boolean }) {
    const save = useSaveAgent();
    const status = useAgentStatus().data;
    const access = useSupportAccess();

    const confirm = () => {
        save.mutate(
            { patch: { enabled: !on } },
            {
                onSuccess: () => {
                    onOpenChange(false);
                    toast.success(on ? "Frost is off. Every mode stays as it was." : "Frost is back on. The modes apply again.");
                },
            },
        );
    };

    const waiting = status ? `${status.waiting_on_support} ${status.waiting_on_support === 1 ? "ticket" : "tickets"} Frost owns that wait` : "Tickets Frost owns that wait";
    const others = status ? `${status.other_owned} more of Frost's tickets` : "Frost's other tickets";

    return (
        <AdaptiveDialog
            open={open}
            onOpenChange={onOpenChange}
            width={420}
            title={on ? "Turn Frost off everywhere?" : "Turn Frost back on?"}
            description={on ? "Takes effect on Frost's next request." : "Every category and project mode applies again from Frost's next request."}
            footerLeft={
                on ? undefined : (
                    <>
                        <History className="size-3" />
                        Logged in History as {access.username ?? "you"}
                    </>
                )
            }
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button variant={on ? "destructive" : "default"} onClick={confirm} disabled={save.isPending}>
                        {save.isPending ? <Spinner /> : <Power />}
                        {on ? "Turn Frost off" : "Turn Frost on"}
                    </Button>
                </>
            }
        >
            {on ? (
                <div className="flex flex-col gap-2 text-[13px] leading-[18px]">
                    <div className="flex items-start gap-2">
                        <Inbox className="mt-0.5 size-3.5 shrink-0" />
                        <span>{waiting} on support go Up for grabs, each with a system note and a panel feed post.</span>
                    </div>
                    <div className="flex items-start gap-2">
                        <EyeOff className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                            {others} that wait on the player, are on hold or are solved go Up for grabs quietly, with a system note and no feed
                            post. Held replies are dropped.
                        </span>
                    </div>
                    <div className="flex items-start gap-2">
                        <UserRound className="mt-0.5 size-3.5 shrink-0" />
                        <span>Players get no extra message.</span>
                    </div>
                    <div className="flex items-start gap-2">
                        <Sparkles className="mt-0.5 size-3.5 shrink-0" />
                        <span>New tickets get the welcome with no AI line.</span>
                    </div>
                </div>
            ) : (
                <p className="text-[13px] leading-[18px]">
                    Frost picks up new tickets again in every category and project that isn't off. Tickets already handed to staff stay with
                    them.
                </p>
            )}
            <ErrorNote error={save.error} />
        </AdaptiveDialog>
    );
}

export function KillSwitchButton({ size }: { size?: "sm" } = {}) {
    const settings = useAgentSettings();
    const access = useSupportAccess();
    const [open, setOpen] = useState(false);
    if (!settings.data || !access.manage) return null;
    const on = settings.data.enabled;
    return (
        <>
            <Button variant={on ? "destructive" : "default"} size={size} onClick={() => setOpen(true)} data-kill-switch>
                <Power />
                {on ? "Turn Frost off" : "Turn Frost on"}
            </Button>
            <KillDialog open={open} onOpenChange={setOpen} on={on} />
        </>
    );
}

export function KillSwitchCard({ config, canEdit, highlight }: { config: AgentConfig; canEdit: boolean; highlight?: boolean }) {
    const [open, setOpen] = useState(false);
    const on = config.enabled;
    return (
        <Card setting="support_agent.enabled" className={highlight ? "ring-2 ring-primary" : undefined}>
            <Head icon={<Power />} title="Kill switch" />
            <p className="mt-1.5 text-xs leading-4 text-muted-foreground">
                {on
                    ? "Turns Frost off on its next request. Its tickets waiting on support go Up for grabs with a note."
                    : "Frost is off. Turning it back on restores every category and project mode."}
            </p>
            {canEdit && (
                <div className="mt-2.5">
                    <Button variant={on ? "destructive" : "default"} size="sm" onClick={() => setOpen(true)} data-kill-switch>
                        <Power />
                        {on ? "Turn Frost off" : "Turn Frost on"}
                    </Button>
                </div>
            )}
            <KillDialog open={open} onOpenChange={setOpen} on={on} />
        </Card>
    );
}
