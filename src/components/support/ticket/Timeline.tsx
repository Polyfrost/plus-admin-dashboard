import { useEffect, useMemo, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { clockInline } from "@/lib/support/format";
import { query as queryString, useSupportQuery } from "@/lib/support/api";
import type { LinkApproval, Page, StaffMessage, TicketEvent } from "@/lib/support/types";
import { ErrorNote } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { AttachmentViewer } from "@/components/support/ticket/attachments/AttachmentViewer";
import { EventLine } from "@/components/support/ticket/timeline/EventLine";
import { LinkApprovalCard } from "@/components/support/ticket/timeline/LinkApprovals";
import { MessageItem, type MessageExtras } from "@/components/support/ticket/timeline/MessageItem";
import { dataNumber, personaName, useProjects, welcomeId, type TicketExtras } from "@/components/support/ticket/timeline/lib";
import { isClearRecord, isCleared } from "@/components/support/ticket/timeline/screening";
import { AgentAvatar, SysLine } from "@/components/support/ticket/ui";

type Item =
    | { kind: "message"; at: number; order: number; message: StaffMessage }
    | { kind: "event"; at: number; order: number; event: TicketEvent };

const EMPTY: LinkApproval[] = [];

function fileParam(search: unknown): string | null {
    if (search && typeof search === "object" && "file" in search) {
        const value = (search as { file?: unknown }).file;
        if (typeof value === "string" && value) return value.split("?")[0];
    }
    return null;
}

export function Timeline() {
    const { ticket, stream } = useTicket();
    const linked = useRouterState({ select: (state) => fileParam(state.location.search) });
    const [viewing, setViewing] = useState<string | null>(() => linked);
    useEffect(() => {
        if (linked) setViewing(linked);
    }, [linked]);
    const projects = useProjects().data ?? [];
    const persona = personaName(ticket);

    const held = ticket.messages.some((message) => message.delivery === "held");
    const openOnTicket = ticket.link_approvals ? ticket.link_approvals.some((approval) => approval.status === "open") : held;
    const fallback = useSupportQuery<LinkApproval[] | Page<LinkApproval>>(
        ["link-approvals", "open"],
        openOnTicket && ticket.view === "full" ? `/admin/support/link-approvals${queryString({ status: "open" })}` : null,
        { retry: false },
    );
    const approvals = useMemo(() => {
        const data = fallback.data;
        const rows = (Array.isArray(data) ? data : (data?.items ?? EMPTY)).filter((approval) => approval.ticket_id === ticket.id);
        if (!ticket.link_approvals) return rows;
        const enriched = new Map(rows.map((approval) => [approval.id, approval]));
        return ticket.link_approvals.map((approval) => {
            const extra = enriched.get(approval.id);
            return extra ? { ...approval, ...extra } : approval;
        });
    }, [ticket.link_approvals, ticket.id, fallback.data]);

    const { items, extras, loose, welcome } = useMemo(() => {
        const welcome = welcomeId(ticket);
        const messageIds = new Set(ticket.messages.map((message) => message.id));
        const extras = new Map<number, MessageExtras>();
        const extra = (id: number) => {
            let value = extras.get(id);
            if (!value) {
                value = { edit: null, updateFailed: false, screen: null, held: null, approvals: [] };
                extras.set(id, value);
            }
            return value;
        };
        const lines: TicketEvent[] = [];
        const mergeTargets = new Map<number, string>();
        for (const message of ticket.messages) if (message.merged_into_id) mergeTargets.set(message.id, message.merged_into_id);
        const folded = new Set<number>();
        const split = ticket.events.find((event) => event.kind === "merge" && event.data.action === "split_from");
        const splitNumber = split ? dataNumber(split.data, "number") : null;
        if (split && splitNumber !== null) {
            const splitAt = new Date(split.created_at).getTime();
            const line = ticket.messages.find(
                (message) =>
                    message.author_kind === "system" &&
                    !message.internal &&
                    message.id !== welcome &&
                    message.content.includes(`#${splitNumber}`) &&
                    Math.abs(new Date(message.created_at).getTime() - splitAt) < 60_000,
            );
            if (line) folded.add(line.id);
        }
        for (const event of ticket.events) {
            const messageId = dataNumber(event.data, "message_id");
            if (messageId !== null && messageIds.has(messageId)) {
                const target = mergeTargets.get(messageId);
                if (target && event.kind === "merge" && event.data.action === "merged_into") {
                    folded.add(messageId);
                    lines.push({ ...event, data: { ...event.data, ticket_id: target } });
                    continue;
                }
                if (event.kind === "edit") extra(messageId).edit = event;
                if (event.kind === "discord_update_failed") {
                    extra(messageId).updateFailed = true;
                    continue;
                }
                if (event.kind === "screen" && !isClearRecord(event) && !isCleared(ticket, event)) {
                    extra(messageId).screen = event;
                    continue;
                }
                if (event.kind === "held_reply") {
                    extra(messageId).held = event;
                    continue;
                }
            }
            lines.push(event);
        }
        for (let index = lines.length - 1; index > 0; index -= 1) {
            const status = lines[index];
            const issue = lines[index - 1];
            if (
                status.kind === "status" &&
                status.data.to === "resolved" &&
                issue.kind === "issue" &&
                (issue.data.action === "linked" || !issue.data.action) &&
                issue.actor_user_id === status.actor_user_id &&
                Math.abs(new Date(status.created_at).getTime() - new Date(issue.created_at).getTime()) < 60_000
            ) {
                lines[index] = {
                    ...status,
                    data: { ...status.data, linked_issue: { repo: issue.data.repo, number: issue.data.number, url: issue.data.url } },
                };
                lines.splice(index - 1, 1);
                index -= 1;
            }
        }
        const loose: LinkApproval[] = [];
        for (const approval of approvals) {
            if (messageIds.has(approval.message_id)) extra(approval.message_id).approvals.push(approval);
            else if (approval.status === "open") loose.push(approval);
        }
        const start = Math.min(...ticket.messages.map((message) => new Date(message.created_at).getTime()));
        const items: Item[] = [
            ...ticket.messages.filter((message) => !folded.has(message.id)).map((message) => ({
                kind: "message" as const,
                at: message.id === welcome ? start : new Date(message.created_at).getTime(),
                order: message.id === welcome ? -3 : 0,
                message,
            })),
            ...lines.map((event) => ({
                kind: "event" as const,
                at: event === split && welcome !== null ? start : new Date(event.created_at).getTime(),
                order: event === split && welcome !== null ? -2 : event.kind === "status" && event.data.reason === "created" ? -1 : 1,
                event,
            })),
        ];
        items.sort((a, b) => a.at - b.at || a.order - b.order);
        return { items, extras, loose, welcome };
    }, [ticket, approvals]);

    const none: MessageExtras = { edit: null, updateFailed: false, screen: null, held: null, approvals: [] };
    const started = (ticket as TicketExtras).agent_turn_started_at ?? null;

    return (
        <div className="flex flex-col gap-3 lg:[body:has(.flag-dialog)_&]:pl-[380px]">
            {items.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nothing here yet.</p>}
            {items.map((item, index) =>
                item.kind === "message" ? (
                    <MessageItem
                        key={`m${item.message.id}`}
                        message={item.message}
                        previous={previousContact(items, index)}
                        extras={extras.get(item.message.id) ?? none}
                        onOpenFile={setViewing}
                        viewing={viewing}
                        welcome={item.message.id === welcome}
                    />
                ) : (
                    <EventLine key={`e${item.event.id}`} event={item.event} ticket={ticket} projects={projects} />
                ),
            )}
            {loose.map((approval) => (
                <LinkApprovalCard key={approval.id} ticket={ticket} approval={approval} />
            ))}
            {openOnTicket && <ErrorNote error={fallback.error} />}
            {ticket.agent_typing && (
                <div className="flex max-w-[78%] flex-row-reverse gap-2 self-end" role="status">
                    <AgentAvatar />
                    <div className="flex flex-col items-end gap-1">
                        <div className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
                            <TurnClock since={started} />
                            <b className="font-medium text-foreground">{persona}</b>
                        </div>
                        <span
                            className="inline-flex items-center gap-[3px] rounded-2xl rounded-bl-[4px] bg-card px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--border)]"
                            aria-hidden
                        >
                            <i className="size-1.5 animate-bounce rounded-full bg-muted-foreground" />
                            <i className="size-1.5 animate-bounce rounded-full bg-muted-foreground opacity-70 [animation-delay:150ms]" />
                            <i className="size-1.5 animate-bounce rounded-full bg-muted-foreground opacity-40 [animation-delay:300ms]" />
                        </span>
                    </div>
                </div>
            )}
            {stream?.lostAt != null && (
                <SysLine icon={<RefreshCw />}>
                    Older than {clockInline(new Date(stream.lostAt).toISOString())}. Reload when the connection is back to see newer
                    messages.
                </SysLine>
            )}
            <AttachmentViewer ticket={ticket} openId={viewing} onOpenChange={setViewing} />
        </div>
    );
}

function previousContact(items: Item[], index: number): StaffMessage | null {
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
        const item = items[cursor];
        if (item.kind === "message" && item.message.author_kind === "contact") return item.message;
    }
    return null;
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
