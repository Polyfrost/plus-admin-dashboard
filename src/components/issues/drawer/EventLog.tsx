import type { ReactNode } from "react";
import { ArrowRightLeft, Bell, Bot, Check, CircleDot, Fingerprint, FlaskConical, Gauge, History, Lightbulb, Pin, PinOff, RotateCcw, Send, Sparkles, Trash2, Undo2 } from "lucide-react";
import { clock } from "@/lib/support/format";
import { useSupportAccess } from "@/lib/support/access";
import { DATA_LOSS_KINDS, useSendStatus, type DataLossKind, type IssueEvent, type SendOutcome } from "@/lib/issues-api";
import { SysLine } from "@/components/support/ticket/ui";
import { BAND_LABELS, DATA_LOSS_LABELS, SEVERITY_LABELS } from "@/components/issues/parts";

type Data = Record<string, unknown> | null;

function pick(data: Data, key: string): unknown {
    if (!data) return undefined;
    const after = data.after;
    if (after && typeof after === "object" && key in (after as Record<string, unknown>)) return (after as Record<string, unknown>)[key];
    return data[key];
}

function before(data: Data, key: string): unknown {
    const value = data?.before;
    if (value && typeof value === "object") return (value as Record<string, unknown>)[key];
    return data?.[`from_${key}`] ?? (key === "band" ? data?.from : undefined);
}

function text(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value : null;
}

function severityText(value: unknown): string {
    const key = text(value);
    return key && key in SEVERITY_LABELS ? SEVERITY_LABELS[key as keyof typeof SEVERITY_LABELS].toLowerCase() : "a severity";
}

function bandText(value: unknown): string {
    if (typeof value === "number" && value >= 0 && value <= 3) return `P${value}`;
    const key = text(value)?.toLowerCase();
    return key && key in BAND_LABELS ? BAND_LABELS[key as keyof typeof BAND_LABELS] : "a band";
}

function lossText(value: unknown): string {
    if (!Array.isArray(value)) return "";
    const kinds = value.filter((kind): kind is DataLossKind => DATA_LOSS_KINDS.includes(kind as DataLossKind));
    return kinds.length ? `, data loss: ${kinds.map((kind) => DATA_LOSS_LABELS[kind]).join(", ")}` : ", no data loss";
}

function shortHash(value: unknown): string {
    return text(value)?.slice(0, 8) ?? "";
}

function count(value: unknown, one: string, many = `${one}s`): string {
    const number = typeof value === "number" ? value : 0;
    return `${number} ${number === 1 ? one : many}`;
}

function yesNo(value: unknown): string {
    return value === true ? "yes" : value === false ? "no" : "a value";
}

function pendingOf(data: Data): number {
    return typeof data?.pending === "number" ? data.pending : 0;
}

function sendText(who: string, data: Data, live?: SendOutcome): string {
    const what = text(data?.kind) === "test_build" ? "a test build" : "a question";
    if (text(data?.retry_ticket_id) && data?.sent !== 1) return `${who} tried to send ${what} to a linked ticket again, but it didn't go through`;
    const sent = live ? live.sent : typeof data?.sent === "number" ? data.sent : 0;
    const pending = live ? (live.pending ?? 0) : pendingOf(data);
    if (pending > 0) return `${who} started sending ${what} to ${count(sent + pending, "linked ticket")}`;
    return `${who} sent ${what} to ${count(sent, "linked ticket")}`;
}

