import { useMemo, useState, type ReactNode } from "react";
import {
    AlertTriangle,
    BotMessageSquare,
    Check,
    Clock,
    EyeOff,
    Flag,
    Info,
    Lock,
    Merge,
    Pencil,
    Reply,
    Rocket,
    ShieldAlert,
    Sparkles,
    Trash2,
    Wrench,
    Zap,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSupportAccess } from "@/lib/support/access";
import { errorText, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import { REQUEST_LABELS } from "@/lib/support/copy";
import { clock } from "@/lib/support/format";
import type { DiscordNode, MentionNames } from "@/lib/support/discord-text";
import type { Channel, LinkApproval, StaffMessage, TicketDetail, TicketEvent } from "@/lib/support/types";
import { Markdown } from "@/components/issues/drawer/Markdown";
import { ErrorNote, PlayerAvatar, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { setReplyTarget } from "@/components/support/ticket/composer/bridge";
import { resolvedText } from "@/components/support/ticket/composer/Resolves";
import { AttachmentCard, AttachmentShell } from "@/components/support/ticket/attachments/AttachmentCard";
import { ImagePreview, canPreview } from "@/components/support/ticket/attachments/ImagePreview";
import { DraftCard, HeldDraftCard } from "@/components/support/ticket/timeline/DraftCard";
import { FlagDialog } from "@/components/support/ticket/timeline/FlagDialog";
import { LinkApprovalCard } from "@/components/support/ticket/timeline/LinkApprovals";
import {
    agentWorkingAt,
    canDeleteMessage,
    canEditMessage,
    contactName,
    missingText,
    personaName,
    requestForMessage,
    sentBySystem,
    useMentionNames,
    waited,
} from "@/components/support/ticket/timeline/lib";
import { Quote, canReplyTo, messageAnchor, quoteAuthor } from "@/components/support/ticket/timeline/Quote";
import { ReactionButtons, ReactionChip, useReact } from "@/components/support/ticket/timeline/Reactions";
import { MediaPreviews, Nodes, RichText, mediaLinks, onlyMedia, previewedFileIds, useDiscordNodes } from "@/components/support/ticket/timeline/RichText";
import { ScreenCard } from "@/components/support/ticket/timeline/screening";
import { TicketLink } from "@/components/support/ticket/timeline/TicketLink";
import { Translation } from "@/components/support/ticket/timeline/Translation";
import { AgentAvatar, StaffAvatar, SysLine, TkBadge, TkNote } from "@/components/support/ticket/ui";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";

const HANDOFF_HEADINGS = ["Problem", "Tried so far", "Evidence", "Likely cause", "Player was told"];
const HEADING_LINE = new RegExp(
    `^\\s*(?:[-*]\\s*)?(?:\\*\\*)?(${HANDOFF_HEADINGS.join("|")})(?:\\*\\*)?\\s*:?\\s*(?:\\*\\*)?\\s*(.*)$`,
    "i",
);

export interface HandoffNote {
    title: string;
    rows: { heading: string; text: string }[];
}

export function parseHandoff(content: string): HandoffNote | null {
    const rows: { heading: string; text: string }[] = [];
    const intro: string[] = [];
    for (const line of content.split(/\r?\n/)) {
        const match = HEADING_LINE.exec(line);
        if (match) {
            const heading = HANDOFF_HEADINGS.find((item) => item.toLowerCase() === match[1].toLowerCase()) ?? match[1];
            rows.push({ heading, text: match[2].trim() });
        } else if (rows.length) {
            if (line.trim()) rows[rows.length - 1].text = `${rows[rows.length - 1].text}\n${line.trim()}`.trim();
        } else if (line.trim()) {
            intro.push(line.trim().replace(/^\*\*(.*)\*\*$/, "$1"));
        }
    }
    if (rows.length < 3) return null;
    return { title: intro.join(" "), rows };
}

export interface MessageExtras {
    edit: TicketEvent | null;
    updateFailed: boolean;
    reactedBy?: string | null;
    reactionFailed?: boolean;
    screen: TicketEvent | null;
    held?: TicketEvent | null;
    approvals: LinkApproval[];
    resolved?: RuleResolved | null;
}

export interface RuleResolved {
    as: string;
    detail: string | null;
    ruleId: string | null;
    ruleName: string | null;
}

const CHANNEL_META: Record<Channel, string | null> = {
    discord: "Discord",
    ingame: "in-game",
    launcher: "launcher",
    panel: null,
};

export function MessageItem({
    message,
    previous = null,
    extras,
    onOpenFile,
    viewing = null,
    welcome = false,
}: {
    message: StaffMessage;
    previous?: StaffMessage | null;
    extras: MessageExtras;
    onOpenFile: (id: string) => void;
    viewing?: string | null;
    welcome?: boolean;
}) {
    const { ticket, selection } = useTicket();
    if (message.author_kind === "system") {
        if (welcome || sentBySystem(message)) {
            return <TeamMessage message={message} extras={extras} onOpenFile={onOpenFile} viewing={viewing} welcome={welcome} />;
        }
        return (
            <SysLine icon={message.merged_into_id ? <Merge /> : <Info />} className="whitespace-pre-wrap">
                {message.merged_into_id ? <MergedText content={message.content} target={message.merged_into_id} /> : message.content} ·{" "}
                {clock(message.created_at)}
            </SysLine>
        );
    }
    const files = { onOpenFile, viewing };
    const draft =
        !extras.held &&
        (message.draft_state === "pending" ||
        message.draft_state === "superseded" ||
        (message.draft_state === "sent" && message.internal));
    const body = extras.held ? (
        <>
            <TeamMessage message={message} extras={extras} {...files} held />
            <HeldDraftCard ticket={ticket} message={message} event={extras.held} />
        </>
    ) : draft ? (
        <div className="flex flex-col gap-3 self-stretch">
            <DraftCard
                ticket={ticket}
                message={message}
                footer={<Files ticket={ticket} message={message} {...files} />}
            />
            {extras.approvals.map((approval) => (
                <div key={approval.id} className="w-full max-w-md">
                    <LinkApprovalCard ticket={ticket} approval={approval} />
                </div>
            ))}
        </div>
    ) : message.author_kind === "contact" ? (
        <>
            <ContactMessage message={message} previous={previous} extras={extras} {...files} />
            {extras.screen && <ScreenCard ticket={ticket} event={extras.screen} held />}
        </>
    ) : message.internal || message.to_agent ? (
        <NoteMessage message={message} extras={extras} {...files} />
    ) : (
        <TeamMessage message={message} extras={extras} {...files} />
    );
    if (!selection.active) return body;
    const picked = selection.ids.has(message.id);
    const ours = message.author_kind !== "contact" && !message.internal && !message.to_agent && !draft;
    return (
        <div
            className={cn(
                "flex items-start gap-2.5 self-stretch",
                ours && "flex-row-reverse",
                picked && "[&_[data-bubble]]:shadow-[0_0_0_2px_var(--primary)]",
            )}
        >
            <Checkbox
                className="mt-6"
                checked={picked}
                onCheckedChange={() => selection.toggle(message.id)}
                aria-label="Move this message to the new ticket"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-3">{body}</div>
        </div>
    );
}

interface FileProps {
    onOpenFile: (id: string) => void;
    viewing?: string | null;
}

function Files({
    ticket,
    message,
    onOpenFile,
    viewing = null,
    shown,
}: FileProps & {
    ticket: TicketDetail;
    message: StaffMessage;
    shown?: Set<string>;
}) {
    const files = message.attachment_ids
        .map((id) => ticket.attachments.find((item) => item.id === id))
        .filter((item) => item !== undefined);
    const missing = missingText(message, files.length);
    if (!files.length && !missing) return null;
    const requests = ticket.requests ?? [];
    const titleFor = (id: string) => {
        const request = requests.find((item) => item.attachment_id === id);
        return request ? `Fulfils the ${REQUEST_LABELS[request.kind].toLowerCase()} request` : undefined;
    };
    const images = files.filter((file) => canPreview(file) && !shown?.has(file.id));
    const others = files.filter((file) => !images.includes(file));
    return (
        <div className="flex max-w-full flex-col gap-1.5">
            {images.length > 0 && (
                <div className="flex max-w-full flex-wrap gap-1.5">
                    {images.map((file) => (
                        <ImagePreview key={file.id} file={file} onOpen={onOpenFile} active={viewing === file.id} title={titleFor(file.id)} />
                    ))}
                </div>
            )}
            {others.map((file) => (
                <AttachmentCard key={file.id} file={file} onOpen={onOpenFile} active={viewing === file.id} title={titleFor(file.id)} />
            ))}
            {missing && <p className="text-xs text-muted-foreground italic">{missing}</p>}
        </div>
    );
}

function Row({
    id,
    ours,
    avatar,
    children,
}: {
    id: number;
    ours?: boolean;
    avatar: ReactNode;
    children: ReactNode;
}) {
    return (
        <div id={messageAnchor(id)} className={cn("group/msg relative flex max-w-[78%] gap-2 self-start", ours && "flex-row-reverse self-end")}>
            {avatar}
            <div className={cn("flex min-w-0 flex-col items-start gap-1", ours && "items-end")}>{children}</div>
        </div>
    );
}

function Meta({ children, end }: { children: ReactNode; end?: boolean }) {
    return (
        <div className={cn("flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs whitespace-nowrap text-muted-foreground", end && "justify-end")}>
            {children}
        </div>
    );
}

function Name({ children }: { children: ReactNode }) {
    return <b className="font-medium text-foreground">{children}</b>;
}

function useOriginal(message: StaffMessage, extras: MessageExtras, ours = false) {
    const [shown, setShown] = useState(false);
    const previous = extras.edit && typeof extras.edit.data.previous === "string" ? extras.edit.data.previous : null;
    const marker = message.edited_at ? (
        <>
            <span>{ours ? "edited ·" : "· edited"}</span>
            {previous !== null && (
                <button type="button" className="text-primary underline-offset-[3px] hover:underline" onClick={() => setShown((value) => !value)}>
                    {shown ? "Hide original" : "Show original"}
                </button>
            )}
        </>
    ) : null;
    const original =
        message.edited_at && shown && previous !== null ? (
            <div className="max-w-full border-l-2 py-0.5 pl-2 text-xs leading-4 whitespace-pre-wrap text-muted-foreground">
                <RichText content={previous} />
            </div>
        ) : null;
    return { marker, original };
}

type BubbleTone = "contact" | "team" | "agent" | "auto";

function Bubble({
    message,
    tone,
    struck = false,
    flagging = false,
    markdown = false,
    nodes,
    names,
    children,
}: {
    message: StaffMessage;
    tone: BubbleTone;
    struck?: boolean;
    flagging?: boolean;
    markdown?: boolean;
    /** The parsed content, when the caller already has it. */
    nodes?: DiscordNode[];
    names?: MentionNames;
    children?: ReactNode;
}) {
    if (!message.content.trim() && !children) return null;
    const crossed = struck || !!message.deleted_at || message.delivery === "dropped";
    return (
        <div
            data-bubble=""
            className={cn(
                "w-fit max-w-full rounded-2xl rounded-bl-[4px] px-3 py-2 text-sm leading-5 break-words whitespace-pre-wrap",
                tone === "contact" && "bg-muted",
                tone === "team" && "rounded-bl-2xl rounded-br-[4px] bg-primary text-primary-foreground",
                (tone === "agent" || tone === "auto") && "rounded-bl-2xl rounded-br-[4px] text-foreground",
                tone === "agent" && "bg-violet-500/15 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-violet-500)_35%,transparent)]",
                tone === "auto" && "bg-card shadow-[inset_0_0_0_1px_var(--border)]",
                tone === "auto" && "max-w-[460px] text-muted-foreground",
                crossed && (tone === "contact" ? "line-through opacity-60" : "line-through opacity-55"),
                message.delivery === "held" && "opacity-80 outline-1 outline-amber-500/50 outline-dashed",
                (message.flagged || flagging) && "shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--destructive)_55%,transparent)]",
            )}
        >
            {markdown ? (
                <Markdown source={message.content} className="gap-2 text-sm whitespace-normal [&_a]:text-sky-700 dark:[&_a]:text-sky-400" />
            ) : nodes ? (
                <Nodes nodes={nodes} names={names} onDark={tone === "team"} />
            ) : (
                <RichText content={message.content} names={names} onDark={tone === "team"} />
            )}
            {children}
        </div>
    );
}

function sparkText(link: string, channel: Channel): string {
    const short = link.replace(/^https?:\/\//, "").replace(/\/$/, "");
    if (channel === "ingame") return `${short} · 60 s · sent from the game`;
    if (channel === "launcher") return `${short} · sent from the launcher`;
    return short;
}

function ContactMessage({
    message,
    previous,
    extras,
    onOpenFile,
    viewing,
}: FileProps & {
    message: StaffMessage;
    previous: StaffMessage | null;
    extras: MessageExtras;
}) {
    const { ticket } = useTicket();
    const name = contactName(ticket);
    const names = useMentionNames(ticket);
    const request = requestForMessage(ticket, message);
    const spark = request?.kind === "spark_profile" && request.spark_url;
    const channel = !spark && (!previous || previous.channel !== message.channel) ? CHANNEL_META[message.channel] : null;
    const { marker, original } = useOriginal(message, extras);
    const attached = message.attachment_ids
        .map((id) => ticket.attachments.find((item) => item.id === id))
        .filter((item) => item !== undefined);
    const nodes = useDiscordNodes(message.content);
    const links = useMemo(() => mediaLinks(nodes), [nodes]);
    const media = !spark && !message.deleted_at;
    const react = useReact(message);
    return (
        <Row
            id={message.id}
            avatar={
                ticket.view === "maintainer" ? (
                    <StaffAvatar name={name} />
                ) : (
                    <PlayerAvatar
                        name={name}
                        discordOnly={!ticket.user && !!ticket.contact?.discord_user_id}
                        size="md"
                        className={cn("size-6", ticket.user || !ticket.contact?.discord_user_id ? "rounded-[4px]" : "")}
                    />
                )
            }
        >
            <Meta>
                <Name>{name}</Name>
                <span>{clock(message.created_at)}</span>
                {channel && <span className="max-md:hidden">· {channel}</span>}
                {message.queued_at !== null && (
                    <TkBadge tone="amber" square icon={<Clock />}>
                        Queued {waited(message.queued_at, message.created_at)} by rate limit
                    </TkBadge>
                )}
                {extras.screen && (
                    <TkBadge tone="red" square icon={<ShieldAlert />}>
                        Screened
                    </TkBadge>
                )}
                {message.deleted_at && <TkBadge tone="red">Deleted by player</TkBadge>}
                {marker}
                <ReplyAction message={message} />
                <ReactionButtons message={message} react={react} />
            </Meta>
            <Quote message={message} ticket={ticket} />
            {spark ? (
                <AttachmentShell
                    icon={<Zap />}
                    name="Spark profile"
                    detail={sparkText(request.spark_url!, message.channel)}
                    href={request.spark_url!}
                />
            ) : (
                !(onlyMedia(nodes) && !message.deleted_at) && <Bubble message={message} tone="contact" nodes={nodes} names={names} />
            )}
            {media && <MediaPreviews media={links} files={attached} onOpenFile={onOpenFile} />}
            <Translation message={message} ticket={ticket} />
            {original}
            <Files
                ticket={ticket}
                message={message}
                onOpenFile={onOpenFile}
                viewing={viewing}
                shown={media ? previewedFileIds(links, attached) : undefined}
            />
            <ReactionChip message={message} react={react} by={extras.reactedBy} />
            {extras.reactionFailed && (
                <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="size-3.5" />
                    Discord refused the last reaction change
                </p>
            )}
            {message.awaiting_choice && (
                <p className="text-xs text-amber-700 dark:text-amber-400">Waiting for the player to pick Same problem or Something new</p>
            )}
        </Row>
    );
}

function TeamMessage({
    message,
    extras,
    onOpenFile,
    viewing,
    held = false,
    welcome = false,
}: FileProps & {
    message: StaffMessage;
    extras: MessageExtras;
    held?: boolean;
    welcome?: boolean;
}) {
    const { ticket } = useTicket();
    const names = useMentionNames(ticket);
    const [editing, setEditing] = useState(false);
    const [flagging, setFlagging] = useState(false);
    const { marker, original } = useOriginal(message, extras, true);
    const agent = message.author_kind === "agent";
    const system = message.author_kind === "system";
    const auto = message.author_kind === "auto" || system;
    const release = auto && !system && isReleaseMessage(ticket, message);
    const channel = agent || auto ? null : CHANNEL_META[message.channel];
    const avatar = agent ? (
        <AgentAvatar />
    ) : auto ? (
        <AgentAvatar icon={release ? <Rocket /> : <Sparkles />} />
    ) : (
        <StaffAvatar name={message.author_name} />
    );
    return (
        <Row id={message.id} ours avatar={avatar}>
            <Meta end>
                {!held && <ReplyAction message={message} />}
                {!held && (
                    <MessageActions message={message} onEdit={() => setEditing(true)} flagging={flagging} onFlaggingChange={setFlagging} />
                )}
                {held && <TkBadge tone="red">Held, not sent</TkBadge>}
                {message.delivery === "held" && <TkBadge tone="amber">Held for link approval</TkBadge>}
                {message.delivery === "dropped" && <TkBadge>Dropped, never sent</TkBadge>}
                {message.deleted_at && <TkBadge tone="red">Deleted</TkBadge>}
                {message.flagged && (
                    <TkBadge tone="red" icon={<Flag />}>
                        Flagged
                    </TkBadge>
                )}
                {message.draft_state === "sent" && <TkBadge tone="violet">Sent from a draft</TkBadge>}
                {marker}
                <span>{clock(message.created_at)}</span>
                {channel && <span className="max-md:hidden">· {channel}</span>}
                {agent && (
                    <TkBadge tone="violet" square>
                        Agent
                    </TkBadge>
                )}
                {auto && <TkBadge square>Auto</TkBadge>}
                <Name>
                    {agent
                        ? (message.author_name ?? personaName(ticket))
                        : auto
                          ? (message.author_name ?? (welcome ? "Welcome" : system ? "Automatic message" : release ? "Release watch" : "Automatic reply"))
                          : (message.author_name ?? "Staff")}
                </Name>
                {!agent && !auto && <AccountName message={message} />}
                {!agent && !auto && <span>· Polyfrost team</span>}
            </Meta>
            <Quote message={message} ticket={ticket} />
            {editing ? (
                <EditBox message={message} onDone={() => setEditing(false)} />
            ) : (
                (message.lines?.length ? message.lines : [message.content]).map((content, index) => (
                    <Bubble
                        key={index}
                        message={{ ...message, content }}
                        tone={agent ? "agent" : auto ? "auto" : "team"}
                        struck={held}
                        flagging={flagging}
                        markdown={welcome}
                        names={names}
                    />
                ))
            )}
            {!editing && <Translation message={message} ticket={ticket} />}
            {original}
            <Files ticket={ticket} message={message} onOpenFile={onOpenFile} viewing={viewing} />
            {extras.resolved && <ResolvedMark resolved={extras.resolved} />}
            {extras.updateFailed && (
                <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="size-3.5" />
                    Couldn't update on Discord
                </p>
            )}
            {extras.approvals.map((approval) => (
                <div key={approval.id} className="w-full max-w-md">
                    <LinkApprovalCard ticket={ticket} approval={approval} />
                </div>
            ))}
        </Row>
    );
}

function AccountName({ message, className }: { message: StaffMessage; className?: string }) {
    const account = message.author_account_name;
    if (message.author_kind !== "staff" || !account || account === message.author_name) return null;
    return (
        <span className={cn("font-normal text-muted-foreground", className)} title={`Players see ${message.author_name ?? "this name"}. Account name: ${account}`}>
            {account}
        </span>
    );
}

function ResolvedMark({ resolved }: { resolved: RuleResolved }) {
    return (
        <div className="flex max-w-full flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <TkBadge tone="green" square icon={<Check />}>
                Auto reply · resolved the ticket as {resolvedText(resolved.as, resolved.detail)}
            </TkBadge>
            {resolved.ruleName && (
                <span className="min-w-0 truncate">
                    Rule:{" "}
                    {resolved.ruleId ? (
                        <Link to="/support/rules" search={{ rule: resolved.ruleId } as never} className="text-primary underline-offset-[3px] hover:underline">
                            {resolved.ruleName}
                        </Link>
                    ) : (
                        resolved.ruleName
                    )}
                </span>
            )}
        </div>
    );
}

function NoteMessage({
    message,
    extras,
    onOpenFile,
    viewing,
}: FileProps & {
    message: StaffMessage;
    extras: MessageExtras;
}) {
    const { ticket } = useTicket();
    const [editing, setEditing] = useState(false);
    const { marker, original } = useOriginal(message, extras);
    const persona = personaName(ticket);
    const names = useMentionNames(ticket);
    const automatic = message.author_kind === "auto";
    const staffName = (
        <>
            {message.author_name ?? "Staff"}
            <AccountName message={message} className="ml-1" />
        </>
    );
    const name = message.author_kind === "agent" ? (message.author_name ?? persona) : automatic ? message.author_name : staffName;
    const handoff = message.author_kind === "agent" ? parseHandoff(message.content) : null;
    const kind = message.to_agent && message.maintainer ? "maintainer" : message.to_agent ? "whisper" : "note";
    const label =
        kind === "maintainer"
            ? { icon: <Wrench />, text: "Maintainer note" }
            : kind === "whisper"
              ? { icon: <BotMessageSquare />, text: `Whisper to ${persona}` }
              : { icon: <Lock />, text: "Internal note" };
    return (
        <TkNote
            kind={kind}
            icon={label.icon}
            label={label.text}
            who={name}
            right={
                <>
                    <MessageActions message={message} onEdit={() => setEditing(true)} />
                    {handoff && <TkBadge>Handoff</TkBadge>}
                    {kind === "whisper" && !automatic && !message.deleted_at && agentWorkingAt(ticket, message.created_at) && (
                        <TkBadge tone="violet">Turn started</TkBadge>
                    )}
                    {message.deleted_at && <TkBadge tone="red">Deleted</TkBadge>}
                    {marker}
                    <span>{clock(message.created_at)}</span>
                </>
            }
        >
            <Quote message={message} ticket={ticket} />
            {editing ? (
                <EditBox message={message} onDone={() => setEditing(false)} />
            ) : handoff ? (
                <div>
                    {handoff.title && <p className="font-medium"><RichText content={handoff.title} names={names} staffMentions /></p>}
                    <dl className="mt-1 grid grid-cols-1 gap-x-2.5 gap-y-0.5 text-[13px] leading-[18px] sm:grid-cols-[118px_minmax(0,1fr)]">
                        {handoff.rows.map((row) => (
                            <div key={row.heading} className="contents">
                                <dt className="font-medium text-muted-foreground">{row.heading}</dt>
                                <dd className="mb-1 break-words whitespace-pre-wrap sm:mb-0">
                                    <RichText content={row.text} names={names} staffMentions />
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>
            ) : (
                <div className={cn("break-words whitespace-pre-wrap", message.deleted_at && "text-muted-foreground line-through")}>
                    <RichText content={message.content} names={names} staffMentions />
                </div>
            )}
            {original}
            <div className="mt-2 empty:hidden">
                <Files ticket={ticket} message={message} onOpenFile={onOpenFile} viewing={viewing} />
            </div>
            {message.attachment_ids.length > 0 && message.author_kind === "staff" && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <EyeOff className="size-3.5 shrink-0" aria-hidden />
                    {message.attachment_ids.length === 1 ? "This image stays with the team." : "These images stay with the team."} The player never sees{" "}
                    {message.attachment_ids.length === 1 ? "it" : "them"}.
                </p>
            )}
        </TkNote>
    );
}

function isReleaseMessage(ticket: TicketDetail, message: StaffMessage): boolean {
    const at = new Date(message.created_at).getTime();
    return ticket.events.some(
        (event) =>
            event.kind === "release_watch" &&
            event.data.action === "fired" &&
            event.data.delivered !== false &&
            Math.abs(new Date(event.created_at).getTime() - at) < 60_000,
    );
}

function ReplyAction({ message }: { message: StaffMessage }) {
    const { ticket, composer, removed } = useTicket();
    if (removed || !canReplyTo(message, ticket)) return null;
    return (
        <Button
            variant="ghost"
            size="icon-xs"
            className="-my-1 opacity-0 transition-opacity group-hover/msg:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
            aria-label={`Reply to this message from ${quoteAuthor(message, ticket)}`}
            title="Reply"
            onClick={() => {
                setReplyTarget(ticket.id, message.id);
                composer.setMode("reply");
                requestAnimationFrame(composer.focus);
            }}
        >
            <Reply />
        </Button>
    );
}

function MessageActions({
    message,
    onEdit,
    flagging: flaggingProp,
    onFlaggingChange,
}: {
    message: StaffMessage;
    onEdit: () => void;
    flagging?: boolean;
    onFlaggingChange?: (open: boolean) => void;
}) {
    const { ticket } = useTicket();
    const access = useSupportAccess();
    const [flaggingState, setFlaggingState] = useState(false);
    const flagging = flaggingProp ?? flaggingState;
    const setFlagging = onFlaggingChange ?? setFlaggingState;
    const [confirming, setConfirming] = useState(false);
    const remove = useSupportMutation<void>(
        (session) => supportRequest(session, "DELETE", ticketPath(ticket.id, `/messages/${message.id}`)),
        [["ticket", ticket.id]],
    );
    const editable = canEditMessage(message, access, ticket);
    const deletable = canDeleteMessage(message, access, ticket);
    const flaggable = message.author_kind === "agent" && ticket.can_manage && !message.deleted_at && !message.internal;
    if (!editable && !deletable && !flaggable) return null;
    return (
        <span
            className={cn(
                "-my-1 flex items-center opacity-0 transition-opacity group-hover/msg:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100",
                flagging && "opacity-100",
            )}
        >
            {flaggable && (
                <Button
                    variant="ghost"
                    size="icon-xs"
                    className={cn(flagging && "bg-muted")}
                    onClick={() => setFlagging(true)}
                    aria-label="Flag this reply"
                >
                    <Flag />
                </Button>
            )}
            {editable && (
                <Button variant="ghost" size="icon-xs" onClick={onEdit} aria-label="Edit">
                    <Pencil />
                </Button>
            )}
            {deletable && (
                <Button variant="ghost" size="icon-xs" onClick={() => setConfirming(true)} aria-label="Delete" disabled={remove.isPending}>
                    {remove.isPending ? <Spinner className="size-3" /> : <Trash2 />}
                </Button>
            )}
            {flaggable && <FlagDialog ticket={ticket} message={message} open={flagging} onOpenChange={setFlagging} />}
            <AlertDialog open={confirming} onOpenChange={setConfirming}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete this message?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {message.internal
                                ? "The note stays in the history as deleted."
                                : "It's removed for the player too. On Discord the bot deletes its copy."}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Keep it</AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            onClick={() =>
                                remove.mutate(undefined, {
                                    onSuccess: () => toast.success("Message deleted."),
                                    onError: (error) => toast.error(errorText(error)),
                                })
                            }
                        >
                            Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </span>
    );
}

function EditBox({ message, onDone }: { message: StaffMessage; onDone: () => void }) {
    const { ticket } = useTicket();
    const [content, setContent] = useState(message.content);
    const save = useSupportMutation<string>(
        (session, value) => supportRequest(session, "PUT", ticketPath(ticket.id, `/messages/${message.id}`), { content: value }),
        [["ticket", ticket.id]],
    );
    const trimmed = content.trim();
    return (
        <form
            className="flex w-full min-w-[min(100%,20rem)] flex-col gap-2"
            onSubmit={(event) => {
                event.preventDefault();
                if (!trimmed || trimmed === message.content) return onDone();
                save.mutate(trimmed, { onSuccess: onDone });
            }}
        >
            <Textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                rows={3}
                autoFocus
                aria-label="Edit message"
                className="text-foreground"
            />
            <ErrorNote error={save.error} />
            <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={onDone}>
                    Cancel
                </Button>
                <Button type="submit" size="sm" disabled={save.isPending || !trimmed}>
                    {save.isPending && <Spinner />}
                    Save
                </Button>
            </div>
        </form>
    );
}

function MergedText({ content, target }: { content: string; target: string }) {
    const match = content.match(/#(\d+)/);
    if (!match || match.index === undefined) return <>{content}</>;
    return (
        <>
            {content.slice(0, match.index)}
            <TicketLink id={target} number={Number(match[1])} />
            {content.slice(match.index + match[0].length)}
        </>
    );
}
