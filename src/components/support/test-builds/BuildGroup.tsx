import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Ban, CircleCheck, CircleDot, Clock, Download, Ellipsis, ExternalLink, FlaskConical, Package, Rocket, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { ago, bytes } from "@/lib/support/format";
import type { TestBuild, TestBuildAnswer, TestBuildOutcome } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PlayerAvatar, Tag } from "@/components/support/shared";
import { PhoneRow, PhoneSheet } from "@/components/support/tools/mobile";
import {
    OUTCOME_LABELS,
    answerWhen,
    answersOf,
    askLine,
    batchHasIt,
    batchIssueLabel,
    batchLead,
    batchTarget,
    buildRows,
    buildState,
    hasIt,
    isBatch,
    lastWord,
    latestInstalls,
    latestOutcome,
    mergedBuild,
    mixedStates,
    partialBatch,
    playerName,
    resultCounts,
    resultsLine,
    shortDay,
    ticketLabel,
    type BuildRow,
} from "@/components/support/test-builds/model";

export interface BuildActions {
    canSetVersion: (build: TestBuild) => boolean;
    canMarkBad: (build: TestBuild) => boolean;
    canUpload: (build: TestBuild) => boolean;
    onSetVersion: (build: TestBuild) => void;
    onMarkBad: (build: TestBuild) => void;
    onUpload: (build: TestBuild) => void;
}

function StateTag({ build }: { build: TestBuild }) {
    const state = buildState(build);
    if (state === "bad") return <Tag tone="red" square icon={<Ban />}>Bad</Tag>;
    if (state === "released" || state === "expired") return <Tag tone="outline" square>Expired</Tag>;
    if (state === "soon") return <Tag tone="amber" square icon={<Clock />}>Expires soon</Tag>;
    if (state === "pending") return <Tag tone="gray" square icon={<Clock />}>Uploading</Tag>;
    if (state === "failed") return <Tag tone="red" square>Not sent</Tag>;
    return <Tag tone="blue" square>Sent</Tag>;
}

function HasItText({ build }: { build: TestBuild }) {
    if (!build.sent_at) return <span className="text-muted-foreground">Not sent yet</span>;
    const summary = hasIt(build);
    if (summary.kind === "installed") {
        return (
            <span className="inline-flex items-center gap-1">
                <CircleCheck className="size-3 text-emerald-600 dark:text-emerald-400" />
                Installed{summary.installed > 1 ? ` by ${summary.installed}` : ""}
            </span>
        );
    }
    if (summary.kind === "downloaded") {
        return (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Download className="size-3" />
                Downloaded only
            </span>
        );
    }
    if (summary.kind === "removed") return <span className="text-muted-foreground">Removed</span>;
    return <span className="text-muted-foreground">Not downloaded yet</span>;
}

const OUTCOME_TONES: Record<TestBuildOutcome, "green" | "red" | "amber"> = {
    fixed: "green",
    still_broken: "red",
    new_problem: "amber",
};

const COUNT_TONES: Record<TestBuildOutcome | "no_answer", string> = {
    fixed: "text-emerald-600 dark:text-emerald-400",
    still_broken: "text-destructive",
    new_problem: "text-amber-700 dark:text-amber-400",
    no_answer: "text-muted-foreground",
};

function OutcomeTag({ outcome }: { outcome: TestBuildOutcome }) {
    return (
        <Tag tone={OUTCOME_TONES[outcome]} square>
            {OUTCOME_LABELS[outcome]}
        </Tag>
    );
}

function AnswersCell({ build }: { build: TestBuild }) {
    const counts = resultCounts(build);
    const answered = answersOf(build).length > 0 || counts.some((row) => row.outcome !== "no_answer");
    if (build.bad && !answered) return <span className="text-xs text-muted-foreground">Not asked: marked bad</span>;
    const total = counts.reduce((sum, row) => sum + row.count, 0);
    if (total > 1) {
        return (
            <span className="truncate text-sm">
                {counts.map((row, index) => (
                    <span key={row.outcome}>
                        {index > 0 && <span className="text-muted-foreground"> · </span>}
                        <span className={COUNT_TONES[row.outcome]}>
                            {row.label} {row.count}
                        </span>
                    </span>
                ))}
            </span>
        );
    }
    const answer = answersOf(build)[0];
    if (answer) {
        return (
            <span className="flex items-center gap-1.5">
                <OutcomeTag outcome={answer.outcome} />
                <span className="text-xs text-muted-foreground">{shortDay(answer.updated_at)}</span>
            </span>
        );
    }
    return <span className="text-xs text-muted-foreground">No answer yet</span>;
}

