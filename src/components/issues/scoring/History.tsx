import { useMemo, useState } from "react";
import { ArrowRight, History as HistoryIcon, ListFilter } from "lucide-react";
import { useIssueSettingsHistory } from "@/lib/issues-api";
import { dateTime } from "@/lib/support/format";
import type { SettingsHistoryRow } from "@/lib/support/types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, QueryState, Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { StaffAvatar } from "@/components/support/ticket/ui";
import { Alert, MTable, whenLabel } from "@/components/support/settings/agent/ui";
import { ChangeCard } from "@/components/support/settings/history/HistoryRow";
import { listChanges, short } from "@/components/support/settings/history/diff";

const ALL = "__all";

const KEYS = [
    { value: "issue_tracker.weights", label: "Weights" },
    { value: "issue_tracker.bands", label: "Bands" },
    { value: "issue_tracker.labels", label: "Label map" },
    { value: "issue_tracker.regression_window_days", label: "Regression window" },
    { value: "issue_tracker.reach", label: "Reach by project" },
    { value: "issue_tracker.ai", label: "Guesses" },
];

interface Leaf {
    path: string;
    before: unknown;
    after: unknown;
}

function leaves(value: unknown, prefix = ""): Map<string, unknown> {
    const out = new Map<string, unknown>();
    if (value && typeof value === "object" && !Array.isArray(value)) {
        for (const [key, child] of Object.entries(value)) {
            for (const [path, leaf] of leaves(child, prefix ? `${prefix}.${key}` : key)) out.set(path, leaf);
        }
    } else if (prefix) {
        out.set(prefix, value);
    }
    return out;
}

function leafChanges(before: unknown, after: unknown): Leaf[] {
    const a = leaves(before);
    const b = leaves(after);
    const paths = [...new Set([...a.keys(), ...b.keys()])];
    return paths
        .filter((path) => JSON.stringify(a.get(path)) !== JSON.stringify(b.get(path)))
        .map((path) => ({ path, before: a.get(path), after: b.get(path) }));
}

function Value({ value }: { value: unknown }) {
    if (value === undefined || value === null) return <span className="text-muted-foreground">not set</span>;
    return <span>{short(value)}</span>;
}

function Change({ row }: { row: SettingsHistoryRow }) {
    const found = leafChanges(row.before, row.after);
    if (found.length === 0) {
        const list = listChanges(row.before, row.after);
        if (list && (list.added.length || list.removed.length)) {
            return (
                <span className="flex items-center gap-2">
                    {[...list.added.map((item) => `+ ${item}`), ...list.removed.map((item) => `− ${item}`)].slice(0, 2).map((text) => (
                        <span key={text}>{text}</span>
                    ))}
                </span>
            );
        }
        return (
            <span className="flex items-center gap-1 tabular-nums">
                <Value value={row.before} />
                <ArrowRight aria-label="to" className="size-3.5 shrink-0" />
                <Value value={row.after} />
            </span>
        );
    }
    const first = found[0];
    const listed = Array.isArray(first.before) || Array.isArray(first.after) ? listChanges(first.before, first.after) : null;
    return (
        <span className="flex items-center gap-1.5 tabular-nums">
            <span className="font-mono text-xs text-muted-foreground">{first.path}</span>
            {listed ? (
                <span>{[...listed.added.map((item) => `+ ${item}`), ...listed.removed.map((item) => `− ${item}`)].slice(0, 2).join(", ")}</span>
            ) : (
                <>
                    <Value value={first.before} />
                    <ArrowRight aria-label="to" className="size-3.5 shrink-0" />
                    <Value value={first.after} />
                </>
            )}
            {found.length > 1 && <span className="text-muted-foreground">+{found.length - 1}</span>}
        </span>
    );
}

function Actor({ row }: { row: SettingsHistoryRow }) {
    const name = row.actor_user_id === null ? "System" : (row.actor_name ?? `User ${row.actor_user_id}`);
    return (
        <span className="inline-flex min-w-0 items-center gap-1.5">
            <StaffAvatar name={name} size={20} />
            <span className="truncate">{name}</span>
        </span>
    );
}

function noteOf(row: SettingsHistoryRow): string {
    const data = (row.data ?? {}) as { reason?: string; via?: string; client?: string };
    const parts: string[] = [];
    if (data.reason) parts.push(data.reason);
    if (data.via === "mcp") parts.push(data.client ? `via MCP · ${data.client}` : "via MCP");
    if (data.via === "api") parts.push("via the API");
    return parts.join(" · ");
}

export function ScoringHistory() {
    const [key, setKey] = useState<string | null>(null);
    const [picked, setPicked] = useState<number | null>(null);
    const { pages: history, items } = useIssueSettingsHistory(key ?? undefined);
    const rows = useMemo(() => items.filter((row) => row.key !== "issue_tracker.version"), [items]);
    const selected = rows.find((row) => row.id === picked) ?? rows[0] ?? null;

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
                <Select value={key ?? ALL} onValueChange={(value) => setKey(value === ALL ? null : value)}>
                    <SelectTrigger size="sm" className="h-8 w-[260px] max-w-full" aria-label="Filter by setting">
                        <ListFilter />
                        <span className="min-w-0 flex-1 truncate text-left">
                            <SelectValue />
                        </span>
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>All settings</SelectItem>
                        {KEYS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                                {option.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_460px]">
                <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
                    {history.isPending || (history.error && !history.data) ? (
                        <div className="p-3">
                            <QueryState query={history} what="Scoring history" rows={6}>
                                {null}
                            </QueryState>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <MTable
                                heads={[
                                    { label: "When", width: 110 },
                                    { label: "Who", width: 120 },
                                    { label: "Setting" },
                                    { label: "Change", width: 260 },
                                    { label: "Note", width: 170 },
                                ]}
                            >
                                {rows.map((row) => (
                                    <tr
                                        key={row.id}
                                        data-row={row.id}
                                        data-sel={selected?.id === row.id}
                                        aria-selected={selected?.id === row.id}
                                        tabIndex={0}
                                        onClick={() => setPicked(row.id)}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter" || event.key === " ") {
                                                event.preventDefault();
                                                setPicked(row.id);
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
                                            <span className="truncate font-mono text-xs">{row.key.replace("issue_tracker.", "")}</span>
                                        </td>
                                        <td className="text-sm">
                                            <Change row={row} />
                                        </td>
                                        <td>
                                            <span className="block max-w-[170px] truncate text-xs text-muted-foreground" title={noteOf(row)}>
                                                {noteOf(row)}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                                {rows.length === 0 && (
                                    <tr>
                                        <td colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                                            {key ? "No changes to this setting." : "The scoring hasn't changed yet."}
                                        </td>
                                    </tr>
                                )}
                            </MTable>
                            {(history.hasNextPage || history.isFetchNextPageError) && (
                                <div className="flex flex-col items-center gap-2 border-t p-3">
                                    {history.isFetchNextPageError && <ErrorNote error={history.error} />}
                                    {history.hasNextPage && (
                                        <Button variant="outline" size="sm" disabled={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
                                            {history.isFetchingNextPage && <Spinner />}
                                            Load older changes
                                        </Button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
                <div className="flex min-w-0 flex-col gap-3">
                    {selected && <ChangeCard row={selected} rows={rows} />}
                    <Alert tone="info" icon={<HistoryIcon />} title="Undo isn't automatic">
                        Change the setting again to revert it. That writes a new history row.
                    </Alert>
                </div>
            </div>
        </div>
    );
}
