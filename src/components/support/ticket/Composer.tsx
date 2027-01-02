import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { BotMessageSquare, ChevronDown, CircleCheck, Eye, EyeOff, ImagePlus, Lock, Merge, Paperclip, Pause, Plus, Reply, Send, X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSession } from "@/lib/session";
import { isMe } from "@/lib/support/access";
import { isSupportError, supportRequest, ticketPath, useInvalidateSupport } from "@/lib/support/api";
import { describeError } from "@/lib/support/copy";
import { useStreamEvent } from "@/lib/support/events";
import { SEND_KEY, modHint, modShortcut, useShortcut } from "@/lib/support/shortcuts";
import type { Macro, PostMessage, Resolution, StaffMember, Suggestion } from "@/lib/support/types";
import { Chip, ErrorNote, Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuShortcut,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { useTicket, type ComposerMode } from "./context";
import {
    MAX_CHARS,
    agentName,
    askHandover,
    acceptHandover,
    charCount,
    keepHandover,
    macroActionParts,
    playerName,
    postMessage,
    renderMacro,
    takeOver,
    useMacros,
    useSuggestions,
} from "./composer/api";
import { replyTarget, setReplyTarget, setResolveSender, useReplyTarget } from "./composer/bridge";
import { canWhisperOn, dataNumber, dataString } from "./timeline/lib";
import { canReplyTo, quoteAuthor, quoteSnippet } from "./timeline/Quote";
import { HandoverAsked, HandoverWaiting, type HandoverRequest } from "./composer/Handover";
import { MacroPicker, SlashMacroMenu, useSlashMacros } from "./composer/MacroPicker";
import { MentionMenu, insertMention, mentionAt, useMentionStaff } from "./composer/MentionMenu";
import { OwnershipPrompt, type PromptChoice, type PromptKind } from "./composer/OwnershipPrompt";
import { IMAGE_ACCEPT, MAX_IMAGES, imageFiles, usePendingImages } from "./composer/images";
import { PendingImages } from "./composer/PendingImages";
import { ResolvesChip, macroResolvesAs, suggestionResolvesAs } from "./composer/Resolves";
import { Suggestions } from "./composer/Suggestions";

interface Outgoing {
    content: string;
    macroId: string | null;
    fromBox: boolean;
    imageIds: string[];
    triage?: boolean;
}

interface PendingPrompt {
    kind: PromptKind;
    outgoing: Outgoing;
    thenResolve: boolean;
}

type Flags = Pick<PostMessage, "internal" | "to_agent" | "as_helper">;

const MODE_KEYS: Record<ComposerMode, string> = { reply: "r", note: "n", whisper: "w" };

const MODE_ACTIVE: Record<ComposerMode, string> = {
    reply: "bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary",
    note: "bg-amber-500/15 text-amber-700 hover:bg-amber-500/20 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-400",
    whisper: "bg-violet-500/16 text-violet-600 hover:bg-violet-500/22 hover:text-violet-600 dark:text-violet-400 dark:hover:text-violet-400",
};

const SEND_TONE: Record<ComposerMode, string> = {
    reply: "",
    note: "bg-amber-500 text-amber-950 hover:bg-amber-500/85",
    whisper: "bg-violet-600 text-white hover:bg-violet-600/85",
};

export function Composer() {
    const { ticket, access, mine, takenFromMe: takeover, removed, refresh, composer, resolve, stream } = useTicket();
    const session = useSession();
    const invalidate = useInvalidateSupport();
    const phone = useIsMobile();
    const boxRef = useRef<HTMLTextAreaElement>(null);
    const textRef = useRef(composer.text);
    textRef.current = composer.text;

    const [macro, setMacro] = useState<{ id: string; name: string; resolves: Resolution | null } | null>(null);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [rendering, setRendering] = useState(false);
    const [renderError, setRenderError] = useState<unknown>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<unknown>(null);
    const [prompt, setPrompt] = useState<PendingPrompt | null>(null);
    const [promptBusy, setPromptBusy] = useState(false);
    const [promptError, setPromptError] = useState<unknown>(null);
    const [asked, setAsked] = useState<{ owner: string | null } | null>(null);
    const [handoverBusy, setHandoverBusy] = useState(false);
    const [handoverError, setHandoverError] = useState<unknown>(null);
    const [dismissed, setDismissed] = useState<ReadonlySet<number>>(new Set());
    const [focused, setFocused] = useState(false);
    const [slashClosed, setSlashClosed] = useState<string | null>(null);
    const [slashActive, setSlashActive] = useState(0);
    const slashId = useId();
    const [caret, setCaret] = useState(0);
    const [mentionClosed, setMentionClosed] = useState<string | null>(null);
    const [mentionActive, setMentionActive] = useState(0);
    const mentionId = useId();
    const replyToId = useReplyTarget(ticket.id);
    const replyTo = replyToId === null ? undefined : ticket.messages.find((message) => message.id === replyToId && canReplyTo(message, ticket));
    const images = usePendingImages(session, ticket.id);
    const fileRef = useRef<HTMLInputElement>(null);
    const dragDepth = useRef(0);
    const [dragging, setDragging] = useState(false);

    const closed = ticket.status === "closed";
    const takenFromMe = takeover !== null;
    const helperOnly = (!ticket.can_manage && ticket.can_note) || (takenFromMe && ticket.can_note);
    const canReply = ticket.can_manage || helperOnly;
    const mergedInto = [...ticket.events]
        .reverse()
        .find((event) => event.kind === "merge" && event.data.action === "merged_into");
    const mergedTarget = mergedInto ? dataString(mergedInto.data, "ticket_id") : null;
    const mergedNumber = mergedInto ? dataNumber(mergedInto.data, "number") : null;
    const canNote = ticket.can_note;
    const draftWaiting =
        ticket.ownership === "agent" &&
        (!!ticket.draft_ready ||
            ticket.messages.some((message) => message.draft_state === "pending" && !message.deleted_at));
    const answersInNote = ticket.ownership !== "agent" && ticket.can_manage && !closed;
    const canWhisper = canWhisperOn(ticket, takenFromMe);
    const agentPaused = !!ticket.agent_paused_until && new Date(ticket.agent_paused_until).getTime() > Date.now();
    const agentWorking = ticket.ownership === "agent" && !draftWaiting && !agentPaused;
    const discordOnly =
        ticket.contact_discord ?? (!ticket.user && !!ticket.contact && !ticket.contact.linked && !!ticket.contact.discord_user_id);
    const ownedByOther = (ticket.ownership === "claimed" || ticket.ownership === "assigned") && !mine;
    const owner = ticket.assignee_name;
    const agent = agentName(ticket);
    const player = playerName(ticket);

    const modes: ComposerMode[] = [];
    if (canReply) modes.push("reply");
    if (canNote) modes.push("note");
    if (canWhisper) modes.push("whisper");
    const mode: ComposerMode = modes.includes(composer.mode) ? composer.mode : (modes[0] ?? "reply");
    const { setMode, registerFocus, setSending } = composer;

    useEffect(() => {
        if (modes.length > 0 && composer.mode !== mode) setMode(mode);
    }, [composer.mode, mode, modes.length, setMode]);

    useEffect(() => {
        registerFocus(() => boxRef.current?.focus());
    }, [registerFocus]);

    const agentHandling = ticket.ownership === "agent" || (!!ticket.info_gathering && !mine);
    const defaultWhisper = agentHandling && canWhisper;
    const wasDefaultWhisper = useRef(false);
    useEffect(() => {
        const empty = !textRef.current.trim();
        if (defaultWhisper && empty) setMode("whisper");
        else if (!defaultWhisper && wasDefaultWhisper.current && empty) setMode("reply");
        wasDefaultWhisper.current = defaultWhisper;
    }, [ticket.id, defaultWhisper, setMode]);

    const [copied, setCopied] = useState<{ target: string; draft: boolean } | null>(null);
    useEffect(() => {
        if (!mergedTarget || copied?.target === mergedTarget) return;
        const draft = textRef.current.trim();
        setCopied({ target: mergedTarget, draft: !!draft });
        if (!draft) return;
        try {
            const key = `support-draft:${mergedTarget}`;
            const existing = sessionStorage.getItem(key) ?? "";
            if (!existing.includes(draft)) sessionStorage.setItem(key, existing.trim() ? `${existing.trimEnd()}\n\n${draft}` : draft);
        } catch {
            return;
        }
    }, [mergedTarget, copied]);

    useEffect(() => {
        setMacro(null);
        setPrompt(null);
        setAsked(null);
        setError(null);
        setRenderError(null);
        setHandoverError(null);
        setDismissed(new Set());
    }, [ticket.id]);

    useEffect(() => {
        if (macro && !composer.text.trim()) setMacro(null);
    }, [composer.text, macro]);

    useStreamEvent((event, data) => {
        if (event !== "handover_kept" || data.ticket_id !== ticket.id) return;
        if (typeof data.requester_id !== "number" || !isMe(access, data.requester_id)) return;
        setAsked(null);
        toast(`${owner ?? "The owner"} kept this ticket. Your reply is still in the box.`);
        void refresh();
    });

    useEffect(() => {
        if (!asked) return;
        if (mine) {
            toast(`${asked.owner ?? "The owner"} handed it over. Your reply is ready to send.`);
            setAsked(null);
        } else if (!ownedByOther) {
            setAsked(null);
        }
    }, [asked, mine, ownedByOther]);

    const slashMatch = /^\/(\S*)$/.exec(composer.text);
    const slashQuery = slashMatch && focused && !removed && slashClosed !== composer.text ? slashMatch[1] : null;
    const slash = useSlashMacros(slashQuery, ticket.category);
    const slashOpen = slashQuery !== null;
    const slashIndex = Math.min(slashActive, Math.max(0, slash.items.length - 1));

    useEffect(() => {
        setSlashActive(0);
    }, [slashQuery]);

    const rosterAllowed = access.view || access.rules;
    const mentionAtCaret =
        mode === "note" && rosterAllowed && focused && !removed && !slashOpen ? mentionAt(composer.text, Math.min(caret, composer.text.length)) : null;
    const mention = mentionAtCaret && mentionClosed !== `${mentionAtCaret.start}:${composer.text}` ? mentionAtCaret : null;
    const mentionStaff = useMentionStaff(mention?.query ?? null, mode === "note" && rosterAllowed, access);
    const mentionOpen = mention !== null;
    const mentionIndex = Math.min(mentionActive, Math.max(0, mentionStaff.items.length - 1));

    useEffect(() => {
        setMentionActive(0);
    }, [mention?.query]);

    const pickMention = (member: StaffMember) => {
        if (!mention) return;
        const next = insertMention(textRef.current, mention, member.name);
        composer.setText(next.text);
        setCaret(next.caret);
        requestAnimationFrame(() => boxRef.current?.setSelectionRange(next.caret, next.caret));
    };

    const macros = useMacros(macro !== null);
    const macroInfo: Macro | undefined = macro ? macros.data?.find((item) => item.id === macro.id) : undefined;
    const suggestionsOn = canReply && !closed && !removed;
    const suggestions = useSuggestions(ticket.id, suggestionsOn);

    const count = charCount(composer.text);
    const over = count > MAX_CHARS;
    const content = composer.text.trim();

    const post = async (out: Outgoing, flags: Flags) => {
        const body: PostMessage = { content: out.content, internal: flags.internal ?? false };
        if (flags.to_agent) body.to_agent = true;
        if (flags.as_helper) body.as_helper = true;
        if (out.triage) body.triage = true;
        if (out.macroId) body.macro_id = out.macroId;
        if (out.imageIds.length > 0) body.image_ids = out.imageIds;
        if (replyTo) body.reply_to_id = replyTo.id;
        let posted;
        try {
            posted = await postMessage(session, ticket.id, body);
        } catch (caught) {
            if (out.fromBox && out.imageIds.length > 0 && isSupportError(caught, "image_missing")) images.reuploadAll();
            throw caught;
        }
        if (replyTarget(ticket.id) === replyToId) setReplyTarget(ticket.id, null);
        if (out.fromBox) {
            if (textRef.current.trim() === out.content) composer.setText("");
            if (out.imageIds.length > 0) images.clear(out.imageIds);
            setMacro(null);
        }
        if (posted.claimed) toast.success("Claimed");
        void invalidate("ticket", ticket.id, "suggestions");
        await refresh();
    };

    const latestSend = useRef<() => Promise<void>>(async () => {});
    latestSend.current = async () => {
        const text = textRef.current.trim();
        if (!text && images.ids.length === 0) return;
        await post({ content: text, macroId: macro?.id ?? null, fromBox: true, imageIds: images.ids }, {});
    };

    useEffect(() => {
        const id = ticket.id;
        setResolveSender(id, () => latestSend.current());
        return () => setResolveSender(id, null);
    }, [ticket.id]);

    const openPrompt = (kind: PromptKind, outgoing: Outgoing, thenResolve: boolean) => {
        setPromptError(null);
        setPrompt({ kind, outgoing, thenResolve });
    };

    const run = async (key: string, task: () => Promise<void>, out?: Outgoing) => {
        setBusy(key);
        setSending(true);
        setError(null);
        try {
            await task();
        } catch (caught) {
            if (out && isSupportError(caught, "not_owner")) {
                void refresh();
                openPrompt("owner", out, false);
            } else if (out && isSupportError(caught, "agent_owner")) {
                void refresh();
                openPrompt("agent", out, false);
            } else if (!(caught instanceof DOMException && caught.name === "AbortError")) {
                if (isSupportError(caught, "closed")) void refresh();
                setError(caught);
            }
        } finally {
            setBusy(null);
            setSending(false);
        }
    };

    const sendPublic = (out: Outgoing, key: string, thenResolve = false) => {
        if (helperOnly) {
            if (thenResolve) return;
            void run(key, () => post(out, { as_helper: true }), out);
            return;
        }
        if (ticket.ownership === "agent") {
            openPrompt("agent", out, thenResolve);
            return;
        }
        if (ownedByOther) {
            openPrompt("owner", out, thenResolve);
            return;
        }
        if (thenResolve) {
            resolve.open("send_and_resolve");
            return;
        }
        void run(key, () => post(out, {}), out);
    };

    const fromBox = (triage = false): Outgoing => ({
        content,
        macroId: macro?.id ?? null,
        fromBox: true,
        imageIds: images.ids,
        triage,
    });

    const locked = removed || busy !== null || rendering || composer.sending;
    const replyBlocked = mode === "reply" && (closed || !canReply);
    const imagesPending = images.uploading || images.failed;
    const hasBody = !!content || images.ids.length > 0;
    const canSubmit = hasBody && !over && !locked && !replyBlocked && !imagesPending;
    const sendDisabled = over || locked || replyBlocked || imagesPending;
    const canSendResolve = mode === "reply" && ticket.can_manage && !helperOnly && !closed && !removed;
    const showTriage = mode === "reply" && ticket.can_manage && ticket.ownership === "up_for_grabs" && !closed;

    const submit = () => {
        if (!hasBody && !sendDisabled) {
            boxRef.current?.focus();
            return;
        }
        if (!canSubmit) return;
        const out = fromBox();
        if (mode === "note") {
            void run("send", () => post(out, { internal: true }));
            return;
        }
        if (mode === "whisper") {
            void run("send", () => post(out, { internal: true, to_agent: true }));
            return;
        }
        sendPublic(out, "send");
    };

    const sendAndResolve = () => {
        if (!hasBody && canSendResolve && !over && !locked) {
            boxRef.current?.focus();
            return;
        }
        if (!canSendResolve || !hasBody || over || locked || imagesPending) return;
        sendPublic(fromBox(), "send", true);
    };

    const choose = async (choice: PromptChoice) => {
        if (!prompt) return;
        const { outgoing, thenResolve } = prompt;
        setPromptBusy(true);
        setSending(true);
        setPromptError(null);
        let tookOver = false;
        try {
            if (choice === "whisper") {
                setMode("whisper");
                await post(outgoing, { internal: true, to_agent: true });
            } else if (choice === "helper") {
                await post(outgoing, { as_helper: true });
            } else if (choice === "ask") {
                await askHandover(session, ticket.id);
                setAsked({ owner });
                toast.success(`Asked ${owner ?? "the owner"} to hand it over`);
                void refresh();
            } else {
                await takeOver(session, ticket.id);
                tookOver = true;
                toast.success("You took over this ticket");
                await refresh();
                if (thenResolve) resolve.open("send_and_resolve");
                else await post(outgoing, {});
            }
            setPrompt(null);
        } catch (caught) {
            if (tookOver) {
                setPrompt(null);
                setError(caught);
            } else if (isSupportError(caught, "agent_owner") && prompt.kind !== "agent") {
                void refresh();
                openPrompt("agent", outgoing, thenResolve);
            } else if (isSupportError(caught, "not_owner") && prompt.kind !== "owner") {
                void refresh();
                openPrompt("owner", outgoing, thenResolve);
            } else {
                setPromptError(caught);
            }
        } finally {
            setPromptBusy(false);
            setSending(false);
        }
    };

    const pick = async (picked: Macro, replace = false) => {
        setPickerOpen(false);
        setRendering(true);
        setRenderError(null);
        try {
            const rendered = await renderMacro(session, picked.id, ticket.id);
            const current = replace ? "" : textRef.current;
            composer.setText(current.trim() ? `${current.trimEnd()}\n\n${rendered.content}` : rendered.content);
            setMacro({ id: picked.id, name: picked.name, resolves: macroResolvesAs(picked) });
            if (replace) images.dropOtherMacros(picked.images ?? []);
            await images.addMacro(picked.id, picked.images ?? []);
        } catch (caught) {
            setRenderError(caught);
        } finally {
            setRendering(false);
            boxRef.current?.focus();
        }
    };

    const applySuggestion = async (suggestion: Suggestion) => {
        const current = textRef.current;
        composer.setText(current.trim() ? `${current.trimEnd()}\n\n${suggestion.content}` : suggestion.content);
        setMacro({ id: suggestion.macro_id, name: suggestion.macro_name, resolves: suggestionResolvesAs(suggestion) });
        setMode("reply");
        boxRef.current?.focus();
        setRendering(true);
        await images.addMacro(suggestion.macro_id, suggestion.images ?? []);
        setRendering(false);
    };

    const sendSuggestion = async (suggestion: Suggestion) => {
        const key = `suggestion:${suggestion.rule_id}`;
        let imageIds: string[] | null = [];
        if (suggestion.images?.length) {
            const attached = suggestion.images;
            imageIds = null;
            await run(key, async () => {
                imageIds = await images.uploadMacro(suggestion.macro_id, attached);
            });
        }
        if (!imageIds) return;
        sendPublic({ content: suggestion.content, macroId: suggestion.macro_id, fromBox: false, imageIds }, key);
    };

    const pauseAgent = () =>
        void run("pause", async () => {
            await supportRequest(session, "PUT", ticketPath(ticket.id, "/agent-pause"));
            toast.success(`${agent} is paused on this ticket for 30 minutes.`);
            await refresh();
        });

    const handOver = async (request: HandoverRequest) => {
        setHandoverBusy(true);
        setHandoverError(null);
        try {
            await acceptHandover(session, ticket.id, request.id);
            toast.success(`Handed over to ${request.requester_name ?? "them"}`);
            await refresh();
        } catch (caught) {
            setHandoverError(caught);
        } finally {
            setHandoverBusy(false);
        }
    };

    const keep = async (request: HandoverRequest) => {
        setHandoverBusy(true);
        setHandoverError(null);
        try {
            await keepHandover(session, ticket.id, request.id);
            setDismissed((current) => new Set(current).add(request.id));
            void refresh();
        } catch (caught) {
            setHandoverError(caught);
        } finally {
            setHandoverBusy(false);
        }
    };

    const switchMode = (next: ComposerMode) => {
        setMode(next);
        requestAnimationFrame(() => boxRef.current?.focus());
    };

    useShortcut("r", () => switchMode("reply"), { enabled: canReply && !removed });
    useShortcut("n", () => switchMode("note"), { enabled: canNote && !removed });
    useShortcut("w", () => switchMode("whisper"), { enabled: canWhisper && !removed });
    useShortcut("r", () => switchMode("reply"), { enabled: canReply && !removed, modifier: true });
    useShortcut("n", () => switchMode("note"), { enabled: canNote && !removed, modifier: true });
    useShortcut("w", () => switchMode("whisper"), { enabled: canWhisper && !removed, modifier: true });
    useShortcut(
        "e",
        () => {
            if (mode === "reply" && hasBody) sendAndResolve();
            else resolve.open("resolve");
        },
        { enabled: ticket.can_manage && !removed && !closed },
    );

    if (mergedInto) {
        return (
            <div className="flex min-h-16 shrink-0 items-center justify-center gap-2 border-t bg-background p-3 text-[13px] text-muted-foreground">
                <Merge className="size-4 shrink-0" aria-hidden />
                <span>
                    {copied?.draft
                        ? `Your draft was copied to ${mergedNumber !== null ? `#${mergedNumber}` : "the other ticket"}.`
                        : `Replies are off. This ticket was merged into ${mergedNumber !== null ? `#${mergedNumber}` : "another ticket"}.`}
                </span>
            </div>
        );
    }

    if (!canNote) {
        return (
            <div className="flex min-h-16 shrink-0 items-center justify-center gap-2 border-t bg-background p-2.5 text-xs text-muted-foreground md:p-3 md:text-[13px]">
                <Lock className="size-3.5 shrink-0 md:size-4" aria-hidden />
                <span>You can read tickets. Replies, notes and claiming need Manage support.</span>
            </div>
        );
    }

    const handoverAsks = (ticket.handover_requests ?? []).filter((request) => !dismissed.has(request.id));
    const ownerAsk = mine && access.manage ? handoverAsks[0] : undefined;
    const myRequest = (ticket.handover_requests ?? []).some((request) =>
        isMe(access, request.requester_id, request.requester_name),
    );
    const waiting = ownedByOther && (asked !== null || myRequest);

    const suggestionItems = suggestionsOn && mode === "reply" ? (suggestions.data ?? []) : [];
    const suggestionHint = helperOnly
        ? "This goes out as a helper reply, so it won't count as accepted and the macro's actions are skipped."
        : ownedByOther
          ? "Sent as a helper reply, a suggestion won't count as accepted and its macro's actions are skipped."
          : null;

    const macroParts = macroInfo ? macroActionParts(macroInfo.actions, macroInfo.triage) : [];
    const actionsSkipped = mode !== "reply" || helperOnly;
    const resolvesOnSend = !actionsSkipped && !closed ? (macro?.resolves ?? null) : null;

    const triageInPlay = macroInfo?.triage || (slashOpen && slash.items.some((item) => item.triage));
    let hint: ReactNode = null;
    if (stream?.lostAt != null) hint = "Sending still works";
    else if (mode === "whisper") {
        hint = (
            <>
                <Plus className="size-3 shrink-0" aria-hidden />
                Root-cause reminder added
            </>
        );
    }
    else if (helperOnly && !takenFromMe && ticket.escalated_at && owner) {
        hint = `A note or helper reply clears the escalation and tells ${owner}`;
    } else if (mode === "reply" && !helperOnly && !closed && triageInPlay) {
        if (mine) hint = "Sending a triage macro keeps your claim as is";
        else if (ticket.ownership === "up_for_grabs") hint = "A triage macro doesn't claim the ticket.";
    }

    const modeLabel: Record<ComposerMode, { icon: ReactNode; label: string }> = {
        reply: { icon: <Reply />, label: helperOnly ? "Helper reply" : "Reply" },
        note: { icon: <Lock />, label: "Note" },
        whisper: { icon: <BotMessageSquare />, label: "Whisper" },
    };

    const audience =
        mode === "note"
            ? { icon: <EyeOff />, text: "Only staff see this", warn: false }
            : mode === "whisper"
              ? {
                    icon: <EyeOff />,
                    text: answersInNote
                        ? `${agent} answers in an internal note. ${player} sees nothing.`
                        : `Only staff and ${agent} see this`,
                    warn: false,
                }
              : helperOnly
                ? { icon: <Eye />, text: `${player} sees this as a helper reply`, warn: false }
                : ticket.ownership === "agent"
                  ? { icon: <Eye />, text: `${player} sees this. ${agent} is handling the ticket.`, warn: true }
                  : { icon: <Eye />, text: discordOnly ? `${player} sees this in their Discord DMs` : `${player} sees this`, warn: false };

    const placeholder =
        mode === "note"
            ? "Note for the team. The player won't see it. Type / for macros."
            : mode === "whisper"
              ? answersInNote
                  ? `Ask ${agent} about this ticket. It doesn't take the ticket over.`
                  : draftWaiting && !agentPaused
                  ? `Whisper to ${agent}. It starts a new turn that replaces this draft.`
                  : agentWorking
                  ? `Whisper to ${agent}. It starts a turn right away.`
                  : `Whisper to ${agent}. It reads this before its next reply.`
              : draftWaiting
                ? `Write your own reply to ${player} instead…`
                : discordOnly
                  ? `Reply to ${player}. It goes to their Discord DMs.`
                  : `Reply to ${player}. Type / for macros.`;

    const sendLabel =
        mode === "note" ? "Add note" : mode === "whisper" ? (phone ? "Whisper" : `Whisper to ${agent}`) : helperOnly ? "Send as helper" : "Send";
    const moreSends = mode === "reply" && (canSendResolve || showTriage);
    const sendIcon = mode === "note" ? <Lock /> : mode === "whisper" ? <BotMessageSquare /> : <Send />;
    const phonePause = phone && mode === "whisper" && agentWorking && ticket.can_manage && access.manage;

    const carriesFiles = (event: DragEvent<HTMLDivElement>) => !removed && event.dataTransfer.types.includes("Files");

    return (
        <div
            className="relative flex shrink-0 flex-col gap-2 border-t bg-background p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:p-3 md:pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onDragEnter={(event) => {
                if (!carriesFiles(event)) return;
                event.preventDefault();
                dragDepth.current += 1;
                setDragging(true);
            }}
            onDragOver={(event) => {
                if (!carriesFiles(event)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
            }}
            onDragLeave={(event) => {
                if (!carriesFiles(event)) return;
                dragDepth.current = Math.max(0, dragDepth.current - 1);
                if (dragDepth.current === 0) setDragging(false);
            }}
            onDrop={(event) => {
                if (!carriesFiles(event)) return;
                event.preventDefault();
                dragDepth.current = 0;
                setDragging(false);
                images.add(imageFiles(event.dataTransfer.files));
                boxRef.current?.focus();
            }}
        >
            {dragging && (
                <div className="pointer-events-none absolute inset-1 z-40 flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary/70 bg-background/90 text-sm font-medium text-foreground">
                    <ImagePlus className="size-4 text-primary" aria-hidden />
                    {mode === "reply" ? "Drop images to attach" : "Drop images to attach. Only staff see them."}
                </div>
            )}
            {ownerAsk && (
                <HandoverAsked
                    request={ownerAsk}
                    busy={handoverBusy}
                    error={handoverError}
                    onHandOver={() => void handOver(ownerAsk)}
                    onKeep={() => void keep(ownerAsk)}
                />
            )}
            {waiting && <HandoverWaiting owner={owner} />}
            <Suggestions
                items={suggestionItems}
                onUse={(suggestion) => void applySuggestion(suggestion)}
                onSend={(suggestion) => void sendSuggestion(suggestion)}
                sending={busy?.startsWith("suggestion:") ? busy.slice("suggestion:".length) : null}
                disabled={locked}
                hint={suggestionHint}
            />
            <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5">
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Message type">
                    {modes.map((item) => (
                        <Button
                            key={item}
                            type="button"
                            size="xs"
                            variant="ghost"
                            className={cn(item === mode && MODE_ACTIVE[item])}
                            aria-pressed={item === mode}
                            aria-keyshortcuts={`${modShortcut(MODE_KEYS[item])} ${MODE_KEYS[item].toUpperCase()}`}
                            title={`${modeLabel[item].label} (${modHint(MODE_KEYS[item])})`}
                            disabled={removed}
                            onClick={() => switchMode(item)}
                        >
                            {!phone && modeLabel[item].icon}
                            {modeLabel[item].label}
                            <span className="ml-0.5 hidden text-[11px] font-medium opacity-70 sm:inline" aria-hidden>
                                {modHint(MODE_KEYS[item])}
                            </span>
                        </Button>
                    ))}
                </div>
                <span
                    className={cn(
                        "ml-auto flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground [&>svg]:size-3.5 [&>svg]:shrink-0",
                        audience.warn && "text-amber-700 dark:text-amber-400",
                    )}
                >
                    {audience.icon}
                    <span className="min-w-0 truncate">{audience.text}</span>
                </span>
            </div>
            {mode === "reply" && closed && (
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Lock className="size-3.5 shrink-0" aria-hidden />
                    This ticket is closed, so replies can't be sent. Notes still work.
                </p>
            )}
            {replyTo && (
                <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <Reply className="size-3.5 shrink-0" aria-hidden />
                    <span className="shrink-0">
                        Replying to <b className="font-medium text-foreground">{quoteAuthor(replyTo, ticket)}</b>
                    </span>
                    <span className="min-w-0 truncate">{quoteSnippet(replyTo)}</span>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Don't reply to that message"
                        title="Don't reply to that message"
                        disabled={locked}
                        onClick={() => setReplyTarget(ticket.id, null)}
                    >
                        <X />
                    </Button>
                </div>
            )}
            <PendingImages
                images={images.images}
                notice={images.notice}
                staffOnly={mode !== "reply"}
                player={player}
                disabled={locked}
                onRemove={images.remove}
                onRetry={images.retry}
            />
            <div className="relative">
                {slashOpen && (
                    <SlashMacroMenu
                        id={slashId}
                        query={slashQuery}
                        items={slash.items}
                        active={slashIndex}
                        pending={slash.pending}
                        error={slash.error}
                        onActive={setSlashActive}
                        onPick={(picked) => void pick(picked, true)}
                    />
                )}
                {mention && (
                    <MentionMenu
                        id={mentionId}
                        query={mention.query}
                        items={mentionStaff.items}
                        active={mentionIndex}
                        pending={mentionStaff.pending}
                        error={mentionStaff.error}
                        now={Date.now()}
                        onActive={setMentionActive}
                        onPick={pickMention}
                    />
                )}
                <Textarea
                    ref={boxRef}
                    role={slashOpen || mentionOpen ? "combobox" : undefined}
                    aria-expanded={slashOpen || mentionOpen ? true : undefined}
                    aria-controls={slashOpen ? slashId : mentionOpen ? mentionId : undefined}
                    aria-activedescendant={
                        slashOpen && slash.items.length > 0
                            ? `${slashId}-${slashIndex}`
                            : mentionOpen && mentionStaff.items.length > 0
                              ? `${mentionId}-${mentionIndex}`
                              : undefined
                    }
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    value={composer.text}
                    disabled={removed}
                    placeholder={placeholder}
                    aria-label={mode === "note" ? "Internal note" : mode === "whisper" ? `Whisper to ${agent}` : "Reply"}
                    aria-invalid={over || undefined}
                    className={cn(
                        "max-h-64 min-h-11 overflow-y-auto rounded-[10px] text-sm leading-5 max-md:resize-none md:min-h-[60px] md:text-sm",
                        mode === "note" && "border-amber-500/40 bg-amber-500/7 dark:bg-amber-500/7",
                        mode === "whisper" && "border-violet-500/45 bg-violet-500/8 dark:bg-violet-500/8",
                    )}
                    onChange={(event) => {
                        setSlashClosed(null);
                        setCaret(event.target.selectionStart);
                        composer.setText(event.target.value);
                    }}
                    onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
                    onPaste={(event) => {
                        const files = imageFiles(event.clipboardData.files);
                        if (files.length === 0) return;
                        event.preventDefault();
                        images.add(files);
                    }}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229)) return;
                        if (mention) {
                            const count = mentionStaff.items.length;
                            if (event.key === "ArrowDown" && count > 0) {
                                event.preventDefault();
                                setMentionActive((mentionIndex + 1) % count);
                                return;
                            }
                            if (event.key === "ArrowUp" && count > 0) {
                                event.preventDefault();
                                setMentionActive((mentionIndex - 1 + count) % count);
                                return;
                            }
                            if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && !event.ctrlKey && !event.metaKey && count > 0) {
                                event.preventDefault();
                                pickMention(mentionStaff.items[mentionIndex]);
                                return;
                            }
                            if (event.key === "Escape") {
                                event.preventDefault();
                                setMentionClosed(`${mention.start}:${composer.text}`);
                                return;
                            }
                        }
                        if (slashOpen) {
                            const count = slash.items.length;
                            if (event.key === "ArrowDown" && count > 0) {
                                event.preventDefault();
                                setSlashActive((slashIndex + 1) % count);
                                return;
                            }
                            if (event.key === "ArrowUp" && count > 0) {
                                event.preventDefault();
                                setSlashActive((slashIndex - 1 + count) % count);
                                return;
                            }
                            if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && count > 0) {
                                event.preventDefault();
                                void pick(slash.items[slashIndex], true);
                                return;
                            }
                            if (event.key === "Escape") {
                                event.preventDefault();
                                setSlashClosed(composer.text);
                                return;
                            }
                        }
                        if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && event.shiftKey) {
                            event.preventDefault();
                            if (mode === "reply" && canSendResolve) sendAndResolve();
                        } else if (event.key === "Enter" && !event.shiftKey && !event.altKey && (!phone || event.ctrlKey || event.metaKey)) {
                            event.preventDefault();
                            submit();
                        } else if (event.key === "Escape") {
                            event.currentTarget.blur();
                        }
                    }}
                />
            </div>
            {macro && (
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                    <Zap className="size-3.5 shrink-0" aria-hidden />
                    <span className="font-medium text-foreground">{macro.name}</span>
                    {macroInfo?.stale && <Chip tone="warn">Stale</Chip>}
                    {resolvesOnSend && <ResolvesChip as={resolvesOnSend} label="Resolves on send" />}
                    {macroParts.length > 0 && (
                        <span className={cn(actionsSkipped && "line-through")}>With it: {macroParts.join(" · ")}</span>
                    )}
                    {macroParts.length > 0 && actionsSkipped && (
                        <span>{helperOnly ? "Skipped on a helper reply." : "Only applied on a reply."}</span>
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Keep the text, drop the macro"
                        title="Keep the text, drop the macro"
                        onClick={() => setMacro(null)}
                    >
                        <X />
                    </Button>
                </div>
            )}
            {over ? (
                <p className="text-xs text-destructive" role="alert">
                    {count.toLocaleString("en-US")} / 4,000. {describeError(422, "too_long", {})}
                </p>
            ) : (
                count > MAX_CHARS - 400 && (
                    <p className="text-xs text-muted-foreground tabular-nums">{count.toLocaleString("en-US")} / 4,000</p>
                )
            )}
            <ErrorNote error={renderError} />
            <ErrorNote error={error} />
            <div className="flex flex-wrap items-center gap-1.5">
                {phonePause ? (
                    <Button type="button" size="sm" variant="outline" disabled={locked} onClick={pauseAgent}>
                        {busy === "pause" ? <Spinner className="size-3.5" /> : <Pause />}
                        Pause
                    </Button>
                ) : (
                    <>
                        <MacroPicker
                            open={pickerOpen}
                            onOpenChange={setPickerOpen}
                            onPick={(picked) => void pick(picked)}
                            category={ticket.category}
                            disabled={removed || rendering}
                            onClosed={() => boxRef.current?.focus()}
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={removed || images.images.length >= MAX_IMAGES}
                            aria-label="Attach images"
                            title={
                                images.images.length >= MAX_IMAGES
                                    ? `A message can have up to ${MAX_IMAGES} images`
                                    : "Attach images. You can also paste or drop them."
                            }
                            onClick={() => fileRef.current?.click()}
                        >
                            <Paperclip />
                        </Button>
                        <input
                            ref={fileRef}
                            type="file"
                            accept={IMAGE_ACCEPT}
                            multiple
                            hidden
                            tabIndex={-1}
                            onChange={(event) => {
                                images.add(imageFiles(event.target.files));
                                event.target.value = "";
                                boxRef.current?.focus();
                            }}
                        />
                    </>
                )}
                {rendering && <Spinner className="text-muted-foreground" />}
                {hint &&
                    (phone ? (
                        <span className="min-w-0 flex-1 basis-0 truncate text-xs text-muted-foreground [&>svg]:mr-1.5 [&>svg]:inline [&>svg]:align-[-2px]">
                            {hint}
                        </span>
                    ) : (
                        <span className="flex min-w-0 flex-1 basis-40 items-center gap-1.5 text-xs text-muted-foreground">{hint}</span>
                    ))}
                <span className="ml-auto flex items-center">
                    <Button
                        size={phone && mode === "reply" ? "icon-sm" : "sm"}
                        className={cn(SEND_TONE[mode], moreSends && "rounded-r-none")}
                        disabled={sendDisabled}
                        onClick={submit}
                        title={phone ? sendLabel : `${sendLabel} (Enter)`}
                        aria-label={sendLabel}
                        aria-keyshortcuts={phone ? undefined : "Enter"}
                    >
                        {busy === "send" || busy === "triage" ? <Spinner className="size-3.5" /> : sendIcon}
                        {!(phone && mode === "reply") && sendLabel}
                    </Button>
                    {moreSends && (
                        <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                                <Button
                                    size="icon-sm"
                                    className={cn("w-6 rounded-l-none border-l border-l-primary-foreground/25", SEND_TONE[mode])}
                                    disabled={locked}
                                    aria-label="More ways to send"
                                >
                                    <ChevronDown />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-64">
                                {canSendResolve && (
                                    <DropdownMenuItem
                                        disabled={over || locked || (hasBody && imagesPending)}
                                        onSelect={() => (hasBody ? sendAndResolve() : resolve.open("resolve"))}
                                    >
                                        <CircleCheck className="text-muted-foreground" />
                                        {hasBody ? "Send and resolve" : "Resolve without a reply"}
                                        {!phone && <DropdownMenuShortcut>{hasBody ? `${SEND_KEY}+Shift+Enter` : "e"}</DropdownMenuShortcut>}
                                    </DropdownMenuItem>
                                )}
                                {showTriage && (
                                    <DropdownMenuItem disabled={!hasBody || over || locked || imagesPending} onSelect={() => sendPublic(fromBox(true), "triage")}>
                                        <Reply className="text-muted-foreground" />
                                        <span className="flex flex-col">
                                            Reply without claiming
                                            <span className="text-xs text-muted-foreground">It stays up for grabs</span>
                                        </span>
                                    </DropdownMenuItem>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </span>
            </div>
            <OwnershipPrompt
                kind={prompt?.kind ?? null}
                onClose={() => setPrompt(null)}
                onChoose={(choice) => void choose(choice)}
                busy={promptBusy}
                error={promptError}
                agent={agent}
                player={player}
                owner={owner}
                canAssign={access.assign}
                canWhisper={canWhisper}
                thenResolve={prompt?.thenResolve ?? false}
            />
        </div>
    );
}
