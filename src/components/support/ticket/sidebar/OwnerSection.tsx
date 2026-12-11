import { useMemo, useState } from "react";
import { ArrowRightLeft, Bot, BotMessageSquare, Check, ChevronDown, Eye, Hand, LoaderCircle, Pause, Play, UserCheck, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { errorText, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import { isMe } from "@/lib/support/access";
import { handoffLabel } from "@/lib/support/copy";
import { DAY, HOUR, ago, age, clock, since, until } from "@/lib/support/format";
import type { TicketDetail, TicketEvent } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";
import { Chip, ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { AgentAvatar, StaffAvatar, TkBadge } from "@/components/support/ticket/ui";
import { useTicket } from "@/components/support/ticket/context";
import { draftHeldForLinks } from "@/components/support/ticket/timeline/lib";
import { Block, notBuiltError, putTicket, useAction, useCanWrite, useNow } from "@/components/support/ticket/sidebar/common";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { useAgentLimits } from "@/components/support/queue/data";
import { usePhoneSheet, useSidebarDialogOpen, useTrackSidebarDialog } from "@/components/support/ticket/sidebar/ui";

const RELEASE_AFTER = 36 * HOUR;

function releaseAt(ticket: TicketDetail): string | null {
    if (ticket.releases_at) return ticket.releases_at;
    if (!ticket.owned_at) return null;
    const visible = ticket.messages.filter((message) => !message.internal && !message.deleted_at && message.created_at >= ticket.owned_at!);
    const lastOwner = visible.filter((message) => message.author_kind === "staff" && message.author_user_id === ticket.assignee_id).at(-1);
    const lastContact = ticket.messages.filter((message) => message.author_kind === "contact" && !message.deleted_at).at(-1);
    if (lastOwner && (!lastContact || lastContact.created_at <= lastOwner.created_at)) return null;
    const from = [ticket.owned_at, lastContact?.created_at].filter((value): value is string => !!value).sort().at(-1)!;
    return new Date(new Date(from).getTime() + RELEASE_AFTER).toISOString();
}

function releaseLeft(iso: string, now: number): string {
    const ms = new Date(iso).getTime() - now;
    if (ms > HOUR && ms < 2 * DAY) return `${Math.round(ms / HOUR)} h`;
    return until(iso, now);
}

function latest(events: TicketEvent[], kind: string, match?: (event: TicketEvent) => boolean): TicketEvent | undefined {
    for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index];
        if (event.kind === kind && (!match || match(event))) return event;
    }
    return undefined;
}

export function OwnerSection() {
    const { ticket, access, mine, claim, composer, selection } = useTicket();
    const canWrite = useCanWrite();
    const now = useNow();
    const action = useAction();
    const [handBack, setHandBack] = useState(false);
    const [assignById, setAssignById] = useState(false);
    useTrackSidebarDialog(handBack || assignById);
    const compact = useSidebarDialogOpen() || selection.active;
    const phone = usePhoneSheet();
    const limits = useAgentLimits(ticket.ownership === "agent" && access.manage);
    const replyCap = limits.data?.caps?.replies_per_ticket ?? 10;

    const persona = ticket.persona ?? "Frost";
    const ownership = ticket.ownership;
    const owned = ownership === "claimed" || ownership === "assigned";
    const agent = ownership === "agent";
    const ownerIsMe = owned && (mine || isMe(access, ticket.assignee_id, ticket.assignee_name));
    const ownerName = ownerIsMe ? "You" : ticket.assignee_name ?? (ticket.assignee_id ? `Staff #${ticket.assignee_id}` : "Someone");

    const releasing = ownership === "claimed" && ticket.status === "open" && !ticket.escalated_at && !ticket.snoozed_until ? releaseAt(ticket) : null;
    const lastOwnerReply = ticket.owner_last_reply_at ?? ticket.owned_at ?? null;
    const stale =
        ownership === "assigned" &&
        (ticket.owner_away === true || (ticket.status === "open" && !!lastOwnerReply && since(lastOwnerReply, now) >= RELEASE_AFTER));

    const pausedUntil = ticket.agent_paused_until && new Date(ticket.agent_paused_until).getTime() > now ? ticket.agent_paused_until : null;
    const pauseEvent = latest(ticket.events, "pause");
    const pausedBy = pauseEvent?.actor_name ?? null;

    const canRelease = canWrite && owned && (ownerIsMe || access.assign);
    const canTakeOver = canWrite && ((agent && access.manage) || (owned && !ownerIsMe && access.assign));
    const othersTicket = canWrite && owned && !ownerIsMe;
    const canAssignOthers = canWrite && access.assign;
    const canAssignSelf = canWrite && access.assign && !ownerIsMe && !agent;
    const draftWaiting = !!ticket.draft_ready || ticket.messages.some((message) => message.draft_state === "pending" && !message.deleted_at);
    const draftHeld = draftHeldForLinks(ticket);
    const askedHandover = (ticket.handover_requests ?? []).some((request) => isMe(access, request.requester_id, request.requester_name));

    const agentReplies = ticket.messages.filter((message) => message.author_kind === "agent" && !message.internal && !message.deleted_at).length;

    let title: string;
    let detail: string | null = null;
    if (agent) {
        title = persona;
        detail = pausedUntil
            ? `Paused by ${pausedBy ?? "staff"} · resumes ${clock(pausedUntil)}`
            : [`Agent · ${agentReplies} of ${replyCap} replies`, ticket.owned_at ? `owned ${age(ticket.owned_at, now)}` : null]
                  .filter(Boolean)
                  .join(" · ");
    } else if (owned) {
        title = ownerName;
        const verb = ownership === "claimed" ? "Claimed" : "Assigned";
        detail = ticket.owned_at ? `${verb} ${ago(ticket.owned_at, now)}` : verb;
        if (releasing && !compact && !phone) {
            const left = releaseLeft(releasing, now);
            detail += ownerIsMe
                ? ` · releases if you don't reply in ${left}`
                : ` · releases in ${left} without a reply from ${ticket.assignee_name ?? "the owner"}`;
        }
    } else {
        title = "Up for grabs";
        const waiting = ticket.up_for_grabs_since ? `Waiting ${age(ticket.up_for_grabs_since, now)}` : null;
        const reason = ticket.handoff_reason && ticket.handoff_reason !== "screened" ? handoffLabel(ticket.handoff_reason) : null;
        detail = [waiting, reason].filter(Boolean).join(" · ") || null;
    }

    const assignTo = async (id: number) => {
        const result = await action.run("assign", async (session) => {
            const updated = await putTicket(session, ticket.id, { assignee_id: id });
            if (updated && updated.assignee_id !== id) throw notBuiltError();
            return updated;
        });
        if (result.ok) {
            toast.success(id === access.userId ? "This ticket is yours now." : "Assigned.");
            setAssignById(false);
        }
        return result.ok;
    };

    const assignMe = () => {
        if (access.userId !== null) {
            void assignTo(access.userId);
        } else if (ownership === "up_for_grabs") {
            claim();
        } else {
            void action.run("takeover", (session) => supportRequest(session, "POST", ticketPath(ticket.id, "/takeover")));
        }
    };

    const people = useMemo(() => {
        const seen = new Map<number, string>();
        for (const message of ticket.messages) {
            if (message.author_kind === "staff" && message.author_user_id !== null && message.author_name) {
                seen.set(message.author_user_id, message.author_name);
            }
        }
        for (const event of ticket.events) {
            if (event.actor_user_id !== null && event.actor_name) seen.set(event.actor_user_id, event.actor_name);
        }
        return [...seen.entries()]
            .filter(([id, name]) => id !== ticket.assignee_id && !isMe(access, id, name))
            .map(([id, name]) => ({ id, name }));
    }, [ticket.messages, ticket.events, ticket.assignee_id, access]);

    return (
        <Block title="Owner" actions={agent && canWrite ? <WatchButton /> : undefined}>
            <div className="flex min-w-0 items-center gap-2.5">
                {agent ? (
                    <AgentAvatar size={32} />
                ) : (
                    owned && <StaffAvatar name={ownerIsMe ? (access.username ?? ticket.assignee_name) : ticket.assignee_name} />
                )}
                <div className="flex min-w-0 flex-col leading-[18px]">
                    <b className={cn("text-sm font-medium", !agent && !owned && "font-normal text-muted-foreground")}>{title}</b>
                    {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
                </div>
            </div>

            {(stale || ticket.owner_away) && (
                <div className="flex flex-wrap gap-1.5">
                    {stale && (
                        <Chip tone="warn" title="Assigned and open with no reply from its owner for 36 h, or its owner is away.">
                            Stale
                        </Chip>
                    )}
                    {ticket.owner_away && <Chip tone="muted">Owner away</Chip>}
                </div>
            )}

            {agent && (
                <TkBadge
                    tone={pausedUntil || draftHeld ? "amber" : draftWaiting ? "blue" : "violet"}
                    icon={pausedUntil ? <Pause /> : draftWaiting ? undefined : <LoaderCircle />}
                >
                    {pausedUntil ? "Paused" : draftHeld ? "Waiting for link approval" : draftWaiting ? "Draft ready" : "Agent working"}
                </TkBadge>
            )}

            {canWrite && !compact && (
                <div className="flex flex-wrap gap-1.5">
                    {ownership === "up_for_grabs" && (
                        <Button size="sm" variant="outline" onClick={claim}>
                            <Hand />
                            Claim
                        </Button>
                    )}
                    {agent && access.manage && !draftWaiting && (
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                                composer.setMode("whisper");
                                composer.focus();
                            }}
                        >
                            <BotMessageSquare />
                            Whisper
                            <Kbd>w</Kbd>
                        </Button>
                    )}
                    {agent &&
                        (pausedUntil ? (
                            <Button
                                size="sm"
                                variant="outline"
                                disabled={action.busy !== null}
                                onClick={() =>
                                    void action.run("resume", (session) => supportRequest(session, "DELETE", ticketPath(ticket.id, "/agent-pause")))
                                }
                            >
                                {action.busy === "resume" ? <Spinner /> : <Play />}
                                Resume now
                            </Button>
                        ) : (
                            <Button
                                size="sm"
                                variant="outline"
                                disabled={action.busy !== null}
                                onClick={() =>
                                    void action
                                        .run("pause", (session) => supportRequest(session, "PUT", ticketPath(ticket.id, "/agent-pause")))
                                        .then((result) => result.ok && toast.success(`${persona} is paused on this ticket for 30 minutes.`))
                                }
                            >
                                {action.busy === "pause" ? <Spinner /> : <Pause />}
                                Pause 30 m
                            </Button>
                        ))}
                    {othersTicket && (
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={askedHandover || action.busy !== null}
                            onClick={() =>
                                void action
                                    .run("ask", (session) => supportRequest(session, "POST", ticketPath(ticket.id, "/handover-request")))
                                    .then((result) => result.ok && toast.success(`Asked ${ticket.assignee_name ?? "the owner"} to hand it over.`))
                            }
                        >
                            {action.busy === "ask" ? <Spinner /> : askedHandover ? <Check /> : <ArrowRightLeft />}
                            {askedHandover ? "Asked to take over" : "Ask to take over"}
                        </Button>
                    )}
                    {othersTicket && !access.assign && (
                        <Button size="sm" variant="outline" disabled>
                            <UserCheck />
                            Take over
                        </Button>
                    )}
                    {canTakeOver && (
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={action.busy !== null}
                            onClick={() =>
                                void action
                                    .run("takeover", (session) => supportRequest(session, "POST", ticketPath(ticket.id, "/takeover")))
                                    .then((result) => result.ok && toast.success("You took over this ticket."))
                            }
                        >
                            {action.busy === "takeover" ? <Spinner /> : <UserCheck />}
                            Take over
                        </Button>
                    )}
                    {canRelease && (
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={action.busy !== null}
                            onClick={() =>
                                void action
                                    .run("release", (session) => supportRequest(session, "DELETE", ticketPath(ticket.id, "/claim")))
                                    .then((result) => result.ok && toast.success("Released. It's up for grabs again."))
                            }
                        >
                            {action.busy === "release" ? <Spinner /> : !phone && <UserMinus />}
                            Release
                        </Button>
                    )}
                    {(canAssignSelf || canAssignOthers) && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button size="sm" variant="outline" disabled={action.busy !== null}>
                                    {action.busy === "assign" ? <Spinner /> : <UserPlus />}
                                    Assign
                                    <ChevronDown />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-56">
                                {canAssignSelf && <DropdownMenuItem onSelect={assignMe}>Assign to me</DropdownMenuItem>}
                                {canAssignOthers && people.length > 0 && (
                                    <>
                                        {canAssignSelf && <DropdownMenuSeparator />}
                                        <DropdownMenuLabel className="text-xs text-muted-foreground">Staff on this ticket</DropdownMenuLabel>
                                        {people.map((person) => (
                                            <DropdownMenuItem key={person.id} onSelect={() => void assignTo(person.id)}>
                                                {person.name}
                                            </DropdownMenuItem>
                                        ))}
                                    </>
                                )}
                                {canAssignOthers && (
                                    <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem onSelect={() => setAssignById(true)}>Someone else, by staff ID</DropdownMenuItem>
                                    </>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                    {canWrite && !canAssignOthers && ownerIsMe && !phone && (
                        <Button size="sm" variant="outline" disabled title="Needs Assign support">
                            <UserPlus />
                            Assign
                            <ChevronDown />
                        </Button>
                    )}
                    {ownerIsMe && (
                        <Button size="sm" variant="outline" onClick={() => setHandBack(true)}>
                            <Bot />
                            {phone ? "Hand back" : `Hand back to ${persona}`}
                        </Button>
                    )}
                </div>
            )}
            {othersTicket && !access.assign && !compact && <span className="text-xs text-muted-foreground">Take over needs Assign support.</span>}
            <ErrorNote error={action.error} />

            <HandBackDialog open={handBack} onOpenChange={setHandBack} persona={persona} />
            <AssignByIdDialog open={assignById} onOpenChange={setAssignById} busy={action.busy === "assign"} onAssign={assignTo} error={action.error} />
        </Block>
    );
}

function WatchButton() {
    const { ticket } = useTicket();
    const watching = ticket.watching === true;
    const watch = useSupportMutation<boolean>(
        (session, on) => supportRequest(session, on ? "PUT" : "DELETE", ticketPath(ticket.id, "/watch")),
        [["ticket", ticket.id]],
    );
    return (
        <Button
            size="xs"
            variant="ghost"
            disabled={watch.isPending}
            aria-pressed={watching}
            onClick={() =>
                watch.mutate(!watching, {
                    onSuccess: () => toast.success(watching ? "You stopped watching this ticket." : "You're watching this ticket."),
                    onError: (error) => toast.error(errorText(error)),
                })
            }
        >
            <Eye />
            {watching ? "Watching" : "Watch"}
        </Button>
    );
}

function HandBackDialog({
    open,
    onOpenChange,
    persona,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    persona: string;
}) {
    const { ticket } = useTicket();
    const action = useAction();
    const [whisper, setWhisper] = useState("");
    const player = ticket.contact?.display_name ?? ticket.contact_name ?? "The player";

    const submit = async () => {
        const body = whisper.trim() ? { whisper: whisper.trim() } : {};
        const result = await action.run("hand-back", (session) => supportRequest(session, "POST", ticketPath(ticket.id, "/hand-back"), body));
        if (result.ok) {
            toast.success(`${persona} has this ticket again.`);
            setWhisper("");
            onOpenChange(false);
        }
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={440}
            scrim="dim"
            title={`Hand back to ${persona}`}
            description={`${persona} tells ${player}: "${persona}, our AI assistant, is picking this back up. Reply "human" any time."`}
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={() => void submit()} disabled={action.busy !== null}>
                        {action.busy ? <Spinner /> : <Bot />}
                        Hand back
                    </Button>
                </>
            }
        >
            <FormField
                label={
                    <span>
                        Whisper to {persona} <span className="font-normal text-muted-foreground">(optional)</span>
                    </span>
                }
                htmlFor="hand-back-whisper"
                help={`${persona} reads this before its next reply, with the root-cause reminder added.`}
            >
                <Textarea
                    id="hand-back-whisper"
                    value={whisper}
                    onChange={(event) => setWhisper(event.target.value)}
                    placeholder="Diagnosis is in my note. Follow up tomorrow and close when it works."
                    className="min-h-[72px]"
                    maxLength={4000}
                />
            </FormField>
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}

function AssignByIdDialog({
    open,
    onOpenChange,
    onAssign,
    busy,
    error,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onAssign: (id: number) => Promise<boolean>;
    busy: boolean;
    error: unknown;
}) {
    const [value, setValue] = useState("");
    const id = Number(value);
    const valid = /^\d+$/.test(value.trim()) && id > 0;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle>Assign to someone else</DialogTitle>
                    <DialogDescription>There's no staff list yet, so enter their staff ID.</DialogDescription>
                </DialogHeader>
                <form
                    className="flex flex-col gap-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (valid) void onAssign(id).then((ok) => ok && setValue(""));
                    }}
                >
                    <FormField label="Staff ID" htmlFor="assign-staff-id">
                        <Input
                            id="assign-staff-id"
                            inputMode="numeric"
                            value={value}
                            onChange={(event) => setValue(event.target.value)}
                            placeholder="1042"
                            autoFocus
                        />
                    </FormField>
                    {open && <ErrorNote error={error} />}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={!valid || busy}>
                            {busy ? <Spinner /> : <UserPlus />}
                            Assign
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
