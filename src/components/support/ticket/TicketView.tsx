import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, Copy, FileX, Merge, Pause, Play, RefreshCw, UserCheck, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSession } from "@/lib/session";
import { isMe, useSupportAccess } from "@/lib/support/access";
import { SupportError, errorText, supportRequest, ticketPath, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { useSupportStream } from "@/lib/support/events";
import { useTopBarItems } from "@/lib/support/crumbs";
import { clock, atClock } from "@/lib/support/format";
import { useShortcut } from "@/lib/support/shortcuts";
import type { TicketDetail } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Page } from "@/components/page";
import { ErrorNote, QueryState, Spinner } from "@/components/support/shared";
import { Composer } from "@/components/support/ticket/Composer";
import { ResolveDialog } from "@/components/support/ticket/ResolveDialog";
import { TicketSidebar } from "@/components/support/ticket/Sidebar";
import { SplitBar } from "@/components/support/ticket/SplitBar";
import { AgentStatusBanner, EscalationBanner, SolvedBanner } from "@/components/support/ticket/TicketBanners";
import { Timeline } from "@/components/support/ticket/Timeline";
import {
    TicketContext,
    useTicket,
    type ComposerMode,
    type ResolveIntent,
    type TicketContextValue,
} from "@/components/support/ticket/context";
import { BottomSheet } from "@/components/support/ticket/header/BottomSheet";
import { TicketHeader } from "@/components/support/ticket/header/TicketHeader";
import { postMessage } from "@/components/support/ticket/composer/api";
import { TicketCards, TicketNotices } from "@/components/support/ticket/timeline/Cards";
import { dataNumber, dataString, personaName } from "@/components/support/ticket/timeline/lib";
import { useAction, useCanWrite } from "@/components/support/ticket/sidebar/common";
import { TkBanner } from "@/components/support/ticket/ui";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const draftKey = (id: string) => `support-draft:${id}`;

function readDraft(id: string): string {
    try {
        return sessionStorage.getItem(draftKey(id)) ?? "";
    } catch {
        return "";
    }
}

function writeDraft(id: string, text: string) {
    try {
        if (text) sessionStorage.setItem(draftKey(id), text);
        else sessionStorage.removeItem(draftKey(id));
    } catch {
        return;
    }
}

function claimError(error: unknown): string {
    if (error instanceof SupportError && !error.notBuilt) {
        if (error.status === 409 && error.code !== "closed") {
            return "Someone else took this ticket first.";
        }
        if (error.status === 429) return "You're at your claim limit. Release a ticket first.";
    }
    return errorText(error);
}

function isGone(error: unknown): boolean {
    return error instanceof SupportError && (error.status === 404 || error.status === 410);
}

function useLostAt() {
    const { state, retryNow } = useSupportStream();
    const [lostAt, setLostAt] = useState<number | null>(null);
    useEffect(() => {
        if (state === "open") setLostAt(null);
        else if (state === "retrying") setLostAt((current) => current ?? Date.now());
    }, [state]);
    return useMemo(() => ({ lostAt, retry: retryNow }), [lostAt, retryNow]);
}

