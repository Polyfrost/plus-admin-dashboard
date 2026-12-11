import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, CircleAlert, CircleCheck, FileUp, FileX, FlaskConical, History, Lock, Package, Send, TriangleAlert } from "lucide-react";
import { projectsOf, useInvalidateSupport, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { bytes } from "@/lib/support/format";
import type { Page as ListPage, Project, TestBuild } from "@/lib/support/types";
import {
    sendToTickets,
    useIssueMutation,
    useSendPreview,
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

function buildsOf(data: TestBuild[] | ListPage<TestBuild> | undefined): TestBuild[] {
    if (!data) return [];
    return Array.isArray(data) ? data : (data.items ?? []);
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
                            <span className="truncate text-muted-foreground">{reasonText(ticket.reason, preview.kind, "skipped")}</span>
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
};

function Results({ outcome, what, uploadError }: { outcome: SendOutcome; what: string; uploadError: unknown }) {
    const order = { sent: 0, failed: 1, skipped: 2 } as const;
    const rows = [...outcome.results].sort((a, b) => order[a.status] - order[b.status]);
    return (
        <div className="flex flex-col gap-2.5">
            <div className="flex min-w-0 items-center gap-2 text-[13px]">
                <CircleCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate font-medium">{what}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {outcome.sent} sent · {outcome.skipped} skipped · {outcome.failed} failed
                </span>
            </div>
            <div className="flex max-h-[320px] flex-col overflow-y-auto rounded-[10px] border">
                {rows.map((row) => (
                    <div key={row.ticket_id} className="flex min-w-0 items-center gap-2.5 border-b px-3 py-1.5 text-[13px] last:border-b-0">
                        <span className="w-12 shrink-0 font-medium tabular-nums">#{row.number}</span>
                        {RESULT_TAGS[row.status]}
                        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{row.status === "sent" ? "" : reasonText(row.reason, outcome.kind, row.status)}</span>
                    </div>
                ))}
            </div>
            <ErrorNote error={uploadError} />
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
    const [outcome, setOutcome] = useState<{ result: SendOutcome; what: string } | null>(null);
    const [uploadError, setUploadError] = useState<unknown>(null);
    const [uploading, setUploading] = useState(false);
    const picks = useRef(0);

    const body = kind === "question" ? { kind } : mode === "pick" && picked ? { kind, test_build_id: picked.id } : { kind };
    const preview = useSendPreview(issue.id, outcome ? null : body);
    const send = useIssueMutation((s, input: SendBody) => sendToTickets(s, issue.id, input));
    const builds = useSupportQuery<TestBuild[] | ListPage<TestBuild>>(
        ["test-builds", "issue-send", issue.project?.id ?? null],
        canBuild && issue.project ? `/admin/support/test-builds?project=${issue.project.id}` : null,
        { staleTime: 30_000 },
    );

    const linkedIds = useMemo(() => {
        const ids = new Set<string>();
        for (const ticket of issue.support?.tickets ?? []) if (ticket.id) ids.add(ticket.id);
        for (const ticket of preview.data?.tickets ?? []) ids.add(ticket.ticket_id);
        return ids;
    }, [issue.support?.tickets, preview.data]);
    const linkedNumbers = useMemo(() => new Set((issue.support?.tickets ?? []).map((ticket) => ticket.number).filter((value): value is number => typeof value === "number")), [issue.support?.tickets]);

    const sentBuilds = useMemo(() => {
        const seen = new Set<string>();
        return buildsOf(builds.data).filter((build) => {
            if (!build.sent_at) return false;
            const linked = linkedIds.has(build.ticket_id) || (typeof build.ticket_number === "number" && linkedNumbers.has(build.ticket_number));
            if (!linked || seen.has(build.sha256)) return false;
            seen.add(build.sha256);
            return true;
        });
    }, [builds.data, linkedIds, linkedNumbers]);

    useEffect(() => {
        if (picked && !sentBuilds.some((build) => build.id === picked.id)) setPicked(null);
    }, [sentBuilds, picked]);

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

    const submit = () => {
        if (!valid || busy) return;
        let input: SendBody;
        let what: string;
        if (kind === "question") {
            input = { kind, text: text.trim() };
            what = "Sent the question";
        } else if (mode === "pick" && picked) {
            input = { kind, test_build_id: picked.id };
            what = `Sent ${picked.label}`;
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
            what = `Sent ${label.trim()}`;
        }
        send.mutate(input, {
            onSuccess: async (result) => {
                setOutcome({ result, what });
                if (result.upload && file) {
                    setUploading(true);
                    try {
                        const response = await fetch(result.upload.upload_url, { method: "PUT", headers: result.upload.headers ?? undefined, body: file });
                        if (!response.ok) throw new Error("The upload didn't finish, so the tickets didn't get the build. Upload it again.");
                    } catch (caught) {
                        setUploadError(caught instanceof Error ? caught : new Error("The upload didn't finish. Upload it again."));
                    } finally {
                        setUploading(false);
                    }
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
                    {sentBuilds.length === 0 && <div className="px-2 py-1.5 text-xs text-muted-foreground">No builds went out on this issue's tickets yet.</div>}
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
                <Results outcome={outcome.result} what={outcome.what} uploadError={uploadError} />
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