function FixVersion({ build }: { build: TestBuild }) {
    if (!build.target_version) return <span className="text-xs text-amber-700 dark:text-amber-400">Not set</span>;
    return (
        <span className="tabular-nums">
            {build.mod_id ? `${build.mod_id} ` : ""}
            {build.target_version}
        </span>
    );
}

function expiryText(build: TestBuild): string {
    const state = buildState(build);
    if (state === "released") return `Expired ${shortDay(build.released_at)}`;
    if (state === "expired") return `Expired ${shortDay(build.expires_at)}`;
    if (state === "pending" || state === "failed") return "";
    return shortDay(build.expires_at);
}

function BatchMenu({ row, actions }: { row: BuildRow; actions: BuildActions }) {
    const setVersion = batchTarget(row, actions.canSetVersion);
    const markBad = batchTarget(row, actions.canMarkBad);
    const lead = batchLead(row);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon-xs"
                    className="[&_svg:not([class*='size-'])]:size-4"
                    aria-label={`Actions for ${row.build.label}`}
                    onClick={(event) => event.stopPropagation()}
                >
                    <Ellipsis />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
                {row.build.batch_issue && (
                    <DropdownMenuItem asChild>
                        <Link to="/issues" search={{ issue: row.build.batch_issue.id }}>
                            <CircleDot />
                            Open {batchIssueLabel(row.build.batch_issue)}
                        </Link>
                    </DropdownMenuItem>
                )}
                {row.build.batch_issue && <DropdownMenuSeparator />}
                {row.members.map((member) => (
                    <DropdownMenuItem key={member.id} asChild>
                        <Link to="/support/tickets/$ticketId" params={{ ticketId: member.ticket_id }}>
                            <ExternalLink />
                            Open {ticketLabel(member)}
                        </Link>
                    </DropdownMenuItem>
                ))}
                {(setVersion || markBad) && <DropdownMenuSeparator />}
                {setVersion && (
                    <DropdownMenuItem onSelect={() => actions.onSetVersion(setVersion)}>
                        <Rocket />
                        {lead.target_version ? "Change fix version" : "Set fix version"}
                    </DropdownMenuItem>
                )}
                {markBad && (
                    <DropdownMenuItem variant="destructive" onSelect={() => actions.onMarkBad(markBad)}>
                        <Ban />
                        Mark bad
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function BatchHasIt({ members }: { members: TestBuild[] }) {
    const { installed, downloaded } = batchHasIt(members);
    if (installed === 0 && downloaded === 0) return <span className="text-muted-foreground">Not downloaded yet</span>;
    return (
        <span className="flex flex-col leading-4">
            {installed > 0 && <span>{installed} installed</span>}
            {downloaded > 0 && <span className="text-muted-foreground">{downloaded} downloaded only</span>}
        </span>
    );
}

export function RowMenu({ build, actions }: { build: TestBuild; actions: BuildActions }) {
    const setVersion = actions.canSetVersion(build);
    const markBad = actions.canMarkBad(build);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon-xs"
                    className="[&_svg:not([class*='size-'])]:size-4"
                    aria-label={`Actions for ${build.label}`}
                    onClick={(event) => event.stopPropagation()}
                >
                    <Ellipsis />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
                <DropdownMenuItem asChild>
                    <Link to="/support/tickets/$ticketId" params={{ ticketId: build.ticket_id }}>
                        <ExternalLink />
                        Open {ticketLabel(build)}
                    </Link>
                </DropdownMenuItem>
                {(setVersion || markBad) && <DropdownMenuSeparator />}
                {setVersion && (
                    <DropdownMenuItem onSelect={() => actions.onSetVersion(build)}>
                        <Rocket />
                        {build.target_version ? "Change fix version" : "Set fix version"}
                    </DropdownMenuItem>
                )}
                {markBad && (
                    <DropdownMenuItem variant="destructive" onSelect={() => actions.onMarkBad(build)}>
                        <Ban />
                        Mark bad
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function dim(build: TestBuild): boolean {
    const state = buildState(build);
    return state === "bad" || state === "expired" || state === "released" || state === "failed";
}

const HEAD = "h-10 px-2 text-left text-[13px] font-medium whitespace-nowrap first:pl-4 last:pr-4";
const CELL = "overflow-hidden px-2 py-1.5 text-ellipsis whitespace-nowrap first:pl-4 last:pr-4";

export function BuildGroup({
    name,
    builds,
    selected,
    onSelect,
    actions,
}: {
    name: string;
    builds: TestBuild[];
    selected: string | null;
    onSelect: (id: string | null) => void;
    actions: BuildActions;
}) {
    const toggle = (id: string) => onSelect(selected === id ? null : id);
    const rows = buildRows(builds);
    const open = rows.find((row) => row.id === selected) ?? null;
    return (
        <section className="hidden flex-col gap-4 md:flex">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="flex items-center gap-2 text-[15px] leading-[22px] font-semibold">
                    <Package className="size-4" />
                    {name}
                </h2>
                <span className="ml-auto text-xs text-muted-foreground">
                    A build's fix version adds a release watch to its ticket. Nothing reverts until it's set.
                </span>
            </div>
            <div className="overflow-hidden rounded-xl border bg-card">
                <table className="w-full table-fixed border-collapse text-sm">
                    <colgroup>
                        <col className="w-[220px]" />
                        <col className="w-[160px]" />
                        <col className="w-[80px]" />
                        <col className="w-[100px]" />
                        <col className="w-[110px]" />
                        <col className="w-[124px]" />
                        <col className="w-[140px]" />
                        <col />
                        <col className="w-[56px]" />
                    </colgroup>
                    <thead>
                        <tr className="border-b">
                            <th className={HEAD}>Build</th>
                            <th className={HEAD}>Ticket and player</th>
                            <th className={HEAD}>Sent</th>
                            <th className={HEAD}>Link expires</th>
                            <th className={HEAD}>Fix version</th>
                            <th className={HEAD}>Status</th>
                            <th className={HEAD}>Has it</th>
                            <th className={HEAD}>Answers</th>
                            <th className={HEAD}>
                                <span className="sr-only">Actions</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => {
                            const build = row.build;
                            const batch = isBatch(row);
                            const shown = mergedBuild(row);
                            const player = playerName(build);
                            const lead = batch ? batchLead(row) : build;
                            const leadState = buildState(lead);
                            const mixed = batch ? mixedStates(row) : [];
                            const faded = batch ? row.members.every(dim) : dim(build);
                            return (
                                <tr
                                    key={row.id}
                                    aria-selected={row.id === selected}
                                    className={cn(
                                        "cursor-pointer border-b last:border-b-0 hover:bg-muted/50",
                                        row.id === selected && "bg-muted hover:bg-muted",
                                        faded && "[&>td]:opacity-55",
                                    )}
                                    onClick={() => toggle(row.id)}
                                >
                                    <td className={CELL}>
                                        <span className="flex min-w-0 items-center gap-1.5">
                                            <button
                                                type="button"
                                                className="min-w-0 truncate font-mono text-[13px] leading-[18px]"
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    toggle(row.id);
                                                }}
                                            >
                                                {build.label}
                                            </button>
                                            {batch && (
                                                <Tag tone="violet" square className="shrink-0">
                                                    {build.batch_tickets ?? row.members.length} tickets
                                                </Tag>
                                            )}
                                        </span>
                                    </td>
                                    <td className={CELL}>
                                        {batch ? (
                                            build.batch_issue ? (
                                                <Link
                                                    to="/issues"
                                                    search={{ issue: build.batch_issue.id }}
                                                    className="inline-flex min-w-0 items-center gap-1.5 font-mono text-xs hover:underline"
                                                    onClick={(event) => event.stopPropagation()}
                                                >
                                                    <CircleDot className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                                    <span className="truncate">{batchIssueLabel(build.batch_issue)}</span>
                                                </Link>
                                            ) : (
                                                <span className="text-muted-foreground">{row.members.map(ticketLabel).join(", ")}</span>
                                            )
                                        ) : (
                                            <span className="flex min-w-0 items-center gap-2">
                                                <span className="font-medium tabular-nums">{ticketLabel(build)}</span>
                                                {player && (
                                                    <>
                                                        <PlayerAvatar name={player} uuid={player === build.contact_name ? build.contact_uuid : null} size="sm" />
                                                        <span className="truncate">{player}</span>
                                                    </>
                                                )}
                                            </span>
                                        )}
                                    </td>
                                    <td className={cn(CELL, "text-muted-foreground")}>{lead.sent_at ? ago(lead.sent_at) : "Not yet"}</td>
                                    <td className={cn(CELL, "text-muted-foreground")}>{expiryText(lead)}</td>
                                    <td className={CELL}>
                                        <FixVersion build={lead} />
                                    </td>
                                    <td className={CELL}>
                                        {mixed.length > 0 ? (
                                            <span className="flex min-w-0 items-center gap-1.5" title={mixed.map((item) => item.label).join(", ")}>
                                                <StateTag build={lead} />
                                                <span className="truncate text-xs text-muted-foreground">
                                                    {mixed
                                                        .filter((item) => item.state !== leadState)
                                                        .map((item) => item.label)
                                                        .join(", ")}
                                                </span>
                                            </span>
                                        ) : (
                                            <StateTag build={lead} />
                                        )}
                                    </td>
                                    <td className={cn(CELL, "text-xs")}>
                                        {batch && lead.sent_at ? <BatchHasIt members={row.members} /> : <HasItText build={build} />}
                                    </td>
                                    <td className={CELL}>
                                        {batch && partialBatch(row) ? (
                                            <span className="flex min-w-0 flex-col">
                                                <AnswersCell build={shown} />
                                                <span className="text-xs text-muted-foreground">{partialBatch(row)}</span>
                                            </span>
                                        ) : (
                                            <AnswersCell build={shown} />
                                        )}
                                    </td>
                                    <td className={cn(CELL, "text-right")}>
                                        {batch ? <BatchMenu row={row} actions={actions} /> : <RowMenu build={build} actions={actions} />}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {open && <BuildDetail build={isBatch(open) ? batchLead(open) : open.build} members={isBatch(open) ? open.members : undefined} actions={actions} projectName={name} />}
        </section>
    );
}

function phoneLine(build: TestBuild): string {
    const state = buildState(build);
    if (state === "expired") return `Link expired ${shortDay(build.expires_at)}`;
    if (state === "soon" && !latestOutcome(build)) return `Link expires ${shortDay(build.expires_at)}`;
    return lastWord(build);
}

export function PhoneBuildList({
    builds,
    actions,
    projectName,
}: {
    builds: TestBuild[];
    actions: BuildActions;
    projectName: (build: TestBuild) => string;
}) {
    const [openId, setOpenId] = useState<string | null>(null);
    const [shownId, setShownId] = useState<string | null>(null);
    const rows = buildRows(builds);
    const shown = rows.find((row) => row.id === shownId) ?? null;
    const isOpen = openId !== null && openId === shown?.id;
    const shownBatch = shown !== null && isBatch(shown);
    const shownLead = shown ? (shownBatch ? batchLead(shown) : shown.build) : null;
    const setVersion = shown ? batchTarget(shown, actions.canSetVersion) : null;
    const markBad = shown ? batchTarget(shown, actions.canMarkBad) : null;
    const close = () => setOpenId(null);
    const then = (run: (build: TestBuild) => void, build: TestBuild) => () => {
        close();
        run(build);
    };
    const show = (id: string) => {
        setShownId(id);
        setOpenId(id);
    };
    const who = (row: BuildRow) => {
        if (!isBatch(row)) return [ticketLabel(row.build), playerName(row.build)].filter(Boolean).join(" ");
        return row.build.batch_issue ? batchIssueLabel(row.build.batch_issue) : row.members.map(ticketLabel).join(", ");
    };
    return (
        <>
            <ul className="flex flex-col md:hidden">
                {rows.map((row) => {
                    const batch = isBatch(row);
                    const lead = batch ? batchLead(row) : row.build;
                    const results = batch ? [partialBatch(row), resultsLine(mergedBuild(row))].filter(Boolean).join(" · ") : "";
                    return (
                        <PhoneRow key={row.id} lead={<FlaskConical className="mt-px size-4 shrink-0" />} onClick={() => show(row.id)}>
                            <span className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-mono text-xs font-medium">{row.build.label}</span>
                                {batch && (
                                    <Tag tone="violet" square className="shrink-0">
                                        {row.build.batch_tickets ?? row.members.length} tickets
                                    </Tag>
                                )}
                            </span>
                            <span className="flex min-w-0 items-center gap-1.5 text-xs">
                                <span className="truncate">{who(row)}</span>
                                <StateTag build={lead} />
                            </span>
                            <span className="truncate text-xs text-muted-foreground">{results || phoneLine(lead)}</span>
                        </PhoneRow>
                    );
                })}
            </ul>
            <PhoneSheet
                open={isOpen}
                onOpenChange={(next) => !next && close()}
                title={<span className="font-mono text-[15px]">{shown?.build.label}</span>}
                description={shown ? who(shown) : undefined}
                autoFocus={false}
                footer={
                    shown &&
                    shownLead && (
                        <>
                            {!shownBatch ? (
                                <Button variant="outline" asChild>
                                    <Link to="/support/tickets/$ticketId" params={{ ticketId: shownLead.ticket_id }}>
                                        <ExternalLink />
                                        Open {ticketLabel(shownLead)}
                                    </Link>
                                </Button>
                            ) : (
                                shown.build.batch_issue && (
                                    <Button variant="outline" asChild>
                                        <Link to="/issues" search={{ issue: shown.build.batch_issue.id }}>
                                            <CircleDot />
                                            Open issue
                                        </Link>
                                    </Button>
                                )
                            )}
                            {setVersion && (
                                <Button variant="outline" onClick={then(actions.onSetVersion, setVersion)}>
                                    <Rocket />
                                    Fix version
                                </Button>
                            )}
                            {markBad && (
                                <Button variant="ghost" className="text-destructive" onClick={then(actions.onMarkBad, markBad)}>
                                    <Ban />
                                    Mark bad
                                </Button>
                            )}
                        </>
                    )
                }
            >
                {shown && shownLead && (
                    <BuildDetail
                        build={shownLead}
                        members={shownBatch ? shown.members : undefined}
                        actions={{
                            ...actions,
                            onUpload: (build) => {
                                close();
                                actions.onUpload(build);
                            },
                        }}
                        projectName={projectName(shownLead)}
                        bare
                    />
                )}
            </PhoneSheet>
        </>
    );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</dd>
        </>
    );
}

function contactHasIt(build: TestBuild, contactId: string | null): ReactNode {
    const rows = latestInstalls(build).filter((row) => contactId === null || row.contact_id === contactId);
    if (rows.some((row) => row.action === "installed")) {
        return (
            <span className="inline-flex items-center gap-1">
                <CircleCheck className="size-3 text-emerald-600 dark:text-emerald-400" />
                Installed
            </span>
        );
    }
    if (rows.some((row) => row.action === "downloaded")) {
        return (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Download className="size-3" />
                Downloaded only
            </span>
        );
    }
    if (rows.length > 0) return <span className="text-muted-foreground">Removed</span>;
    return <span className="text-muted-foreground">Not downloaded</span>;
}

interface AnswerRow {
    key: string;
    build: TestBuild;
    contactId: string | null;
    name: string | null;
    answer: TestBuildAnswer | null;
}

function answerRows(build: TestBuild): AnswerRow[] {
    const answers = answersOf(build);
    if (answers.length === 0) return [{ key: build.id, build, contactId: null, name: playerName(build), answer: null }];
    return answers.map((answer) => ({ key: `${build.id}:${answer.contact_id}`, build, contactId: answer.contact_id, name: answer.contact_name ?? playerName(build), answer }));
}

function notSent(build: TestBuild): boolean {
    const state = buildState(build);
    return state === "pending" || state === "failed";
}

function AnswersTable({ builds }: { builds: TestBuild[] }) {
    const rows = builds.flatMap(answerRows);
    const head = "h-9 px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground first:pl-3 last:pr-3";
    const cell = "overflow-hidden px-2 py-2 text-ellipsis whitespace-nowrap first:pl-3 last:pr-3";
    return (
        <div className="overflow-x-auto rounded-lg border md:overflow-hidden">
            <table className="w-full min-w-[600px] table-fixed border-collapse text-[13px] md:min-w-0">
                <colgroup>
                    <col className="w-[180px]" />
                    <col className="w-[150px]" />
                    <col />
                    <col className="w-[200px]" />
                </colgroup>
                <thead>
                    <tr className="border-b">
                        <th className={head}>Ticket and player</th>
                        <th className={head}>Has it</th>
                        <th className={head}>Answer</th>
                        <th className={head}>When</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.key} className="border-b last:border-b-0">
                            <td className={cell}>
                                <span className="flex min-w-0 items-center gap-2">
                                    <Link
                                        to="/support/tickets/$ticketId"
                                        params={{ ticketId: row.build.ticket_id }}
                                        className="font-medium tabular-nums hover:underline"
                                    >
                                        {ticketLabel(row.build)}
                                    </Link>
                                    {row.name && (
                                        <>
                                            <PlayerAvatar name={row.name} uuid={row.name === row.build.contact_name ? row.build.contact_uuid : null} size="sm" />
                                            <span className="truncate">{row.name}</span>
                                        </>
                                    )}
                                </span>
                            </td>
                            <td className={cn(cell, "text-xs")}>{contactHasIt(row.build, row.contactId)}</td>
                            <td className={cell}>
                                {row.answer ? (
                                    <span className="flex min-w-0 items-center gap-1.5">
                                        <OutcomeTag outcome={row.answer.outcome} />
                                        {row.answer.previous_outcome && row.answer.previous_outcome !== row.answer.outcome && (
                                            <span className="truncate text-xs text-muted-foreground">
                                                Changed from {OUTCOME_LABELS[row.answer.previous_outcome]}
                                            </span>
                                        )}
                                    </span>
                                ) : (
                                    <span className="text-xs text-muted-foreground">No answer yet</span>
                                )}
                            </td>
                            <td className={cn(cell, "text-xs text-muted-foreground")}>
                                {row.answer ? answerWhen(row.answer) : notSent(row.build) ? lastWord(row.build) : askLine(row.build)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function fixLine(build: TestBuild, projectName: string): ReactNode {
    if (!build.target_version) {
        return <span className="text-amber-700 dark:text-amber-400">Not set. Nothing reverts until it's set.</span>;
    }
    const version = `${projectName} ${build.mod_id ? `${build.mod_id} ` : ""}${build.target_version}`;
    if (build.released_at) return `${version} · released ${shortDay(build.released_at)}`;
    const setAt = build.target_set_at ? new Date(build.target_set_at).getTime() : null;
    const when =
        setAt === null
            ? ""
            : Math.abs(setAt - new Date(build.created_at).getTime()) < 60 * 60_000
              ? "set at upload, "
              : `set ${shortDay(build.target_set_at)}, `;
    return `${version} · ${when}added a release watch with the restart line`;
}

function BuildDetail({
    build,
    members,
    actions,
    projectName,
    bare,
}: {
    build: TestBuild;
    members?: TestBuild[];
    actions: BuildActions;
    projectName: string;
    bare?: boolean;
}) {
    const batch = members && members.length > 0 ? members : null;
    const results = resultsLine(batch ? mergedBuild({ id: build.id, build, members: batch }) : build);
    const sentTo = build.batch_tickets ?? batch?.length ?? 0;
    const mixed = batch ? mixedStates({ id: build.id, build, members: batch }) : [];
    const partial = batch ? partialBatch({ id: build.id, build, members: batch }) : "";
    return (
        <div
            className={cn(
                "grid gap-6",
                !bare && "rounded-xl bg-card p-4 ring-1 ring-foreground/10 xl:grid-cols-[400px_minmax(0,1fr)]",
            )}
        >
            <div className="flex min-w-0 flex-col gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <FlaskConical className="size-4" />
                    <span className="min-w-0 font-mono text-[13px] font-medium break-all">{build.file_name}</span>
                    {batch ? (
                        <Tag tone="violet" square>
                            Batch
                        </Tag>
                    ) : (
                        <Tag tone="gray" square>
                            Test build
                        </Tag>
                    )}
                </div>
                <dl className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 text-[13px] leading-5">
                    <Row label="Uploaded by">
                        {build.uploaded_by_name ?? "A maintainer"}
                        {batch ? (
                            <span className="text-xs text-muted-foreground">
                                {build.batch_issue ? (
                                    <>
                                        from{" "}
                                        <Link to="/issues" search={{ issue: build.batch_issue.id }} className="hover:underline">
                                            {batchIssueLabel(build.batch_issue)}
                                        </Link>
                                        , Send to linked tickets
                                    </>
                                ) : (
                                    "with Send to linked tickets"
                                )}
                            </span>
                        ) : (
                            <span className="text-xs text-muted-foreground">
                                for{" "}
                                <Link to="/support/tickets/$ticketId" params={{ ticketId: build.ticket_id }} className="hover:underline">
                                    {ticketLabel(build)}
                                </Link>
                                , {projectName} maintainer
                            </span>
                        )}
                    </Row>
                    <Row label="File">
                        <span className="font-mono text-xs break-all">
                            {bytes(build.size_bytes)} · sha256 {build.sha256.slice(0, 4)}…{build.sha256.slice(-4)}
                        </span>
                    </Row>
                    <Row label="Fix version">{fixLine(build, projectName)}</Row>
                    {batch && (
                        <Row label="Sent to">
                            {`${sentTo} ${sentTo === 1 ? "ticket" : "tickets"}, one row each, same file`}
                            {partial && <span className="text-xs text-muted-foreground">{partial}, so the counts below are partial</span>}
                        </Row>
                    )}
                    {mixed.length > 0 && <Row label="Status">{mixed.map((item) => item.label).join(", ")}</Row>}
                    {build.bad && <Row label="Marked bad">{build.bad_reason || "No reason given"}</Row>}
                    {results && (
                        <Row label="Results">
                            <b className="font-medium">{results}</b>
                        </Row>
                    )}
                </dl>
                <span className="text-xs leading-4 text-muted-foreground">
                    Still broken and New problem reopen the ticket. You get a push for each answer.
                </span>
                {actions.canUpload(build) && !["sent", "soon", "pending"].includes(buildState(build)) && (
                    <Button size="xs" variant="outline" className="self-start" onClick={() => actions.onUpload(build)}>
                        <Upload />
                        Upload a new build
                    </Button>
                )}
            </div>
            <div className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="text-[15px] leading-[22px] font-semibold">Answers</h3>
                    <span className="ml-auto text-xs text-muted-foreground">Players can change their answer until the fix ships</span>
                </div>
                <AnswersTable builds={batch ?? [build]} />
            </div>
        </div>
    );
}

export function ExpiredCards({ builds, actions, projectName }: { builds: TestBuild[]; actions: BuildActions; projectName: (build: TestBuild) => string }) {
    return (
        <div className="flex flex-col gap-2.5">
            {builds.map((build) => {
                const player = playerName(build);
                const who = [ticketLabel(build), player].filter(Boolean).join(" ");
                const released = !!build.released_at;
                return (
                    <div key={build.id} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[13px]">{build.label}</span>
                            <StateTag build={build} />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {released
                                ? `${who} · the fix shipped in ${projectName(build)} ${build.target_version ?? ""} first, and ${player ?? "the player"} got the release message with the restart line.`
                                : build.bad
                                  ? `${who} · marked bad: ${build.bad_reason || "no reason given"}`
                                  : `${who} · link expired ${shortDay(build.expires_at)}. The player's page now says the link expired.`}
                        </p>
                        {!released && actions.canUpload(build) && (
                            <div className="mt-2.5 flex gap-1.5">
                                <Button size="xs" variant="outline" onClick={() => actions.onUpload(build)}>
                                    <Upload />
                                    Upload a new build
                                </Button>
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
