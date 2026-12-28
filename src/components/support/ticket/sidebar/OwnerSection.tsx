import { useMemo, useState } from "react";
import { ArrowRightLeft, Bot, BotMessageSquare, Check, ChevronDown, Eye, Hand, Info, LoaderCircle, Pause, Play, Search, UserCheck, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { SupportError, errorText, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import { isMe } from "@/lib/support/access";
import { DAY, HOUR, ago, age, clock, since, until } from "@/lib/support/format";
import type { StaffMember, TicketDetail, TicketEvent } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";
import { Chip, ErrorNote, InsetDialog, NotBuilt, Spinner } from "@/components/support/shared";
import { StaffAvatar as RosterAvatar } from "@/components/support/queue/TicketRows";
import { AgentAvatar, StaffAvatar, TkBadge } from "@/components/support/ticket/ui";
import { awayLabel, claimsLabel, rosterOf } from "@/components/support/ticket/staff";
import { useTicket } from "@/components/support/ticket/context";
import { agentState, handoffReason } from "@/components/support/agent-state";
import { draftHeldForLinks } from "@/components/support/ticket/timeline/lib";
import { Block, notBuiltError, putTicket, useAction, useCanWrite, useNow } from "@/components/support/ticket/sidebar/common";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { useAgentLimits, useStaff } from "@/components/support/queue/data";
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
    useTrackSidebarDialog(handBack);
    const compact = useSidebarDialogOpen() || selection.active;
    const phone = usePhoneSheet();
    const limits = useAgentLimits(ticket.ownership === "agent" && access.view);
    const replyCap = limits.data?.caps?.replies_per_ticket;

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

    const status = agentState(ticket, { persona, now, draftHeld });

    const agentReplies = ticket.messages.filter((message) => message.author_kind === "agent" && !message.internal && message.delivery !== "dropped").length;

    let title: string;
    let detail: string | null = null;
    if (agent) {
        title = persona;
        detail = pausedUntil
            ? `Paused by ${pausedBy ?? "staff"} · resumes ${clock(pausedUntil)}`
            : [replyCap ? `Agent · ${agentReplies} of ${replyCap} replies before it goes to the team` : "Agent", ticket.owned_at ? `owned ${age(ticket.owned_at, now)}` : null]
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
        const reason = handoffReason(ticket).text;
        detail = [waiting, reason].filter(Boolean).join(" · ") || null;
    }

    const assignTo = async (id: number, name?: string) => {
        const result = await action.run("assign", async (session) => {
            const updated = await putTicket(session, ticket.id, { assignee_id: id });
            if (updated && updated.assignee_id !== id) throw notBuiltError();
            return updated;
        });
        if (result.ok) {
            toast.success(isMe(access, id, name) ? "This ticket is yours now." : name ? `Assigned to ${name}.` : "Assigned.");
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
                    tone={pausedUntil || draftHeld ? "amber" : draftWaiting ? "blue" : status.kind === "waiting_player" ? "gray" : "violet"}
                    icon={pausedUntil ? <Pause /> : draftWaiting ? undefined : status.kind === "working" ? <LoaderCircle /> : <Bot />}
                >
                    {pausedUntil ? "Paused" : draftHeld ? "Waiting for link approval" : draftWaiting ? "Draft ready" : status.label}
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
                    {agent && access.manage && (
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
                    {canAssignOthers && (
                        <AssignMenu
                            busy={action.busy === "assign"}
                            disabled={action.busy !== null}
                            showMe={canAssignSelf}
                            onAssignMe={assignMe}
                            onAssign={(member) => void assignTo(member.id, member.name)}
                        />
                    )}
                    {canWrite && !canAssignOthers && ownerIsMe && !phone && (
                        <Button size="sm" variant="outline" disabled title="Needs Assign support">
                            <UserPlus />
                            Assign
                            <ChevronDown />
                        </Button>
                    )}
                    {(ownerIsMe || (ownership === "up_for_grabs" && access.manage)) && (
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
        </Block>
    );
}

function WatchButton() {
    const { ticket } = useTicket();
    const watching = ticket.watching === true;
    const watch = useSupportMutation<boolean>(
        (session, on) => supportRequest(session, on ? "PUT" : "DELETE", ticketPath(ticket.id, "/watch")),
        [["ticket", ticket.id], ["tickets"]],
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

function AssignMenu({
    busy,
    disabled,
    showMe,
    onAssignMe,
    onAssign,
}: {
    busy: boolean;
    disabled: boolean;
    showMe: boolean;
    onAssignMe: () => void;
    onAssign: (member: StaffMember) => void;
}) {
    const { ticket, access } = useTicket();
    const now = useNow();
    const [open, setOpen] = useState(false);
    const [text, setText] = useState("");
    const staff = useStaff(open);
    const notBuilt = staff.error instanceof SupportError && staff.error.notBuilt;

    const members = useMemo(() => {
        const typed = text.trim().toLowerCase();
        return rosterOf(staff.data).filter(
            (member) =>
                member.id !== ticket.assignee_id &&
                !(showMe && isMe(access, member.id, member.name)) &&
                (!typed || member.name.toLowerCase().includes(typed)),
        );
    }, [staff.data, text, ticket.assignee_id, showMe, access]);

    return (
        <DropdownMenu
            modal={false}
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (!next) setText("");
            }}
        >
            <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={disabled}>
                    {busy ? <Spinner /> : <UserPlus />}
                    Assign
                    <ChevronDown />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-auto min-w-[280px]">
                {showMe && (
                    <>
                        <DropdownMenuItem onSelect={onAssignMe}>Assign to me</DropdownMenuItem>
                        <DropdownMenuSeparator />
                    </>
                )}
                <div className="p-1">
                    <label className="flex h-7 items-center gap-2 rounded-lg border border-input px-2.5 text-[13px] dark:bg-input/30">
                        <Search className="size-4 shrink-0 text-muted-foreground" />
                        <input
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            onKeyDown={(event) => event.stopPropagation()}
                            placeholder="Find staff"
                            aria-label="Find staff"
                            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
                        />
                    </label>
                </div>
                <DropdownMenuSeparator />
                {staff.isPending && (
                    <div className="flex justify-center p-3">
                        <Spinner />
                    </div>
                )}
                {notBuilt && <NotBuilt what="Staff list" className="m-1" />}
                {staff.error && !notBuilt && <p className="px-2 py-1.5 text-sm text-destructive">{errorText(staff.error)}</p>}
                {members.map((member) => {
                    const away = awayLabel(member, now);
                    return (
                        <DropdownMenuItem key={member.id} disabled={!!away} onSelect={() => onAssign(member)}>
                            <RosterAvatar name={member.name} status={away ? "away" : "on"} />
                            <span className="truncate">{isMe(access, member.id, member.name) ? `${member.name} (you)` : member.name}</span>
                            <span className="ml-auto pl-4 text-xs text-muted-foreground">{away ?? claimsLabel(member.claims)}</span>
                        </DropdownMenuItem>
                    );
                })}
                {!staff.isPending && !staff.error && members.length === 0 && (
                    <p className="px-2 py-1.5 text-sm text-muted-foreground">Nobody matches.</p>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled>
                    <Info className="text-muted-foreground" />
                    Assigned tickets don't count toward claims
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
