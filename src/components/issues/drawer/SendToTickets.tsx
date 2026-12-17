import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, CircleAlert, CircleCheck, Clock, FileUp, FileX, FlaskConical, History, Lock, Package, RefreshCw, Send, TriangleAlert } from "lucide-react";
import { projectsOf, useInvalidateSupport, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { bytes } from "@/lib/support/format";
import type { Project, TestBuild } from "@/lib/support/types";
import {
    retrySend,
    sendSettling,
    sendToTickets,
    useIssueMutation,
    useIssueSourceBuilds,
    useSendPreview,
    useSendStatus,
    type IssueDetail,
    type SendBody,
    type SendKind,
    type SendOutcome,
    type SendPreview,
    type TicketSendResult,
} from "@/lib/issues-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErrorNote, Spinner, Tag } from "@/components/support/shared";
import { Hint, isBundles } from "@/components/support/ticket/sidebar/common";
import { FormField, ModField } from "@/components/support/ticket/sidebar/fields";
import { FileCard, shortDay } from "@/components/support/ticket/sidebar/ui";
import { AdaptiveDialog } from "@/components/support/tools/mobile";
import { SegTabs } from "@/components/support/tools/ui";
import { maintains } from "@/components/support/test-builds/model";
import { StaffAvatar } from "@/components/support/ticket/ui";
import { plural } from "@/components/issues/drawer/text";

const MAX_BYTES = 150 * 1024 * 1024;
const MAX_QUESTION = 500;

const REASONS: Record<string, string> = {
    incident: "In an incident",
    blocked: "Blocked contact",
    wrong_project: "Not this project's ticket",
    has_build: "Already has this build",
    over_limit: "Over the send limit",
    closed: "Closed meanwhile",
    gone: "Ticket is gone",
    not_sent: "Couldn't add the build",
    not_delivered: "Couldn't reach the player",
    already_sent: "Already got it",
    upload_failed: "The upload didn't finish",
    error: "Something went wrong",
};

function reasonText(reason: string | undefined, kind: SendKind, status: TicketSendResult["status"]): string {
    if (status === "failed" && (!reason || reason === "error")) return kind === "test_build" ? "Couldn't add the build" : "Couldn't send the question";
    return reason ? (REASONS[reason] ?? reason.replace(/_/g, " ")) : "";
}

async function sha256(file: File): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

function KindOption({
    title,
    description,
    selected,
    locked,
    onSelect,
    children,
}: {
    title: string;
    description: string;
    selected: boolean;
    locked?: boolean;
    onSelect: () => void;
    children?: ReactNode;
}) {
    return (
        <div className={cn("flex min-w-0 items-start gap-2.5 rounded-[10px] border px-3 py-2.5", selected && "border-primary bg-primary/[0.07]", locked && "opacity-55")}>
            <button
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={title}
                disabled={locked}
                onClick={onSelect}
                className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected && "border-primary",
                )}
            >
                {selected && <span className="size-2 rounded-full bg-primary" />}
            </button>
            <div className="flex min-w-0 flex-1 flex-col">
                <button type="button" disabled={locked} onClick={onSelect} className="flex flex-col text-left outline-none disabled:cursor-not-allowed">
                    <span className="flex items-center gap-1.5 text-sm leading-5 font-medium">
                        {title}
                        {locked && <Lock className="size-3.5" />}
                    </span>
                    <span className="text-xs leading-4 text-muted-foreground">{description}</span>
                </button>
                {selected && children}
            </div>
        </div>
    );
}

