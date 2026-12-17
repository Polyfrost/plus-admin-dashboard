import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowUp, GitPullRequest } from "lucide-react";
import { cn } from "@/lib/utils";
import { age, ago } from "@/lib/support/format";
import type { IssueRow, PrState } from "@/lib/issues-api";
import { Tag, type TagTone } from "@/components/support/shared";
import { AiSummaryTag, BandChip, DATA_LOSS_LABELS, DataLossChip, GuessTag, KIND_LABELS, PR_LABELS, SEVERITY_LABELS, issueRef } from "@/components/issues/parts";
import { ScorePopover } from "@/components/issues/list/ScorePopover";

export interface RowContext {
    now: number;
    next: boolean;
    onOpen: (issue: IssueRow) => void;
}

interface Column {
    key: string;
    header: ReactNode;
    width?: number;
    min?: number;
    drop?: number;
    align?: "right";
    render: (issue: IssueRow, context: RowContext) => ReactNode;
}

function bandTitle(issue: IssueRow): string | undefined {
    const parts = [issue.pinned ? "Pinned" : null, issue.manual_band ? (issue.manual_by_name ? `Set by ${issue.manual_by_name}` : "Set by hand") : null];
    return parts.filter(Boolean).join(" · ") || undefined;
}

const FLEX_MIN = 192;
const FLEX_WANT = 260;

function fitColumns(columns: Column[], available: number | null): { columns: Column[]; minWidth: number } {
    const total = (list: Column[], floor: boolean, want = false) =>
        list.reduce(
            (sum, column) =>
                sum + (column.width === undefined ? (want ? FLEX_WANT : (column.min ?? FLEX_MIN)) : floor ? (column.min ?? column.width) : column.width),
            0,
        );
    if (available === null) return { columns, minWidth: total(columns, false) };
    let kept = columns;
    while (total(kept, true) > available) {
        const droppable = kept.filter((column) => column.drop !== undefined);
        if (droppable.length === 0) break;
        const next = droppable.reduce((first, column) => (column.drop! < first.drop! ? column : first));
        kept = kept.filter((column) => column !== next);
    }
    const over = total(kept, false, true) - available;
    const slack = kept.reduce((sum, column) => sum + (column.width !== undefined && column.min !== undefined ? column.width - column.min : 0), 0);
    if (over > 0 && slack > 0) {
        const ratio = Math.min(1, over / slack);
        kept = kept.map((column) =>
            column.width !== undefined && column.min !== undefined
                ? { ...column, width: Math.floor(column.width - (column.width - column.min) * ratio) }
                : column,
        );
    }
    return { columns: kept, minWidth: total(kept, false) };
}

function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number | null] {
    const ref = useRef<T>(null);
    const [width, setWidth] = useState<number | null>(null);
    useLayoutEffect(() => {
        const node = ref.current;
        if (!node) return;
        setWidth(node.clientWidth);
        const observer = new ResizeObserver(() => setWidth(node.clientWidth));
        observer.observe(node);
        return () => observer.disconnect();
    }, []);
    return [ref, width];
}

const PR_TONES: Record<PrState, TagTone> = { open: "green", draft: "gray", merged: "violet", closed: "outline" };

function stop(event: { stopPropagation: () => void }) {
    event.stopPropagation();
}

function isMarkedAssigned(issue: IssueRow, context: RowContext): boolean {
    return context.next && (issue.assigned ?? issue.assignees.length > 0);
}

function TitleCell({ issue, context }: { issue: IssueRow; context: RowContext }) {
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate">{issue.title}</span>
            <div className="flex h-5 min-w-0 items-center gap-1.5 overflow-hidden">
                {issue.state === "closed" && <Tag tone="outline">Closed</Tag>}
                {isMarkedAssigned(issue, context) && <Tag tone="blue">Assigned</Tag>}
                {issue.summary ? (
                    <>
                        <AiSummaryTag />
                        <span className="truncate text-xs text-muted-foreground">{issue.summary}</span>
                    </>
                ) : (
                    issue.state !== "closed" && <span className="truncate text-xs text-muted-foreground">No summary yet</span>
                )}
            </div>
        </div>
    );
}

function SeverityCell({ issue }: { issue: IssueRow }) {
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <span className={cn("truncate", issue.severity === "unknown" && "text-muted-foreground")}>{SEVERITY_LABELS[issue.severity]}</span>
            {(issue.severity_origin === "guess" || issue.data_loss_kinds.length > 0) && (
                <span
                    className="flex h-5 min-w-0 items-center gap-1.5 overflow-hidden"
                    title={issue.data_loss_kinds.length ? `Data loss: ${issue.data_loss_kinds.map((kind) => DATA_LOSS_LABELS[kind]).join(", ")}` : undefined}
                >
                    {issue.severity_origin === "guess" && <GuessTag reason={issue.guess_reason} />}
                    <DataLossChip kinds={issue.data_loss_kinds} />
                </span>
            )}
        </div>
    );
}