export function TicketView({ ticketId }: { ticketId: string }) {
    const access = useSupportAccess();
    const stream = useLostAt();
    const query = useSupportQuery<TicketDetail>(["ticket", ticketId], ticketPath(ticketId));
    const ticket = query.data;
    const removed = !!ticket && isGone(query.error);
    useTopBarItems({ live: false, status: false });

    const [mode, setMode] = useState<ComposerMode>("reply");
    const [text, setTextState] = useState(() => readDraft(ticketId));
    const setText = useCallback(
        (value: string) => {
            setTextState(value);
            writeDraft(ticketId, value);
        },
        [ticketId],
    );
    const [sending, setSending] = useState(false);
    const focusRef = useRef<() => void>(() => undefined);
    const registerFocus = useCallback((focus: () => void) => {
        focusRef.current = focus;
    }, []);
    const focus = useCallback(() => {
        requestAnimationFrame(() => focusRef.current());
    }, []);

    const [selecting, setSelecting] = useState(false);
    const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set());
    const [intent, setIntent] = useState<ResolveIntent | null>(null);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const phone = useIsMobile();

    const claimMutation = useSupportMutation<void>(
        (session) => supportRequest(session, "POST", ticketPath(ticketId, "/claim")),
        [["ticket", ticketId], ["tickets"], ["feed"]],
    );
    const { mutate: claimMutate } = claimMutation;
    const claim = useCallback(() => {
        claimMutate(undefined, {
            onSuccess: () => toast.success("You claimed this ticket."),
            onError: (error) => toast.error(claimError(error)),
        });
    }, [claimMutate]);

    const { refetch } = query;
    const refresh = useCallback(() => refetch(), [refetch]);

    const [takeoverDone, setTakeoverDone] = useState<number | null>(null);
    const takeover = useMemo(() => {
        if (!ticket) return null;
        const last = [...ticket.events]
            .reverse()
            .find((event) => event.kind === "takeover" || event.kind === "assign" || event.kind === "claim" || event.kind === "release");
        if (!last || last.kind !== "takeover" || last.id === takeoverDone) return null;
        if (isMe(access, ticket.assignee_id, ticket.assignee_name) || !isMe(access, dataNumber(last.data, "from"))) return null;
        return last;
    }, [ticket, access, takeoverDone]);
    const draftEmpty = !text.trim();
    useEffect(() => {
        if (takeover && draftEmpty) setTakeoverDone(takeover.id);
    }, [takeover, draftEmpty]);

    const value = useMemo<TicketContextValue | null>(() => {
        if (!ticket) return null;
        return {
            ticket,
            access,
            mine: isMe(access, ticket.assignee_id, ticket.assignee_name),
            takenFromMe: takeover,
            removed,
            refresh,
            composer: { mode, setMode, text, setText, sending, setSending, focus, registerFocus },
            selection: {
                active: selecting,
                ids: selected,
                start: () => {
                    setSelected(new Set());
                    setSelecting(true);
                },
                toggle: (id: number) =>
                    setSelected((current) => {
                        const next = new Set(current);
                        if (next.has(id)) next.delete(id);
                        else next.add(id);
                        return next;
                    }),
                cancel: () => {
                    setSelecting(false);
                    setSelected(new Set());
                },
            },
            resolve: { intent, open: setIntent, close: () => setIntent(null) },
            claim,
            sidebar: { open: sidebarOpen, setOpen: setSidebarOpen },
            stream,
        };
    }, [ticket, access, takeover, removed, refresh, mode, text, setText, sending, focus, registerFocus, selecting, selected, intent, claim, sidebarOpen, stream]);

    const live = !!ticket && !removed;
    const claimable =
        live &&
        ticket.can_manage &&
        ticket.status !== "closed" &&
        ticket.assignee_id === null &&
        ticket.ownership !== "agent" &&
        !claimMutation.isPending;
    useShortcut("c", claim, { enabled: claimable });

    const scrollRef = useRef<HTMLDivElement>(null);
    const nearBottom = useRef(true);
    const count = (ticket?.messages.length ?? 0) + (ticket?.events.length ?? 0) + (ticket?.agent_typing ? 1 : 0);
    useLayoutEffect(() => {
        const box = scrollRef.current;
        if (box && nearBottom.current) box.scrollTop = box.scrollHeight;
    }, [count, removed, stream.lostAt]);
    const typing = !!ticket?.agent_typing;
    useEffect(() => {
        const box = scrollRef.current;
        if (!typing || !box?.firstElementChild) return;
        const observer = new ResizeObserver(() => {
            if (nearBottom.current) box.scrollTop = box.scrollHeight;
        });
        observer.observe(box.firstElementChild);
        return () => observer.disconnect();
    }, [typing, removed]);

    if (!ticket || !value) {
        return (
            <Page>
                <QueryState query={query} rows={6}>
                    {null}
                </QueryState>
                {query.error && (
                    <Button variant="outline" size="sm" className="w-fit" asChild>
                        <Link to="/support">
                            <ArrowLeft />
                            Back to the queue
                        </Link>
                    </Button>
                )}
            </Page>
        );
    }

    return (
        <TicketContext.Provider value={value}>
            {removed ? (
                <Removed text={text} />
            ) : (
                <div className="flex h-[calc(100svh-3rem)] min-h-0 flex-col">
                    <Banners />
                    <div
                        className={cn(
                            "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)]",
                            !selecting && "lg:grid-cols-[minmax(0,1fr)_360px]",
                        )}
                    >
                        <div className="relative flex min-h-0 min-w-0 flex-col">
                            <EscalationBanner />
                            <TicketHeader />
                            <AgentStatusBanner />
                            <SolvedBanner />
                            <TicketCards />
                            <div
                                ref={scrollRef}
                                onScroll={(event) => {
                                    const box = event.currentTarget;
                                    nearBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
                                }}
                                className="min-h-0 flex-1 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent_0,#000_36px)]"
                            >
                                <div className="flex min-h-full flex-col justify-end gap-3 p-3 md:p-4">
                                    {query.error && !removed && <ErrorNote error={query.error} />}
                                    <Timeline />
                                    <TicketNotices />
                                </div>
                            </div>
                            {selecting && (
                                <div className="shrink-0">
                                    <SplitBar />
                                </div>
                            )}
                            {!selecting && <Composer />}
                        </div>
                        {!selecting && (
                            <aside className="hidden min-h-0 overflow-y-auto overscroll-contain border-l bg-background lg:block">
                                <TicketSidebar />
                            </aside>
                        )}
                    </div>
                </div>
            )}
            {phone ? (
                <BottomSheet open={sidebarOpen && !removed} onOpenChange={setSidebarOpen} title="Ticket details" bodyClassName="px-0 pb-0">
                    <TicketSidebar phone />
                </BottomSheet>
            ) : (
                <Sheet open={sidebarOpen && !removed} onOpenChange={setSidebarOpen}>
                    <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-[360px]">
                        <SheetHeader className="border-b pr-12">
                            <SheetTitle>Ticket details</SheetTitle>
                        </SheetHeader>
                        <TicketSidebar />
                    </SheetContent>
                </Sheet>
            )}
            {!removed && <ResolveDialog />}
        </TicketContext.Provider>
    );
}