function PreviewCard({ preview, total }: { preview: SendPreview; total: number }) {
    const reaching = preview.tickets.filter((ticket) => ticket.send);
    const skipped = preview.tickets.filter((ticket) => !ticket.send && ticket.reason !== "over_limit");
    const closed = Math.max(0, total - preview.tickets.length);
    const could = preview.will_reach + preview.over_limit;
    return (
        <div className="flex flex-col gap-2 rounded-[10px] border bg-card px-3.5 py-3">
            <span className="flex items-center gap-2 text-[13px] font-medium">
                <Send className="size-3.5" />
                Reaches {preview.will_reach} of {plural(total, "linked ticket")}
            </span>
            {preview.over_limit > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/[0.06] px-3 py-2 text-amber-700 dark:text-amber-400">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                    <span className="flex flex-col gap-0.5">
                        <span className="text-[13px] font-medium">Only the newest {preview.max_tickets} get it</span>
                        <span className="text-xs leading-4">
                            {could} tickets could get it, but one send reaches at most {preview.max_tickets}. The {preview.over_limit} oldest don't.{preview.kind === "test_build" ? " Send again later if they need it." : ""}
                        </span>
                    </span>
                </div>
            )}
            {reaching.length > 0 && preview.over_limit === 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {reaching.map((ticket) => (
                        <span key={ticket.ticket_id} className="inline-flex h-[22px] items-center rounded-[6px] border px-2 text-xs font-medium tabular-nums">
                            #{ticket.number}
                        </span>
                    ))}
                </div>
            )}
            {skipped.length > 0 && (
                <>
                    <span className="text-xs font-medium text-muted-foreground">Skipped</span>
                    {skipped.map((ticket) => (
                        <div key={ticket.ticket_id} className="flex min-w-0 items-center gap-2 text-[13px]">
                            <span className="w-12 shrink-0 font-medium tabular-nums">#{ticket.number}</span>
                            <span className="truncate text-muted-foreground">
                                {ticket.reason === "incident" && ticket.incident_title
                                    ? `In an incident: ${ticket.incident_title}`
                                    : reasonText(ticket.reason, preview.kind, "skipped")}
                            </span>
                        </div>
                    ))}
                </>
            )}
            {closed > 0 && <Hint>{closed === 1 ? "1 closed ticket isn't sent anything." : `${closed} closed tickets aren't sent anything.`}</Hint>}
        </div>
    );
}

const RESULT_TAGS: Record<TicketSendResult["status"], ReactNode> = {
    sent: (
        <Tag square tone="green" icon={<Check />}>
            Sent
        </Tag>
    ),
    failed: (
        <Tag square tone="red" icon={<CircleAlert />}>
            Failed
        </Tag>
    ),
    skipped: (
        <Tag square tone="gray">
            Skipped
        </Tag>
    ),
    pending: (
        <Tag square tone="gray" icon={<Clock />}>
            Uploading
        </Tag>
    ),
};

function shownResult(row: TicketSendResult, uploadFailed: boolean): TicketSendResult {
    return uploadFailed && row.status === "pending" ? { ...row, status: "failed", reason: "upload_failed" } : row;
}