export function TicketsCount({ issue }: { issue: IssueRow }) {
    const up = issue.tickets_7d > issue.tickets_prev_7d;
    const down = issue.tickets_7d < issue.tickets_prev_7d;
    const before = `${issue.tickets_prev_7d} in the 7 days before`;
    return (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap tabular-nums" title={before}>
            <span className={cn(issue.tickets_7d === 0 && "text-muted-foreground")}>{issue.tickets_7d}</span>
            {up && <ArrowUp className="size-3.5 text-destructive" aria-label={`Up, ${before}`} />}
            {down && <ArrowDown className="size-3.5 text-muted-foreground" aria-label={`Down, ${before}`} />}
        </span>
    );
}

function AssigneesCell({ issue }: { issue: IssueRow }) {
    if (issue.assignees.length === 0) return <span className="text-muted-foreground">Nobody</span>;
    const [first, ...rest] = issue.assignees;
    return (
        <span className="flex min-w-0 items-center gap-1.5" title={issue.assignees.join(", ")}>
            <span className="truncate">{first}</span>
            {rest.length > 0 && <span className="shrink-0 text-xs text-muted-foreground">+{rest.length}</span>}
        </span>
    );
}

function PrCell({ issue }: { issue: IssueRow }) {
    if (!issue.pr) return <span className="text-muted-foreground">None</span>;
    return (
        <a href={issue.pr.url} target="_blank" rel="noopener noreferrer" onClick={stop} className="inline-flex max-w-full hover:opacity-80" title={`#${issue.pr.number}`}>
            <Tag tone={PR_TONES[issue.pr.state]} icon={<GitPullRequest />} className="max-w-full truncate">
                {PR_LABELS[issue.pr.state]}
            </Tag>
        </a>
    );
}

const COLUMNS: Column[] = [
    {
        key: "band",
        header: "Band",
        width: 56,
        render: (issue) => (
            <BandChip
                band={issue.band}
                pinned={issue.pinned}
                manual={!!issue.manual_band}
                title={bandTitle(issue)}
                muted={issue.state === "closed"}
            />
        ),
    },
    { key: "score", header: "Score", width: 52, render: (issue) => <ScorePopover issue={issue} className="-ml-1" /> },
    {
        key: "ref",
        header: "Issue",
        width: 140,
        min: 112,
        render: (issue) => (
            <span className="block truncate font-medium tabular-nums" title={`${issue.repo}#${issue.number}`}>
                {issueRef(issue)}
            </span>
        ),
    },
    { key: "title", header: "Title and summary", render: (issue, context) => <TitleCell issue={issue} context={context} /> },
    {
        key: "project",
        header: "Project",
        width: 120,
        min: 84,
        drop: 4,
        render: (issue) =>
            issue.project ? <span className="block truncate">{issue.project.name}</span> : <span className="text-muted-foreground">No project</span>,
    },
    { key: "severity", header: "Severity", width: 208, min: 184, render: (issue) => <SeverityCell issue={issue} /> },
    { key: "type", header: "Type", width: 56, drop: 1, render: (issue) => <span className="text-muted-foreground">{KIND_LABELS[issue.kind]}</span> },
    {
        key: "players",
        header: "Players",
        width: 66,
        drop: 3,
        render: (issue) => (
            <span className={cn("tabular-nums", issue.players_affected === 0 && "text-muted-foreground")}>{issue.players_affected}</span>
        ),
    },
    { key: "tickets", header: <span title="Tickets in the last 7 days">Tickets 7 d</span>, width: 90, render: (issue) => <TicketsCount issue={issue} /> },
    { key: "assignees", header: "Assignees", width: 120, min: 96, drop: 5, render: (issue) => <AssigneesCell issue={issue} /> },
    { key: "pr", header: "PR", width: 100, drop: 6, render: (issue) => <PrCell issue={issue} /> },
    { key: "age", header: "Age", width: 48, drop: 0, render: (issue, context) => <span className="whitespace-nowrap text-muted-foreground">{age(issue.created_at, context.now)}</span> },
    {
        key: "activity",
        header: "Last activity",
        width: 104,
        drop: 2,
        render: (issue, context) => <span className="whitespace-nowrap text-muted-foreground">{ago(issue.last_activity_at, context.now)}</span>,
    },
];