function Banners() {
    const { ticket, access, takenFromMe: takeover, composer, stream, refresh } = useTicket();
    const session = useSession();
    const phone = useIsMobile();
    const textRef = useRef(composer.text);
    textRef.current = composer.text;
    const merged = [...ticket.events].reverse().find((event) => event.kind === "merge" && event.data.action === "merged_into");
    const target = merged ? dataString(merged.data, "ticket_id") : null;
    const number = merged ? dataNumber(merged.data, "number") : null;
    const takenFromMe = !!takeover && composer.text.trim().length > 0;
    const pausedUntil =
        ticket.ownership === "agent" && ticket.agent_paused_until && new Date(ticket.agent_paused_until).getTime() > Date.now()
            ? ticket.agent_paused_until
            : null;
    const pause = pausedUntil ? [...ticket.events].reverse().find((event) => event.kind === "pause") : undefined;
    const pausedBy = pause ? (isMe(access, pause.actor_user_id, pause.actor_name) ? "you" : pause.actor_name) : null;
    const canWrite = useCanWrite();
    const action = useAction();
    const resume = () =>
        void action
            .run("resume", (current) => supportRequest(current, "DELETE", ticketPath(ticket.id, "/agent-pause")))
            .then((result) => !result.ok && toast.error(errorText(result.error)));

    const sendAsHelper = async () => {
        const content = composer.text.trim();
        if (!content || composer.sending) return;
        composer.setSending(true);
        try {
            await postMessage(session, ticket.id, { content, as_helper: true });
            if (textRef.current.trim() === content) composer.setText("");
            toast.success("Sent as a helper reply.");
            void refresh();
        } catch (error) {
            toast.error(errorText(error));
        } finally {
            composer.setSending(false);
        }
    };

    return (
        <>
            {merged && (
                <TkBanner
                    tone="blue"
                    icon={<Merge />}
                    actions={
                        target && (
                            <Button variant="outline" size="xs" asChild>
                                <Link to="/support/tickets/$ticketId" params={{ ticketId: target }}>
                                    Open {number !== null ? `#${number}` : "it"}
                                    <ArrowUpRight />
                                </Link>
                            </Button>
                        )
                    }
                >
                    {merged.actor_name ?? "Someone"} merged this ticket into {number !== null ? `#${number}` : "another ticket"}. Replies here
                    are off.
                </TkBanner>
            )}
            {stream?.lostAt != null && (
                <TkBanner
                    tone="red"
                    icon={<WifiOff />}
                    actions={
                        <Button variant="outline" size="xs" onClick={stream.retry}>
                            <RefreshCw />
                            Retry now
                        </Button>
                    }
                >
                    Live updates stopped. New messages may be missing. Reconnecting…
                </TkBanner>
            )}
            {takenFromMe && takeover && (
                <TkBanner
                    tone="warn"
                    icon={<UserCheck />}
                    actions={
                        <>
                            {ticket.can_note && composer.mode === "reply" && (
                                <Button
                                    variant="outline"
                                    size="xs"
                                    className="border-amber-500/40 text-amber-700 dark:text-amber-400"
                                    disabled={composer.sending}
                                    onClick={() => void sendAsHelper()}
                                >
                                    Send as helper
                                </Button>
                            )}
                            <Button
                                variant="ghost"
                                size="xs"
                                className="text-amber-700 dark:text-amber-400"
                                onClick={() => composer.setText("")}
                            >
                                Discard draft
                            </Button>
                        </>
                    }
                >
                    {takeover.actor_name ?? "Someone"} took over this ticket. Your draft is kept.
                </TkBanner>
            )}
            {pausedUntil &&
                (phone ? (
                    <TkBanner tone="warn" icon={<Pause />}>
                        {pausedBy ? `Paused by ${pausedBy}` : "Paused"} · resumes {clock(pausedUntil)}
                    </TkBanner>
                ) : (
                    <TkBanner
                        tone="warn"
                        icon={<Pause />}
                        actions={
                            canWrite && (
                                <Button
                                    variant="outline"
                                    size="xs"
                                    className="text-amber-700 dark:text-amber-400"
                                    disabled={action.busy !== null}
                                    onClick={resume}
                                >
                                    {action.busy === "resume" ? <Spinner /> : <Play />}
                                    Resume now
                                </Button>
                            )
                        }
                    >
                        {pause?.actor_name ? `Paused by ${pause.actor_name}` : "Paused"} · {personaName(ticket)} resumes {atClock(pausedUntil)} unless you
                        reply or take over
                    </TkBanner>
                ))}
        </>
    );
}