function describe(event: IssueEvent): { icon: ReactNode; text: string; tone?: "warn" | "red" | "agent" } {
    const who = event.actor_name ?? "The tracker";
    const data = event.data;
    switch (event.kind) {
        case "severity_override":
        case "severity_set":
            return { icon: <Gauge />, text: `${who} set severity to ${severityText(pick(data, "severity"))}${lossText(pick(data, "data_loss_kinds"))}` };
        case "severity_cleared":
            return { icon: <Undo2 />, text: `${who} cleared the severity override` };
        case "repro_override":
        case "repro_set":
            return { icon: <FlaskConical />, text: `${who} set Has repro to ${yesNo(pick(data, "has_repro") ?? pick(data, "value"))}` };
        case "repro_cleared":
            return { icon: <Undo2 />, text: `${who} cleared the Has repro override` };
        case "regression_override":
        case "regression_set":
            return { icon: <RotateCcw />, text: `${who} set Regression to ${yesNo(pick(data, "regression") ?? pick(data, "value"))}` };
        case "regression_cleared":
            return { icon: <Undo2 />, text: `${who} cleared the Regression override` };
        case "pinned":
            return { icon: <Pin />, text: `${who} pinned it` };
        case "unpinned":
            return { icon: <PinOff />, text: `${who} unpinned it` };
        case "priority_set":
            return { icon: <Gauge />, text: `${who} set priority to ${bandText(pick(data, "band") ?? pick(data, "manual_band"))}` };
        case "priority_cleared":
            return { icon: <Undo2 />, text: `${who} cleared the manual priority` };
        case "guessed": {
            const severity = pick(data, "severity");
            if (pick(data, "status") === "screened") return { icon: <Bot />, text: "Not guessed: screening flagged the text", tone: "warn" };
            if (pick(data, "status") === "failed") return { icon: <Bot />, text: "Haiku's guess failed", tone: "warn" };
            return { icon: <Sparkles />, text: `Haiku guessed ${severityText(severity)}${lossText(pick(data, "data_loss_kinds"))}`, tone: "agent" };
        }
        case "band_changed": {
            const from = before(data, "band");
            const to = pick(data, "band") ?? data?.to;
            return { icon: <History />, text: from !== undefined ? `Band went from ${bandText(from)} to ${bandText(to)}` : `Band changed to ${bandText(to)}` };
        }
        case "transferred": {
            const from = text(data?.from) ?? text(before(data, "repo"));
            const to = text(data?.to) ?? text(pick(data, "repo"));
            return { icon: <ArrowRightLeft />, text: from && to ? `Moved from ${from} to ${to}` : "Moved to another repo" };
        }
        case "gone":
            return {
                icon: <Trash2 />,
                text: text(data?.reason) === "transferred_out" ? "Moved out of Polyfrost" : text(data?.reason) === "repo_removed" ? "Its repo left the tracker" : "Deleted on GitHub",
                tone: "red",
            };
        case "restored":
            return { icon: <CircleDot />, text: "Back on GitHub" };
        case "fingerprint_added":
            return { icon: <Fingerprint />, text: `${who} added crash fingerprint ${shortHash(data?.fingerprint)}` };
        case "fingerprint_removed":
            return { icon: <Fingerprint />, text: `${who} removed crash fingerprint ${shortHash(data?.fingerprint)}: not this bug` };
        case "workaround_drafted":
            return { icon: <Lightbulb />, text: `${who} wrote a workaround` };
        case "workaround_approved":
            return { icon: <Check />, text: `${who} approved the workaround` };
        case "workaround_cleared":
            return { icon: <Undo2 />, text: `${who} cleared the workaround` };
        case "workaround_sent":
            return { icon: <Send />, text: `${who} sent the workaround to ${count(data?.sent, "ticket")}` };
        case "sent_to_tickets":
            return { icon: <Send />, text: sendText(who, data) };
        case "alerted": {
            const alert = text(data?.kind);
            const what = alert === "stale_p0" ? "sat at P0 with no PR" : alert === "band_jump" ? `jumped to ${bandText(data?.band)}` : "entered P0";
            return { icon: <Bell />, text: `Alerted ${count(data?.recipients, "person", "people")}: it ${what}`, tone: "warn" };
        }
        default:
            return { icon: <History />, text: event.kind.replace(/_/g, " ") };
    }
}

function EventRow({ event, described }: { event: IssueEvent; described: ReturnType<typeof describe> }) {
    const client = event.via === "mcp" && event.client_name ? ` from ${event.client_name}` : "";
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <SysLine icon={described.icon} tone={described.tone} className="max-w-full self-start text-left [&>svg]:self-start [&>svg]:mt-px">
                {described.text}
                {client}
                {` · ${clock(event.created_at)}`}
            </SysLine>
            {event.note && <p className="ml-5 text-xs break-words text-muted-foreground">“{event.note}”</p>}
        </div>
    );
}

function SendEventRow({ event, issueId, sendId }: { event: IssueEvent; issueId: string; sendId: string }) {
    const access = useSupportAccess();
    const status = useSendStatus(issueId, access.dev || access.manage ? sendId : null);
    const who = event.actor_name ?? "The tracker";
    return <EventRow event={event} described={{ icon: <Send />, text: sendText(who, event.data, status.data) }} />;
}

export function EventLog({ events, issueId }: { events: IssueEvent[]; issueId: string }) {
    const sorted = [...events].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return (
        <div className="flex flex-col gap-2">
            {sorted.map((event) => {
                const sendId = event.kind === "sent_to_tickets" && pendingOf(event.data) > 0 ? text(event.data?.send_id) : null;
                return sendId ? (
                    <SendEventRow key={event.id} event={event} issueId={issueId} sendId={sendId} />
                ) : (
                    <EventRow key={event.id} event={event} described={describe(event)} />
                );
            })}
        </div>
    );
}