export function IssueTable({
    rows,
    context,
    selectedId,
    openId,
}: {
    rows: IssueRow[];
    context: RowContext;
    selectedId: string | null;
    openId: string | null;
}) {
    const [box, available] = useWidth<HTMLDivElement>();
    const { columns, minWidth } = fitColumns(COLUMNS, available);
    return (
        <div className="hidden min-h-0 overflow-hidden rounded-xl border bg-card md:block">
            <div ref={box} className="relative overflow-x-auto">
                <table className="w-full table-fixed border-collapse text-sm" style={{ minWidth }}>
                    <colgroup>
                        {columns.map((column) => (
                            <col key={column.key} style={column.width ? { width: column.width } : undefined} />
                        ))}
                    </colgroup>
                    <thead>
                        <tr className="border-b text-left">
                            {columns.map((column) => (
                                <th
                                    key={column.key}
                                    scope="col"
                                    className={cn(
                                        "h-10 overflow-hidden px-2 text-[13px] font-medium text-ellipsis whitespace-nowrap text-foreground first:pl-4 last:pr-4",
                                        column.align === "right" && "text-right",
                                    )}
                                >
                                    {column.header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((issue) => {
                            const selected = issue.id === selectedId;
                            const closed = issue.state === "closed";
                            return (
                                <tr
                                    key={issue.id}
                                    data-issue={issue.id}
                                    aria-selected={selected}
                                    onClick={() => context.onOpen(issue)}
                                    className={cn(
                                        "cursor-pointer border-b last:border-b-0 hover:bg-muted/50",
                                        openId === issue.id && "bg-muted/50",
                                        selected && "bg-muted hover:bg-muted",
                                        closed && "text-muted-foreground",
                                    )}
                                >
                                    {columns.map((column) => (
                                        <td
                                            key={column.key}
                                            className={cn(
                                                "overflow-hidden px-2 py-1.5 align-middle whitespace-nowrap first:pl-4 last:pr-4",
                                                column.align === "right" && "text-right",
                                                closed && column.key !== "score" && "opacity-70",
                                            )}
                                        >
                                            {column.render(issue, context)}
                                        </td>
                                    ))}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

export function IssueCards({ rows, context, selectedId }: { rows: IssueRow[]; context: RowContext; selectedId: string | null }) {
    return (
        <ul className="md:hidden">
            {rows.map((issue) => {
                const selected = issue.id === selectedId;
                const closed = issue.state === "closed";
                return (
                    <li
                        key={issue.id}
                        data-issue={issue.id}
                        aria-selected={selected}
                        onClick={() => context.onOpen(issue)}
                        className={cn(
                            "flex cursor-pointer items-start gap-2.5 border-b px-3 py-2.5 hover:bg-muted/50",
                            selected && "bg-muted hover:bg-muted",
                            closed && "text-muted-foreground",
                        )}
                    >
                        <BandChip
                            band={issue.band}
                            pinned={issue.pinned}
                            manual={!!issue.manual_band}
                            title={bandTitle(issue)}
                            muted={closed}
                            className="mt-px"
                        />
                        <div className={cn("flex min-w-0 flex-1 flex-col gap-0.5", closed && "opacity-70")}>
                            <div className="flex h-5 min-w-0 items-center gap-1.5">
                                <span className="truncate text-sm font-medium tabular-nums">{issueRef(issue)}</span>
                                {issue.project && <span className="min-w-0 truncate text-xs text-muted-foreground">{issue.project.name}</span>}
                                <span className="ml-auto flex shrink-0 items-center gap-1 text-sm">
                                    <TicketsCount issue={issue} />
                                    <span className="text-xs text-muted-foreground">{issue.tickets_7d === 1 ? "ticket" : "tickets"}</span>
                                </span>
                            </div>
                            <span className="truncate text-sm">{issue.title}</span>
                            {issue.summary && (
                                <span className="line-clamp-2 text-xs text-muted-foreground">
                                    <AiSummaryTag className="mr-1.5 align-text-bottom" />
                                    {issue.summary}
                                </span>
                            )}
                            <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
                                {closed && <Tag tone="outline">Closed</Tag>}
                                {isMarkedAssigned(issue, context) && <Tag tone="blue">Assigned</Tag>}
                                <span className={cn("shrink-0 text-xs", issue.severity === "unknown" && "text-muted-foreground")}>
                                    {SEVERITY_LABELS[issue.severity]}
                                </span>
                                {issue.severity_origin === "guess" && <GuessTag reason={issue.guess_reason} />}
                                <DataLossChip kinds={issue.data_loss_kinds} className="min-w-0 truncate" />
                            </div>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
