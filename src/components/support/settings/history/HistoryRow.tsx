import { Link } from "@tanstack/react-router";
import { ArrowRight, FileDiff, Server } from "lucide-react";
import { cn } from "@/lib/utils";
import { dateTime } from "@/lib/support/format";
import type { AgentMode, SettingsHistoryRow } from "@/lib/support/types";
import { StaffAvatar } from "@/components/support/ticket/ui";
import { Card, Head, ModeBadge, Pill, hhmm, isToday, shortDate, whenLabel } from "@/components/support/settings/agent/ui";
import { diffKey, isSafetyKey, listEffect, reasonLabel, shownKey, sourceLabel } from "@/components/support/settings/history/labels";
import { changeLines, listChanges, short, withContext, type ShownLine } from "@/components/support/settings/history/diff";

const MODE_VALUES = new Set(["off", "shadow", "draft", "send"]);

type RowData = {
    reason?: string;
    ticket_id?: string;
    ticket_number?: number;
    via?: string;
    action_via?: string;
    client?: string;
    note?: string;
};

function rowData(row: SettingsHistoryRow): RowData {
    return (row.data ?? {}) as RowData;
}

function isModeKey(key: string): boolean {
    return key === "support_agent.mode" || /^support_agent\.(category|project)_modes\./.test(key) || key === "support.pointer.mode";
}

function isDateKey(key: string): boolean {
    return key === "support_kb.fresh_since";
}

export function isRemoval(row: SettingsHistoryRow): boolean {
    if (!isSafetyKey(row.key)) return false;
    const list = listChanges(row.before, row.after);
    return list ? list.removed.length > 0 : row.after === null || row.after === undefined;
}

function Value({ keyName, value }: { keyName: string; value: unknown }) {
    if (isModeKey(keyName) && typeof value === "string" && MODE_VALUES.has(value)) return <ModeBadge mode={value as AgentMode} />;
    if (keyName === "support_agent.enabled" && typeof value === "boolean") return <ModeBadge mode={value ? "send" : "off"} />;
    if (value === undefined || value === null) {
        return <span className="text-muted-foreground">{isModeKey(keyName) ? "No override" : "Not set"}</span>;
    }
    if (isDateKey(keyName) && typeof value === "string") return <span>{shortDate(value)}</span>;
    return <span>{short(value)}</span>;
}

export function Summary({ row }: { row: SettingsHistoryRow }) {
    const list = listChanges(row.before, row.after);
    if (list && (list.added.length || list.removed.length)) {
        const parts = [...list.added.map((item) => ({ item, added: true })), ...list.removed.map((item) => ({ item, added: false }))];
        return (
            <span className="flex items-center gap-2">
                {parts.slice(0, 2).map((part) => (
                    <span key={`${part.added}-${part.item}`} className={part.added ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}>
                        {part.added ? "+" : "−"} {part.item}
                    </span>
                ))}
                {parts.length > 2 && <span className="text-muted-foreground">+{parts.length - 2}</span>}
            </span>
        );
    }
    return (
        <span className="flex items-center gap-1 tabular-nums">
            <Value keyName={row.key} value={row.before} />
            <ArrowRight aria-label="to" className="size-3.5 shrink-0" />
            <Value keyName={row.key} value={row.after} />
        </span>
    );
}

function noteParts(row: SettingsHistoryRow): string[] {
    const data = rowData(row);
    const parts: string[] = [];
    if (data.reason) parts.push(reasonLabel(data.reason));
    if (data.note) parts.push(data.note);
    if (data.via === "mcp") {
        const from = data.action_via && data.action_via !== data.reason ? `, from ${sourceLabel(data.action_via)}` : "";
        parts.push(`via MCP${from}${data.client ? ` · ${data.client}` : ""}`);
    }
    if (data.via === "api") parts.push("via the API");
    return parts;
}

function Note({ row }: { row: SettingsHistoryRow }) {
    const data = rowData(row);
    const parts = noteParts(row);
    const ticket = data.ticket_id ? (data.ticket_number ? `#${data.ticket_number}` : "Ticket") : null;
    return (
        <span className="text-xs text-muted-foreground">
            {parts.join(" · ")}
            {ticket && (
                <>
                    {parts.length > 0 && " · "}
                    <Link
                        to="/support/tickets/$ticketId"
                        params={{ ticketId: data.ticket_id! }}
                        onClick={(event) => event.stopPropagation()}
                        className="hover:text-foreground hover:underline"
                    >
                        {ticket}
                    </Link>
                </>
            )}
        </span>
    );
}

function Actor({ row }: { row: SettingsHistoryRow }) {
    if (row.actor_user_id === null) {
        return (
            <span className="inline-flex min-w-0 items-center gap-1.5">
                <Server className="size-3.5 shrink-0" />
                <span>System</span>
            </span>
        );
    }
    const name = row.actor_name ?? `User ${row.actor_user_id}`;
    return (
        <span className="inline-flex min-w-0 items-center gap-1.5">
            <StaffAvatar name={name} size={20} />
            <span className="truncate">{name}</span>
        </span>
    );
}

export function HistoryRow({
    row,
    selected,
    marked,
    onSelect,
}: {
    row: SettingsHistoryRow;
    selected: boolean;
    marked: boolean;
    onSelect: () => void;
}) {
    return (
        <tr
            data-row={row.id}
            data-sel={selected}
            aria-selected={selected}
            tabIndex={0}
            onClick={onSelect}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect();
                }
            }}
            className="cursor-pointer outline-none hover:bg-muted/40 focus-visible:bg-muted/40"
        >
            <td className="text-sm text-muted-foreground tabular-nums" title={dateTime(row.created_at)}>
                {whenLabel(row.created_at)}
            </td>
            <td className="text-sm">
                <Actor row={row} />
            </td>
            <td>
                <span className="flex items-center gap-1.5">
                    {marked && isRemoval(row) && (
                        <Pill tone="red" square>
                            Removal
                        </Pill>
                    )}
                    <span className="truncate font-mono text-xs">{shownKey(row.key)}</span>
                </span>
            </td>
            <td className="text-sm">
                <Summary row={row} />
            </td>
            <td>
                <Note row={row} />
            </td>
        </tr>
    );
}