function Results({
    issueId,
    outcome,
    what,
    uploadError,
    uploading,
    onUploadRetry,
    onRetried,
}: {
    issueId: string;
    outcome: SendOutcome;
    what: string;
    uploadError: unknown;
    uploading: boolean;
    onUploadRetry?: () => void;
    onRetried: (result: TicketSendResult) => void;
}) {
    const order = { sent: 0, pending: 1, failed: 2, skipped: 3 } as const;
    const uploadFailed = !!uploadError;
    const rows = outcome.results.map((row) => ({ raw: row, shown: shownResult(row, uploadFailed) })).sort((a, b) => order[a.shown.status] - order[b.shown.status]);
    const pending = rows.filter((row) => row.shown.status === "pending").length;
    const failed = rows.filter((row) => row.shown.status === "failed").length;
    const delivered = rows.filter((row) => row.shown.status === "sent").length;
    const retry = useIssueMutation((session, ticketId: string) => retrySend(session, issueId, outcome.id, ticketId));
    return (
        <div className="flex flex-col gap-2.5">
            <div className="flex min-w-0 items-center gap-2 text-[13px]">
                {uploadFailed ? (
                    <CircleAlert className="size-3.5 shrink-0 text-destructive" />
                ) : pending > 0 ? (
                    <Spinner />
                ) : failed > 0 && delivered === 0 ? (
                    <CircleAlert className="size-3.5 shrink-0 text-destructive" />
                ) : failed > 0 ? (
                    <TriangleAlert className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                ) : (
                    <CircleCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
                <span className="truncate font-medium">{what}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {outcome.sent} sent · {outcome.skipped} skipped · {failed} failed{pending > 0 ? ` · ${pending} uploading` : ""}
                </span>
            </div>
            <div className="flex max-h-[320px] flex-col overflow-y-auto rounded-[10px] border">
                {rows.map(({ raw, shown: row }) => (
                    <div key={row.ticket_id} className="flex min-w-0 items-center gap-2.5 border-b px-3 py-1.5 text-[13px] last:border-b-0">
                        <span className="w-12 shrink-0 font-medium tabular-nums">#{row.number}</span>
                        {RESULT_TAGS[row.status]}
                        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                            {row.status === "sent" || row.status === "pending" ? "" : reasonText(row.reason, outcome.kind, row.status)}
                        </span>
                        {raw.status === "failed" && (
                            <Button
                                size="xs"
                                variant="outline"
                                className="shrink-0"
                                disabled={retry.isPending}
                                onClick={() => retry.mutate(row.ticket_id, { onSuccess: onRetried })}
                            >
                                {retry.isPending && retry.variables === row.ticket_id ? <Spinner /> : <RefreshCw />}
                                Retry
                            </Button>
                        )}
                    </div>
                ))}
            </div>
            <ErrorNote error={uploadError} />
            {uploadFailed && onUploadRetry && (
                <Button size="xs" variant="outline" className="self-start" disabled={uploading} onClick={onUploadRetry}>
                    {uploading ? <Spinner /> : <RefreshCw />}
                    Retry upload
                </Button>
            )}
            <ErrorNote error={retry.error} />
            {outcome.kind === "test_build" && (
                <Hint>
                    Answers show on{" "}
                    <Link to="/support/test-builds" className="text-primary hover:underline">
                        Test builds
                    </Link>
                    .
                </Hint>
            )}
        </div>
    );
}

function withResult(outcome: SendOutcome, next: TicketSendResult): SendOutcome {
    const results = outcome.results.map((row) => (row.ticket_id === next.ticket_id ? next : row));
    return {
        ...outcome,
        results,
        sent: results.filter((row) => row.status === "sent").length,
        skipped: results.filter((row) => row.status === "skipped").length,
        failed: results.filter((row) => row.status === "failed").length,
        pending: results.filter((row) => row.status === "pending").length,
    };
}

export function useSendAccess(issue: IssueDetail) {
    const access = useSupportAccess();
    const linked = (issue.support?.ticket_count ?? 0) > 0;
    const projects = useSupportQuery<Project[]>(["projects"], linked && (access.dev || access.manage) && issue.project ? "/admin/support/projects" : null, {
        staleTime: 5 * 60_000,
        select: projectsOf,
    });
    const project = projects.data?.find((item) => item.id === issue.project?.id);
    const maintainer = access.dev && maintains(project, access);
    const canBuild = linked && maintainer && !project?.archived;
    return { project, canBuild, canSend: linked && (canBuild || maintainer || access.manage) };
}

export function SendToTicketsDialog({
    issue,
    project,
    canBuild,
    open,
    onOpenChange,
}: {
    issue: IssueDetail;
    project: Project | undefined;
    canBuild: boolean;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    if (!open) return null;
    return <SendForm issue={issue} project={project} canBuild={canBuild} onOpenChange={onOpenChange} />;
}

function SendForm({
    issue,
    project,
    canBuild,
    onOpenChange,
}: {
    issue: IssueDetail;
    project: Project | undefined;
    canBuild: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const support = useSupportAccess();
    const invalidate = useInvalidateSupport();
    const [kind, setKind] = useState<SendKind>(canBuild ? "test_build" : "question");
    const [mode, setMode] = useState<"upload" | "pick">("upload");
    const [picked, setPicked] = useState<TestBuild | null>(null);
    const [text, setText] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [hash, setHash] = useState<string | null>(null);
    const [hashing, setHashing] = useState(false);
    const [label, setLabel] = useState("");
    const [target, setTarget] = useState("");
    const [mod, setMod] = useState("");
    const [outcome, setOutcome] = useState<{ result: SendOutcome; thing: string; label: string | null } | null>(null);
    const [uploadTarget, setUploadTarget] = useState<SendOutcome["upload"]>(null);
    const [uploadError, setUploadError] = useState<unknown>(null);
    const [uploading, setUploading] = useState(false);
    const [watchId, setWatchId] = useState<string | null>(null);
    const status = useSendStatus(issue.id, watchId);
    const picks = useRef(0);

    const body = kind === "question" ? { kind } : mode === "pick" && picked ? { kind, test_build_id: picked.id } : { kind };
    const preview = useSendPreview(issue.id, outcome ? null : body);
    const send = useIssueMutation((s, input: SendBody) => sendToTickets(s, issue.id, input));
    const builds = useIssueSourceBuilds(issue.id, canBuild);

    const sentBuilds = useMemo(() => {
        const seen = new Set<string>();
        return (builds.data?.pages ?? []).flatMap((page) => page.items).filter((build) => {
            if (seen.has(build.sha256)) return false;
            seen.add(build.sha256);
            return true;
        });
    }, [builds.data]);

    useEffect(() => {
        if (picked && !sentBuilds.some((build) => build.id === picked.id)) setPicked(null);
    }, [sentBuilds, picked]);

    useEffect(() => {
        const next = status.data;
        if (!next) return;
        setOutcome((current) => (current ? { ...current, result: next } : current));
        if ((next.pending ?? 0) === 0) void invalidate("test-builds");
    }, [status.data]);

    const total = Math.max(issue.support?.ticket_count ?? 0, preview.data?.tickets.length ?? 0);
    const bundles = isBundles(project);
    const tooBig = !!file && file.size > MAX_BYTES;
    const questionLength = [...text.trim()].length;
    const projectName = issue.project?.name ?? "this project";

    const valid =
        kind === "question"
            ? questionLength > 0 && questionLength <= MAX_QUESTION
            : mode === "pick"
              ? !!picked
              : !!file && !!hash && !tooBig && !!label.trim() && (!bundles || !target.trim() || !!mod.trim());
    const reach = preview.data?.will_reach ?? 0;
    const busy = send.isPending || uploading;
    const close = (open: boolean) => {
        if (!open && busy) return;
        onOpenChange(open);
    };

    const pickFile = async (next: File | null) => {
        const run = ++picks.current;
        setFile(next);
        setHash(null);
        setHashing(false);
        if (!next) return;
        if (!label.trim()) setLabel(next.name.replace(/\.(jar|zip)$/i, ""));
        if (next.size > MAX_BYTES) return;
        setHashing(true);
        try {
            const value = await sha256(next);
            if (run === picks.current) setHash(value);
        } finally {
            if (run === picks.current) setHashing(false);
        }
    };

    const putFile = async (target: NonNullable<SendOutcome["upload"]>, sendId: string) => {
        if (!file) return;
        setUploading(true);
        setUploadError(null);
        try {
            const response = await fetch(target.upload_url, { method: "PUT", headers: target.headers ?? undefined, body: file });
            if (!response.ok) throw new Error("The upload didn't finish, so the tickets don't have the build yet.");
            setWatchId(sendId);
        } catch (caught) {
            setUploadError(caught instanceof Error ? caught : new Error("The upload didn't finish, so the tickets don't have the build yet."));
        } finally {
            setUploading(false);
        }
    };

    const submit = () => {
        if (!valid || busy) return;
        let input: SendBody;
        let thing: string;
        let uploadLabel: string | null = null;
        if (kind === "question") {
            input = { kind, text: text.trim() };
            thing = "the question";
        } else if (mode === "pick" && picked) {
            input = { kind, test_build_id: picked.id };
            thing = picked.label;
        } else {
            input = {
                kind,
                upload: {
                    label: label.trim(),
                    file_name: file!.name,
                    size_bytes: file!.size,
                    sha256: hash!,
                    ...(target.trim() ? { target_version: target.trim() } : {}),
                    ...(bundles && target.trim() && mod.trim() ? { mod_id: mod.trim() } : {}),
                },
            };
            thing = label.trim();
            uploadLabel = label.trim();
        }
        send.mutate(input, {
            onSuccess: async (result) => {
                setOutcome({ result, thing, label: uploadLabel });
                if (result.upload && file) {
                    setUploadTarget(result.upload);
                    await putFile(result.upload, result.id);
                } else if (sendSettling(result)) {
                    setWatchId(result.id);
                }
                void invalidate("test-builds");
            },
        });
    };

    const upload = (
        <div className="mt-2 flex flex-col gap-2">
            <label className="block cursor-pointer rounded-[10px] focus-within:ring-3 focus-within:ring-ring/50">
                {file ? (
                    <FileCard
                        tone={tooBig ? "error" : undefined}
                        icon={tooBig ? <FileX /> : <Package />}
                        name={file.name}
                        meta={
                            tooBig ? (
                                `${bytes(file.size)}. Test builds can be up to 150 MB.`
                            ) : hashing ? (
                                "Working out the SHA-256…"
                            ) : hash ? (
                                <span className="font-mono">
                                    {bytes(file.size)} · sha256 {hash.slice(0, 4)}…{hash.slice(-4)}
                                </span>
                            ) : (
                                bytes(file.size)
                            )
                        }
                        end={hash && !tooBig ? <CircleCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> : undefined}
                    />
                ) : (
                    <FileCard className="border-dashed bg-transparent" icon={<FileUp />} name="Choose a .jar or .zip" meta="Up to 150 MB." />
                )}
                <input type="file" accept=".jar,.zip" className="sr-only" onChange={(event) => void pickFile(event.target.files?.[0] ?? null)} />
            </label>
            <div className="flex items-start gap-2">
                <FormField label="Label" htmlFor="send-build-label" className="flex-1">
                    <Input id="send-build-label" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="polydium-1.4.32-beta1" maxLength={128} />
                </FormField>
                <FormField label="Fix version" htmlFor="send-build-target" className="w-[110px] shrink-0">
                    <Input id="send-build-target" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="1.4.32" />
                </FormField>
            </div>
            {target.trim() && <ModField id="send-build-mod" project={project} value={mod} onChange={setMod} />}
        </div>
    );

    const pickMenu = (
        <div className="mt-2">
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="w-full justify-between font-normal">
                        <span className={cn("truncate", !picked && "text-muted-foreground")}>{picked ? picked.label : builds.isPending ? "Loading builds…" : "Pick a build"}</span>
                        <ChevronDown className="text-muted-foreground" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-[var(--radix-dropdown-menu-trigger-width)]">
                    <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Sent on a linked ticket</DropdownMenuLabel>
                    {builds.isPending ? (
                        <div className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground" role="status">
                            <Spinner />
                            Loading builds…
                        </div>
                    ) : builds.isError && sentBuilds.length === 0 ? (
                        <>
                            <div className="px-2 py-1.5 text-xs text-destructive" role="alert">
                                Couldn't load the builds.
                            </div>
                            <DropdownMenuItem
                                onSelect={(event) => {
                                    event.preventDefault();
                                    void builds.refetch();
                                }}
                                disabled={builds.isFetching}
                            >
                                {builds.isFetching ? <Spinner /> : <RefreshCw />}
                                Retry
                            </DropdownMenuItem>
                        </>
                    ) : (
                        sentBuilds.length === 0 && <div className="px-2 py-1.5 text-xs text-muted-foreground">No builds went out on this issue's tickets yet.</div>
                    )}
                    {sentBuilds.map((build) => {
                        const expired = new Date(build.expires_at).getTime() <= Date.now();
                        const blocked = build.bad ? "marked bad, can't be sent" : build.released_at ? "fix already shipped, can't be sent" : expired ? "link expired, can't be sent" : null;
                        const sub = [
                            typeof build.ticket_number === "number" ? `#${build.ticket_number}` : null,
                            blocked ?? shortDay(build.sent_at ?? build.created_at),
                            !blocked && build.target_version ? `fix version ${build.target_version}` : null,
                        ]
                            .filter(Boolean)
                            .join(" · ");
                        return (
                            <DropdownMenuItem key={build.id} disabled={!!blocked} onSelect={() => setPicked(build)} className="items-start">
                                <FlaskConical className="mt-0.5" />
                                <span className="flex min-w-0 flex-col">
                                    <span className="truncate">{build.label}</span>
                                    <span className="truncate text-xs text-muted-foreground">{sub}</span>
                                </span>
                            </DropdownMenuItem>
                        );
                    })}
                    {sentBuilds.length > 0 && builds.isFetchNextPageError && (
                        <div className="px-2 py-1.5 text-xs text-destructive" role="alert">
                            Couldn't load more builds.
                        </div>
                    )}
                    {builds.hasNextPage && sentBuilds.length > 0 && (
                        <DropdownMenuItem
                            onSelect={(event) => {
                                event.preventDefault();
                                void builds.fetchNextPage();
                            }}
                            disabled={builds.isFetchingNextPage}
                        >
                            {builds.isFetchingNextPage ? <Spinner /> : builds.isFetchNextPageError ? <RefreshCw /> : <ChevronDown />}
                            {builds.isFetchingNextPage ? "Loading more…" : builds.isFetchNextPageError ? "Retry" : "Show more builds"}
                        </DropdownMenuItem>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );

    const name = support.username ?? "you";
    const question = (
        <div className="mt-2 flex flex-col gap-1.5">
            <Textarea
                value={text}
                autoFocus
                onChange={(event) => setText(event.target.value)}
                aria-label="Question"
                aria-invalid={questionLength > MAX_QUESTION}
                placeholder="Does 1.5.1-beta fix it for you?"
                className="min-h-0 resize-none text-[13px] leading-[18px] md:text-[13px]"
            />
            <div className="flex items-center gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <StaffAvatar name={name} size={20} className="size-4 rounded-[4px] text-[8px]" />
                    <span className="truncate">Sent as {name} · Polyfrost team</span>
                </span>
                <span className={cn("ml-auto text-xs tabular-nums", questionLength > MAX_QUESTION ? "font-medium text-destructive" : "text-muted-foreground")}>
                    {questionLength} / {MAX_QUESTION}
                </span>
            </div>
        </div>
    );

    const description = `${issue.repo}#${issue.number} · ${plural(issue.support?.ticket_count ?? 0, "linked ticket")}`;

    if (outcome) {
        const waiting = outcome.result.results.some((row) => row.status === "pending");
        const failedSends = outcome.result.results.filter((row) => row.status === "failed").length;
        const sentSends = outcome.result.results.filter((row) => row.status === "sent").length;
        const shownWhat =
            outcome.label && uploadError
                ? `Couldn't upload ${outcome.label}`
                : outcome.label && waiting
                  ? `Sending ${outcome.label}`
                  : failedSends > 0 && sentSends === 0
                    ? `Couldn't send ${outcome.thing}`
                    : failedSends > 0
                      ? `Not every ticket got ${outcome.thing}`
                      : `Sent ${outcome.thing}`;
        return (
            <AdaptiveDialog
                open
                onOpenChange={close}
                width={520}
                autoFocus={false}
                title="Send to linked tickets"
                description={description}
                footer={
                    <Button onClick={() => close(false)} disabled={uploading}>
                        {uploading && <Spinner />}
                        {uploading ? "Uploading…" : "Done"}
                    </Button>
                }
            >
                <Results
                    issueId={issue.id}
                    outcome={outcome.result}
                    what={shownWhat}
                    uploadError={uploadError}
                    uploading={uploading}
                    onUploadRetry={uploadTarget ? () => void putFile(uploadTarget, outcome.result.id) : undefined}
                    onRetried={(next) => {
                        setOutcome((current) => (current ? { ...current, result: withResult(current.result, next) } : current));
                        if (outcome.result.kind === "test_build") void invalidate("test-builds");
                    }}
                />
            </AdaptiveDialog>
        );
    }

    return (
        <AdaptiveDialog
            open
            onOpenChange={close}
            width={520}
            autoFocus={false}
            title="Send to linked tickets"
            description={description}
            footerLeft={
                <>
                    <History className="size-3" />
                    Logged on the issue and each ticket
                </>
            }
            footer={
                <>
                    <Button variant="outline" onClick={() => close(false)} disabled={busy}>
                        Cancel
                    </Button>
                    <Button onClick={submit} disabled={!valid || busy || !preview.data || reach === 0}>
                        {busy ? <Spinner /> : <Send />}
                        {preview.data ? `Send to ${plural(reach, "ticket")}` : "Send"}
                    </Button>
                </>
            }
        >
            <div role="radiogroup" aria-label="What to send" className="flex flex-col gap-2">
                <KindOption
                    title="A test build"
                    description={
                        canBuild
                            ? "Each ticket gets its own copy, with the usual card and the Did the test build fix it? question."
                            : `Only ${projectName}'s Support dev maintainers send test builds.`
                    }
                    selected={kind === "test_build"}
                    locked={!canBuild}
                    onSelect={() => setKind("test_build")}
                >
                    <div className="mt-2">
                        <SegTabs
                            small
                            label="Which build"
                            value={mode}
                            onChange={setMode}
                            items={[
                                { id: "upload", label: "Upload new" },
                                { id: "pick", label: "Pick one already sent" },
                            ]}
                        />
                    </div>
                    {mode === "upload" ? upload : pickMenu}
                </KindOption>
                <KindOption
                    title="A question"
                    description="Goes out as a helper reply from you, so no ticket gets claimed."
                    selected={kind === "question"}
                    onSelect={() => setKind("question")}
                >
                    {question}
                </KindOption>
            </div>
            {preview.isPending ? (
                <div className="flex items-center gap-2 rounded-[10px] border px-3.5 py-3 text-[13px] text-muted-foreground">
                    <Spinner />
                    Checking which tickets it reaches…
                </div>
            ) : preview.error ? (
                <ErrorNote error={preview.error} />
            ) : (
                preview.data && <PreviewCard preview={preview.data} total={total} />
            )}
            <ErrorNote error={send.error} />
        </AdaptiveDialog>
    );
}
