import { useEffect, useState } from "react";
import { ChevronDown, Pause, Wrench } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { errorText, supportRequest, ticketPath } from "@/lib/support/api";
import { useStreamEvent } from "@/lib/support/events";
import { Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { useAction, useCanWrite } from "@/components/support/ticket/sidebar/common";
import { personaName, type TicketExtras } from "@/components/support/ticket/timeline/lib";
import { NO_STEPS, addStep, currentSteps, type AgentStep } from "@/components/support/ticket/timeline/steps";
import { AgentAvatar } from "@/components/support/ticket/ui";
import { Button } from "@/components/ui/button";

const LATEST = 3;

/** Stays mounted between turns, since a turn's first steps can arrive before the ticket says it's running. */
export function AgentTurn() {
    const { ticket } = useTicket();
    const [turn, setTurn] = useState(NO_STEPS);
    const [open, setOpen] = useState(false);
    const canWrite = useCanWrite();
    const action = useAction();
    const typing = !!ticket.agent_typing;

    useStreamEvent((name, data) => {
        if (name === "agent_progress" && data.ticket_id === ticket.id) setTurn((state) => addStep(state, data));
    });
    useEffect(() => {
        if (!typing) return;
        return () => setOpen(false);
    }, [typing]);

    if (!typing) return null;
    const persona = personaName(ticket);
    const paused = !!ticket.agent_paused_until && new Date(ticket.agent_paused_until).getTime() > Date.now();
    const startedAt = (ticket as TicketExtras).agent_turn_started_at ?? null;
    const all = currentSteps(turn, startedAt);
    const steps = open ? all : all.slice(-LATEST);

    const pause = () =>
        void action
            .run("pause", (session) => supportRequest(session, "PUT", ticketPath(ticket.id, "/agent-pause")))
            .then((result) =>
                result.ok ? toast.success(`${persona} is paused on this ticket for 30 minutes.`) : toast.error(errorText(result.error)),
            );

    return (
        <div className="flex max-w-[78%] flex-row-reverse gap-2 self-end">
            <AgentAvatar />
            <div className="flex min-w-0 flex-col items-end gap-1">
                <div className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
                    {canWrite && ticket.ownership === "agent" && !paused && (
                        <Button size="xs" variant="outline" disabled={action.busy !== null} onClick={pause}>
                            {action.busy === "pause" ? <Spinner /> : <Pause />}
                            Pause 30 m
                        </Button>
                    )}
                    <TurnClock since={startedAt} />
                    <b className="font-medium text-foreground" role="status">
                        {persona}
                        <span className="sr-only"> is working on a reply</span>
                    </b>
                </div>
                <div className="flex max-w-full flex-col gap-1.5 rounded-2xl rounded-bl-[4px] bg-card px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--border)]">
                    {steps.length > 0 && (
                        <ol className={cn("flex min-w-0 flex-col gap-1 text-xs leading-4", open && "max-h-80 overflow-y-auto")}>
                            {steps.map((step) => (
                                <Step key={step.id} step={step} open={open} />
                            ))}
                        </ol>
                    )}
                    {all.length > 0 && (
                        <button
                            type="button"
                            className="inline-flex items-center gap-1 self-start text-xs text-muted-foreground hover:text-foreground"
                            aria-expanded={open}
                            onClick={() => setOpen((value) => !value)}
                        >
                            <ChevronDown className={cn("size-3", open && "rotate-180")} />
                            {open ? "Show less" : "Show the whole turn"}
                        </button>
                    )}
                    <span className="inline-flex items-center gap-[3px]" aria-hidden>
                        <i className="size-1.5 animate-bounce rounded-full bg-muted-foreground" />
                        <i className="size-1.5 animate-bounce rounded-full bg-muted-foreground opacity-70 [animation-delay:150ms]" />
                        <i className="size-1.5 animate-bounce rounded-full bg-muted-foreground opacity-40 [animation-delay:300ms]" />
                    </span>
                </div>
            </div>
        </div>
    );
}

function Step({ step, open }: { step: AgentStep; open: boolean }) {
    return (
        <li className={cn("flex min-w-0 gap-1.5", step.kind === "text" ? "text-foreground" : "text-muted-foreground", step.kind === "thinking" && "italic")}>
            {step.kind === "tool" && <Wrench className="mt-0.5 size-3 shrink-0" aria-label="Tool" />}
            <span className={cn("min-w-0", open ? "break-words whitespace-pre-wrap" : "truncate")}>{step.text}</span>
        </li>
    );
}

function TurnClock({ since }: { since: string | null }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!since) return;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [since]);
    if (!since) return <span>Turn running</span>;
    const seconds = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
    const label = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    return <span className="tabular-nums">Turn running · {label}</span>;
}