function countLabel(row: SettingsHistoryRow): string {
    const list = listChanges(row.before, row.after);
    if (!list) return "1 change";
    const parts: string[] = [];
    if (list.removed.length) parts.push(`${list.removed.length} ${list.removed.length === 1 ? "removal" : "removals"}`);
    if (list.added.length) parts.push(`${list.added.length} ${list.added.length === 1 ? "addition" : "additions"}`);
    return parts.join(", ") || "No change";
}

function duration(ms: number): string {
    const minutes = Math.max(1, Math.round(ms / 60_000));
    if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
    const hours = Math.round(minutes / 60);
    if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
    const days = Math.round(hours / 24);
    return `${days} days`;
}

function joinItems(items: string[]): string {
    if (items.length <= 1) return items[0] ?? "";
    return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function effectText(row: SettingsHistoryRow, rows: SettingsHistoryRow[]): string | null {
    const effect = listEffect(row.key);
    const list = listChanges(row.before, row.after);
    if (!effect || !list || list.removed.length === 0) return null;
    const removed = list.removed;
    const items = joinItems(removed);
    const start = new Date(row.created_at).getTime();
    const restore = rows
        .filter((other) => other.key === row.key && new Date(other.created_at).getTime() > start)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
        .find((other) => {
            const added = listChanges(other.before, other.after)?.added ?? [];
            return removed.every((item) => added.includes(item));
        });
    if (!restore) {
        const sentence = effect.text(items, false);
        return `Since ${whenLabel(row.created_at)}, ${sentence}.`;
    }
    const who = restore.actor_user_id === null ? "The system" : (restore.actor_name ?? "Someone");
    const what = removed.length === 1 ? `the ${effect.noun}` : "them";
    const span = duration(new Date(restore.created_at).getTime() - start);
    return `For ${span}, ${effect.text(items, true)}. ${who} put ${what} back at ${hhmm(restore.created_at)}.`;
}

function whenLong(iso: string): string {
    return isToday(iso) ? `Today, ${hhmm(iso)}` : `${shortDate(iso)}, ${hhmm(iso)}`;
}

function DiffLines({ lines }: { lines: ShownLine[] }) {
    return (
        <div className="max-h-[360px] overflow-auto">
            {lines.map((line, index) => (
                <div
                    key={index}
                    className={cn(
                        "flex pr-3 whitespace-pre",
                        line.kind === "add" && "bg-emerald-500/14",
                        line.kind === "del" && "bg-destructive/14",
                        line.kind === "gap" && "text-muted-foreground",
                    )}
                >
                    <b
                        aria-hidden
                        className={cn(
                            "w-7 shrink-0 text-center font-normal text-muted-foreground select-none",
                            line.kind === "add" && "text-emerald-600 dark:text-emerald-400",
                            line.kind === "del" && "text-destructive",
                        )}
                    >
                        {line.kind === "add" ? "+" : line.kind === "del" ? "-" : line.kind === "gap" ? "…" : " "}
                    </b>
                    <span className="sr-only">{line.kind === "add" ? "Added: " : line.kind === "del" ? "Removed: " : ""}</span>
                    <span>{line.text}</span>
                </div>
            ))}
        </div>
    );
}

export function ChangeCard({ row, rows }: { row: SettingsHistoryRow; rows: SettingsHistoryRow[] }) {
    const effect = effectText(row, rows);
    const by = row.actor_user_id === null ? "System" : (row.actor_name ?? `User ${row.actor_user_id}`);
    const lines = withContext(changeLines(row.before, row.after));
    return (
        <Card>
            <Head icon={<FileDiff />} title="Change" right={<span className="text-xs text-muted-foreground">{countLabel(row)}</span>} />
            <div className="mt-2.5 grid grid-cols-[92px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 text-[13px] leading-5">
                <span className="text-muted-foreground">Key</span>
                <span className="min-w-0 font-mono text-xs break-all">{shownKey(row.key)}</span>
                <span className="text-muted-foreground">By</span>
                <span className="flex min-w-0">
                    <Actor row={row} />
                </span>
                <span className="text-muted-foreground">When</span>
                <span title={dateTime(row.created_at)}>{whenLong(row.created_at)}</span>
                {noteParts(row).length > 0 && (
                    <>
                        <span className="text-muted-foreground">Note</span>
                        <span>
                            <Note row={row} />
                        </span>
                    </>
                )}
                {effect && (
                    <>
                        <span className="text-muted-foreground">Effect</span>
                        <span>{effect}</span>
                    </>
                )}
            </div>
            {lines.length > 0 && (
                <div className="mt-3 overflow-hidden rounded-lg border bg-card font-mono text-xs leading-5">
                    <div className="flex items-center gap-2 border-b bg-muted/50 px-3 py-1.5 font-sans text-xs text-muted-foreground">
                        <FileDiff className="size-3.5 shrink-0" />
                        <span className="min-w-0 truncate font-mono">{diffKey(row.key)}</span>
                        <span className="ml-auto shrink-0">
                            {by} · {whenLabel(row.created_at)}
                        </span>
                    </div>
                    <DiffLines lines={lines} />
                </div>
            )}
        </Card>
    );
}