function Removed({ text }: { text: string }) {
    const [copied, setCopied] = useState<boolean | null>(text ? null : false);
    useEffect(() => {
        if (!text) return;
        let live = true;
        navigator.clipboard
            .writeText(text)
            .then(() => live && setCopied(true))
            .catch(() => live && setCopied(false));
        return () => {
            live = false;
        };
    }, [text]);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            toast.success("Draft copied.");
        } catch {
            toast.error("Couldn't copy it. Select the text and copy it by hand.");
        }
    };
    return (
        <div className="flex h-[calc(100svh-3rem)] flex-col items-center justify-center gap-4 p-6 text-center">
            <div className="flex flex-col items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-lg bg-muted">
                    <FileX className="size-4" />
                </span>
                <div>
                    <h1 className="text-sm font-medium tracking-[-0.01em]">This ticket was removed</h1>
                    <p className="mt-1 max-w-[360px] text-sm text-muted-foreground">
                        A data deletion request can remove a ticket for good.
                        {copied ? " Your draft is still in your clipboard." : ""}
                    </p>
                </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
                {text && copied === false && (
                    <Button variant="outline" size="sm" onClick={() => void copy()}>
                        <Copy />
                        Copy your draft
                    </Button>
                )}
                <Button variant="outline" size="sm" asChild>
                    <Link to="/support">
                        <ArrowLeft />
                        Back to the queue
                    </Link>
                </Button>
            </div>
        </div>
    );
}
