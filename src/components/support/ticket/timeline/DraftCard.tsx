import type { ReactNode } from "react";
import { Info, Pencil, Send, ShieldAlert, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { errorText, isSupportError, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import { REQUEST_LABELS, STATUS_LABELS, categoryLabel, languageLabel, resolutionLabel } from "@/lib/support/copy";
import { clock, dateTime } from "@/lib/support/format";
import type {
    DraftAction,
    DraftActions,
    DraftSent,
    DraftUpdateFields,
    Project,
    StaffMessage,
    TicketDetail,
    TicketEvent,
} from "@/lib/support/types";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { projectName } from "@/components/support/ticket/sidebar/common";
import { contactName, dataString, isAcknowledgement, personaName, useMentionNames, useProjects } from "@/components/support/ticket/timeline/lib";
import { RichText } from "@/components/support/ticket/timeline/RichText";
import { SysLine, TkBadge, TkNote } from "@/components/support/ticket/ui";
import { Button } from "@/components/ui/button";

function joinWords(items: string[]): string {
    if (items.length <= 1) return items.join("");
    return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function draftActionList(actions: DraftActions | null): DraftAction[] {
    return Array.isArray(actions?.actions) ? actions.actions : [];
}

function releaseName(projects: Project[] | undefined, release: { project_id: string; mod_id?: string | null; version: string }): string {
    return `${projectName(projects, release.project_id)}${release.mod_id ? ` ${release.mod_id}` : ""} ${release.version}`;
}

function updateWords(fields: DraftUpdateFields, projects: Project[] | undefined): string[] {
    const words: string[] = [];
    if (fields.resolution) {
        const detail = fields.resolution_detail ? ` (${fields.resolution_detail})` : "";
        words.push(`resolve as ${resolutionLabel(fields.resolution)}${detail}`);
    } else if (fields.status) {
        words.push(`set the status to ${STATUS_LABELS[fields.status] ?? fields.status}`);
    }
    if (fields.category) words.push(`set the category to ${categoryLabel(fields.category)}`);
    if (fields.project_ids) {
        words.push(
            fields.project_ids.length > 0
                ? `set the project to ${joinWords(fields.project_ids.map((id) => projectName(projects, id)))}`
                : "clear the project",
        );
    }
    if (fields.tags) words.push(fields.tags.length > 0 ? `set the tags to ${fields.tags.join(", ")}` : "clear the tags");
    if (fields.language) words.push(`set the language to ${languageLabel(fields.language)}`);
    if (fields.priority !== undefined) words.push(fields.priority >= 1 ? "set high priority" : "set normal priority");
    if (fields.snooze_release) {
        words.push(`snooze until ${releaseName(projects, fields.snooze_release)} reaches the player`);
    } else if (fields.snoozed_until) {
        words.push(`snooze until ${dateTime(fields.snoozed_until)}`);
    }
    return words;
}

function issueWords(ticket: TicketDetail, issueId: string): string | null {
    const issue = ticket.issues?.find((item) => item.id === issueId);
    if (!issue || issue.state === "draft") return "put the ticket on hold until the issue draft is filed";
    if (issue.state === "closed_completed" && issue.fixed_in_version && !issue.gone_at) {
        return `tell the player when ${issue.fixed_in_version} is out`;
    }
    return null;
}

export function draftActionWords(actions: DraftActions | null, ticket: TicketDetail, projects: Project[] | undefined): string[] {
    const words: string[] = [];
    for (const action of draftActionList(actions)) {
        switch (action.kind) {
            case "update":
                if (action.fields) words.push(...updateWords(action.fields, projects));
                break;
            case "requests":
                if (action.kinds?.length) {
                    words.push(`ask for ${joinWords(action.kinds.map((kind) => REQUEST_LABELS[kind]?.toLowerCase() ?? kind))}`);
                }
                break;
            case "release_watch":
                words.push(`tell the player when ${releaseName(projects, action)} is out`);
                break;
            case "release_watch_remove": {
                const watch = ticket.release_watches?.find((item) => item.id === action.watch_id);
                words.push(watch ? `stop watching for ${releaseName(projects, watch)}` : "remove a release watch");
                break;
            }
            case "issue_linked": {
                const issue = issueWords(ticket, action.issue_id);
                if (issue) words.push(issue);
                break;
            }
            case "escalate":
                words.push("escalate the question to a developer");
                break;
            case "incident":
                words.push("add the ticket to the incident");
                break;
        }
    }
    return words;
}

function onlyResolves(actions: DraftActions | null): boolean {
    const list = draftActionList(actions);
    return list.length === 1 && list[0].kind === "update" && !!list[0].fields?.resolution;
}

type Blocked = { reason: string } | null;

function blockedReason(ticket: TicketDetail, message: StaffMessage): Blocked {
    const persona = personaName(ticket);
    if (message.draft_state === "superseded") return { reason: "Replaced by a newer draft" };
    if (message.draft_state === "sent" || message.deleted_at) return null;
    if (ticket.ownership !== "agent") {
        return { reason: `${persona} no longer has this ticket, so this draft can't be sent.` };
    }
    const after = new Date(message.created_at).getTime();
    const newer = ticket.messages.some(
        (other) =>
            other.id !== message.id &&
            new Date(other.created_at).getTime() > after &&
            ((other.author_kind === "contact" && (other.internal || !isAcknowledgement(other.content, other.attachment_ids.length))) ||
                other.to_agent),
    );
    if (newer) return { reason: "The player wrote after this draft. A new draft is on the way." };
    return null;
}

function useDraftTools(ticket: TicketDetail, message: StaffMessage) {
    const { composer } = useTicket();
    const discard = useSupportMutation<void>(
        (session) => supportRequest(session, "DELETE", ticketPath(ticket.id, `/messages/${message.id}`)),
        [["ticket", ticket.id], ["feed"], ["tickets"], ["link-approvals"]],
    );
    const edit = () => {
        const current = composer.text.trim();
        composer.setMode("reply");
        if (!current || current === message.content.trim()) {
            composer.setText(message.content);
        } else if (!current.includes(message.content.trim())) {
            composer.setText(`${composer.text.trimEnd()}

${message.content}`);
            toast("Your reply is kept. The draft is added below it.");
        }
        composer.focus();
    };
    const drop = () =>
        discard.mutate(undefined, {
            onSuccess: () => toast.success("Draft discarded."),
            onError: (error) => toast.error(errorText(error)),
        });
    return { edit, drop, dropping: discard.isPending };
}

function sendLine(ticket: TicketDetail, words: string[], actions: DraftActions | null): string {
    const name = contactName(ticket);
    const together =
        words.length === 0
            ? ""
            : words.length === 1 && onlyResolves(actions)
              ? " The reply and the resolve go out together."
              : " The reply and its actions go out together.";
    return `Nothing reaches ${name} until someone sends it.${together} Sending counts as accepted.`;
}

function heldLine(ticket: TicketDetail, words: string[]): string {
    const what = words.length > 0 ? "The reply and its actions go" : "It goes";
    return `${what} out to ${contactName(ticket)} once every link is approved or denied. Denied links are taken out first.`;
}

function heldToast(result: DraftSent): string {
    return (result.approval_ids?.length ?? 0) > 1
        ? "This draft has links that need approval. It goes out once each one is approved or denied."
        : "This draft has a link that needs approval. It goes out once it's approved or denied.";
}

function sendFailure(ticket: TicketDetail, error: unknown): string | null {
    if (isSupportError(error, "guardrail")) {
        return `A reply check stopped this draft, so nothing reached ${contactName(ticket)}. ${personaName(ticket)} handed the ticket off.`;
    }
    if (isSupportError(error, "link_approval")) return "This draft is already waiting for link approval.";
    if (isSupportError(error, "draft_stale")) return "This draft can't be sent anymore. It was replaced, or something new came in after it.";
    if (isSupportError(error, "draft_discarded")) return "Someone discarded this draft, so it can't be sent.";
    if (isSupportError(error, "draft_in_progress")) return `${personaName(ticket)} is still working on this draft. Send it once they're done.`;
    return null;
}

export function DraftCard({
    ticket,
    message,
    footer,
}: {
    ticket: TicketDetail;
    message: StaffMessage;
    footer?: ReactNode;
}) {
    const persona = personaName(ticket);
    const projects = useProjects().data;
    const names = useMentionNames(ticket);
    const send = useSupportMutation<void, DraftSent>(
        (session) => supportRequest<DraftSent>(session, "POST", ticketPath(ticket.id, `/drafts/${message.id}/send`)),
        [["ticket", ticket.id], ["feed"], ["tickets"]],
    );
    const tools = useDraftTools(ticket, message);
    const blocked = blockedReason(ticket, message);
    const sent = message.draft_state === "sent";
    const superseded = message.draft_state === "superseded";
    const discarded = !sent && !!message.deleted_at;
    const words = draftActionWords(message.draft_actions, ticket, projects);
    const mode = ticket.category ? `Draft mode: ${categoryLabel(ticket.category)}` : "Draft";
    const open = !blocked && !sent && !discarded && ticket.can_manage;
    const held = !discarded && message.draft_state === "pending" && message.delivery === "held";
    const working = !!ticket.agent_typing;
    const failure = send.error ? sendFailure(ticket, send.error) : null;

    return (
        <div className="flex flex-col gap-3 self-stretch">
            <TkNote
                kind="draft"
                icon={<Sparkles />}
                label="Agent draft"
                who={persona}
                className={cn((superseded || discarded) && "border-border text-muted-foreground")}
                right={
                    <>
                        {sent ? (
                            <TkBadge tone="green">Sent</TkBadge>
                        ) : discarded ? (
                            <TkBadge tone="red">Discarded</TkBadge>
                        ) : held ? (
                            <TkBadge tone="amber">Waiting for link approval</TkBadge>
                        ) : (
                            !superseded && <TkBadge tone="violet">{mode}</TkBadge>
                        )}
                        <span>{clock(message.created_at)}</span>
                    </>
                }
                actions={
                    open ? (
                        <>
                            {!held && (
                                <Button
                                    size="xs"
                                    disabled={send.isPending || working}
                                    onClick={() =>
                                        send.mutate(undefined, {
                                            onSuccess: (result) =>
                                                result?.delivery === "held"
                                                    ? toast(heldToast(result))
                                                    : toast.success("Draft sent to the player."),
                                            onError: (error) => {
                                                const text = sendFailure(ticket, error);
                                                if (text) toast.error(text);
                                            },
                                        })
                                    }
                                >
                                    {send.isPending ? <Spinner className="size-3" /> : <Send />}
                                    Send draft
                                </Button>
                            )}
                            <Button variant="outline" size="xs" onClick={tools.edit}>
                                <Pencil />
                                Edit
                            </Button>
                            <Button variant="ghost" size="xs" disabled={tools.dropping} onClick={tools.drop}>
                                Discard
                            </Button>
                        </>
                    ) : undefined
                }
            >
                <div className={cn("break-words whitespace-pre-wrap", (superseded || discarded) && "line-through")}>
                    <RichText content={message.content} names={names} />
                </div>
                {words.length > 0 && !discarded && <p className="mt-1.5 text-xs text-muted-foreground">With it: {joinWords(words)}</p>}
                {footer && <div className="mt-2 empty:hidden">{footer}</div>}
                {blocked && <p className="mt-1.5 text-xs text-muted-foreground">{blocked.reason}</p>}
                {open && !held && working && (
                    <p className="mt-1.5 text-xs text-muted-foreground">{persona} is still working on this draft. You can send it once they're done.</p>
                )}
                {open && send.error && !failure && (
                    <div className="mt-2">
                        <ErrorNote error={send.error} />
                    </div>
                )}
            </TkNote>
            {open && <SysLine icon={<Info />}>{held ? heldLine(ticket, words) : sendLine(ticket, words, message.draft_actions)}</SysLine>}
        </div>
    );
}

export function HeldDraftCard({ ticket, message, event }: { ticket: TicketDetail; message: StaffMessage; event: TicketEvent }) {
    const persona = personaName(ticket);
    const tools = useDraftTools(ticket, message);
    const reason = dataString(event.data, "reason");
    const open = ticket.can_manage && !message.deleted_at && message.draft_state !== "sent";
    return (
        <TkNote
            kind="held"
            icon={<ShieldAlert />}
            label="Agent draft held"
            right={<span>{clock(event.created_at)}</span>}
            actions={
                open ? (
                    <>
                        <Button variant="outline" size="xs" onClick={tools.edit}>
                            <Pencil />
                            Edit and send
                        </Button>
                        <Button variant="ghost" size="xs" disabled={tools.dropping} onClick={tools.drop}>
                            Discard
                        </Button>
                    </>
                ) : undefined
            }
        >
            <p>
                Guardrail{reason ? `: ${reason}` : ""}. Nothing reached the player. {persona} handed the ticket off.
            </p>
        </TkNote>
    );
}
