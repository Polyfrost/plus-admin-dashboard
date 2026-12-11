import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Github, Hourglass, Image, LifeBuoy, Link2, Lock, Search, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { usePageCrumb } from "@/lib/support/crumbs";
import { supportRequest, useInvalidateSupport } from "@/lib/support/api";
import type { IssueFields, Project } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ErrorNote, InsetSheet, Spinner } from "@/components/support/shared";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { useLinkInstead } from "@/components/support/issues/DraftsTab";
import {
    ISSUE_INVALIDATE,
    atCap,
    personalDataError,
    unrecorded,
    useGithubDown,
    type FieldError,
    type FieldKey,
    type IssueRow,
    type Unrecorded,
} from "@/components/support/issues/data";
import { Notice, Panel, PanelHead, Token, UnrecordedNote } from "@/components/support/issues/parts";

const REASONS: Record<string, string> = {
    cap: "saved because of the daily cap",
    mode: "saved while the project is in draft or shadow mode",
    github_error: "saved because GitHub didn't take it",
};

export function DraftEditor({
    issue,
    project,
    initialError,
    canFile,
    onClose,
    onDiscard,
}: {
    issue: IssueRow | null;
    project: Project | undefined;
    initialError: FieldError | null;
    canFile: boolean;
    onClose: () => void;
    onDiscard: (issue: IssueRow) => void;
}) {
    usePageCrumb(issue ? "Draft" : null);
    if (!issue) return null;
    return (
        <EditorForm
            key={issue.id}
            issue={issue}
            project={project}
            initialError={initialError}
            canFile={canFile}
            onClose={onClose}
            onDiscard={onDiscard}
        />
    );
}

function stepsText(steps: string[] | undefined): string {
    return (steps ?? []).map((step, index) => `${index + 1}. ${step}`).join("\n");
}

function parseSteps(text: string): string[] {
    return text
        .split("\n")
        .map((line) => line.replace(/^\s*\d+[.)]\s*/, "").trim())
        .filter(Boolean);
}

function EditorForm({
    issue,
    project,
    initialError,
    canFile,
    onClose,
    onDiscard,
}: {
    issue: IssueRow;
    project: Project | undefined;
    initialError: FieldError | null;
    canFile: boolean;
    onClose: () => void;
    onDiscard: (issue: IssueRow) => void;
}) {
    const session = useSession();
    const invalidate = useInvalidateSupport();
    const githubDown = useGithubDown(canFile) !== null;
    const start = issue.fields;
    const [title, setTitle] = useState(start.title ?? issue.title);
    const [summary, setSummary] = useState(start.summary ?? "");
    const [steps, setSteps] = useState(stepsText(start.steps));
    const [expected, setExpected] = useState(start.expected ?? "");
    const [actual, setActual] = useState(start.actual ?? "");
    const [areas, setAreas] = useState(start.problem_areas ?? "");
    const [versionText, setVersionText] = useState(start.versions ?? "");
    const [logs, setLogs] = useState(start.logs ?? "");
    const [fieldError, setFieldError] = useState<FieldError | null>(initialError);
    const [error, setError] = useState<unknown>(null);
    const [outcome, setOutcome] = useState<Unrecorded | null>(null);
    const [busy, setBusy] = useState<"save" | "file" | null>(null);
    const link = useLinkInstead(issue);

    const versions = versionText.split("\n").map((line) => line.trim()).filter(Boolean);
    const trimmedLogs = logs.trim();
    const logLines = trimmedLogs ? trimmedLogs.split("\n").length : 0;
    const redacted = (trimmedLogs.match(/\[redacted\]/g) ?? []).length;
    const tooManyLines = logLines > 100;
    const stepList = parseSteps(steps);
    const valid = !!title.trim() && !!summary.trim() && stepList.length > 0 && !!expected.trim() && !!actual.trim() && versions.length > 0 && !tooManyLines;
    const errorFor = (field: FieldKey) => (fieldError?.field === field ? fieldError.message : undefined);
    const similar = issue.similar ?? (issue.possible_duplicate ? [issue.possible_duplicate] : []);
    const ticketNumber = issue.ticket_numbers?.[0];
    const ticketId = issue.ticket_ids?.[0];
    const capped = atCap(project);
    const description = [project?.name ?? issue.repo, ticketNumber !== undefined ? `from #${ticketNumber}` : null, issue.draft_reason ? REASONS[issue.draft_reason] : null]
        .filter(Boolean)
        .join(" · ");

    const fields = (): IssueFields => ({
        title: title.trim(),
        summary: summary.trim(),
        steps: stepList,
        expected: expected.trim(),
        actual: actual.trim(),
        versions: versions.join("\n"),
        logs: trimmedLogs || null,
        log_attachment_id: start.log_attachment_id ?? null,
        problem_areas: areas.trim() || null,
    });

    const run = async (kind: "save" | "file") => {
        setBusy(kind);
        setError(null);
        setFieldError(null);
        setOutcome(null);
        try {
            await supportRequest<IssueRow>(session, "PUT", `/admin/support/issues/${issue.id}`, { fields: fields() });
            if (kind === "save") {
                toast.success("Draft saved. Its ticket stays on hold until someone files or discards it.");
                onClose();
                return;
            }
            const filed = await supportRequest<IssueRow>(session, "POST", `/admin/support/issues/${issue.id}/file`);
            toast.success(filed?.number ? `Filed ${filed.repo} #${filed.number}. Its tickets are resolved as Bug filed.` : "Issue filed.");
            onClose();
        } catch (caught) {
            const personal = personalDataError(caught);
            const filed = unrecorded(caught);
            if (personal) setFieldError(personal);
            else if (filed) setOutcome(filed);
            else setError(caught);
        } finally {
            setBusy(null);
            await Promise.allSettled(ISSUE_INVALIDATE.map((parts) => invalidate(...parts)));
        }
    };

    const optional = (label: string) => (
        <span className="leading-5">
            {label} <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
    );

    const footer = (
        <>
            {canFile && (
                <Button variant="ghost" onClick={() => onDiscard(issue)} disabled={busy !== null}>
                    <Trash2 />
                    Discard
                </Button>
            )}
            <span className="ml-auto" />
            {canFile && !outcome ? (
                <>
                    <Button variant="outline" onClick={() => void run("save")} disabled={!valid || busy !== null}>
                        {busy === "save" && <Spinner />}
                        Save draft
                    </Button>
                    <Button onClick={() => void run("file")} disabled={!valid || busy !== null || githubDown}>
                        {busy === "file" ? <Spinner /> : <Github />}
                        File issue
                    </Button>
                </>
            ) : (
                <Button variant="outline" onClick={onClose}>
                    Close
                </Button>
            )}
        </>
    );

    return (
        <InsetSheet
            open
            onOpenChange={(open) => !open && onClose()}
            width={940}
            autoFocus={false}
            title={<span className="block truncate">Draft: {issue.title}</span>}
            description={description}
            footer={footer}
        >
            <div className="grid min-h-0 flex-1 items-start gap-4 md:grid-cols-[minmax(0,1fr)_340px]">
                <div className="flex min-w-0 flex-col gap-3">
                    <div className="flex items-start gap-2.5">
                        <FormField
                            className="flex-1"
                            label={
                                <span className="inline-flex items-center gap-1 leading-5">
                                    Repo
                                    <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                                        <Lock className="size-3" />
                                        from the project
                                    </span>
                                </span>
                            }
                        >
                            <div className="flex h-7 min-w-0 items-center gap-2 rounded-lg border border-input bg-input/30 px-2.5 text-[13px]">
                                <Github className="size-4 shrink-0" />
                                <span className="truncate">{issue.repo}</span>
                            </div>
                        </FormField>
                        <FormField label={<span className="leading-5">Labels</span>} className="w-[200px] shrink-0">
                            <div className="flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-input px-2 py-1.5">
                                <Token>support</Token>
                                <Token>bug</Token>
                            </div>
                        </FormField>
                    </div>
                    <FormField label={<span className="leading-5">Title</span>} htmlFor="draft-title" error={errorFor("title")}>
                        <Input
                            id="draft-title"
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            maxLength={200}
                            className="h-7 text-[13px] md:text-[13px]"
                            aria-invalid={!!errorFor("title")}
                        />
                    </FormField>
                    <FormField label={<span className="leading-5">Summary</span>} htmlFor="draft-summary" error={errorFor("summary")}>
                        <Textarea
                            id="draft-summary"
                            value={summary}
                            onChange={(event) => setSummary(event.target.value)}
                            className="min-h-0 resize-none text-[13px] leading-5 md:text-[13px]"
                            aria-invalid={!!errorFor("summary")}
                        />
                    </FormField>
                    <FormField label={<span className="leading-5">Steps to reproduce</span>} htmlFor="draft-steps" error={errorFor("steps")}>
                        <Textarea
                            id="draft-steps"
                            value={steps}
                            onChange={(event) => setSteps(event.target.value)}
                            className="min-h-0 resize-none text-[13px] leading-5 md:text-[13px]"
                            aria-invalid={!!errorFor("steps")}
                        />
                    </FormField>
                    <div className="flex gap-2.5">
                        <FormField label={<span className="leading-5">Expected</span>} htmlFor="draft-expected" className="flex-1" error={errorFor("expected")}>
                            <Input
                                id="draft-expected"
                                value={expected}
                                onChange={(event) => setExpected(event.target.value)}
                                className="h-7 text-[13px] md:text-[13px]"
                                aria-invalid={!!errorFor("expected")}
                            />
                        </FormField>
                        <FormField label={<span className="leading-5">Actual</span>} htmlFor="draft-actual" className="flex-1" error={errorFor("actual")}>
                            <Input
                                id="draft-actual"
                                value={actual}
                                onChange={(event) => setActual(event.target.value)}
                                className="h-7 text-[13px] md:text-[13px]"
                                aria-invalid={!!errorFor("actual")}
                            />
                        </FormField>
                    </div>
                    <FormField
                        label={<span className="leading-5">Affected versions</span>}
                        htmlFor="draft-versions"
                        help={<span className="block leading-5">One per line. Filled in from the game info and the log summary.</span>}
                        error={errorFor("versions") ?? (versions.length === 0 ? "Add at least one version." : undefined)}
                    >
                        <Textarea
                            id="draft-versions"
                            value={versionText}
                            onChange={(event) => setVersionText(event.target.value)}
                            rows={Math.min(Math.max(versions.length, 2), 6)}
                            className="min-h-0 resize-none text-[13px] leading-5 md:text-[13px]"
                            aria-invalid={!!errorFor("versions") || versions.length === 0}
                        />
                    </FormField>
                    {start.logs && (
                        <FormField
                            label={<span className="leading-5">Logs</span>}
                            htmlFor="draft-logs"
                            help={
                                <span className="block leading-5">
                                    {trimmedLogs
                                        ? `${logLines} of up to 100 lines, already redacted. The issue gets them in a collapsed block${start.log_attachment_id ? " plus a panel link to the full redacted log" : ""}.`
                                        : "No log lines go on the issue."}
                                </span>
                            }
                            error={errorFor("logs") ?? (tooManyLines ? `Cut it to 100 lines. It has ${logLines}.` : undefined)}
                        >
                            <Textarea
                                id="draft-logs"
                                value={logs}
                                onChange={(event) => setLogs(event.target.value)}
                                spellCheck={false}
                                wrap="off"
                                rows={Math.min(Math.max(logLines, 3), 12)}
                                className="min-h-0 resize-y rounded bg-muted px-2.5 py-2 font-mono text-[11.5px] leading-[17px] md:text-[11.5px]"
                                aria-invalid={!!errorFor("logs") || tooManyLines}
                            />
                        </FormField>
                    )}
                </div>
                <div className="flex min-w-0 flex-col gap-3">
                    <FormField
                        label={optional("Likely problem areas")}
                        htmlFor="draft-areas"
                        help={<span className="block leading-5">As rough as you like: a feature, a class or a mixin. Leave it empty if you're not sure.</span>}
                        error={errorFor("problem_areas")}
                    >
                        <Textarea
                            id="draft-areas"
                            value={areas}
                            onChange={(event) => setAreas(event.target.value)}
                            className="min-h-0 resize-none text-[13px] leading-5 md:text-[13px]"
                            aria-invalid={!!errorFor("problem_areas")}
                        />
                    </FormField>
                    {ticketNumber !== undefined && (
                        <FormField label={<span className="leading-5">Ticket</span>}>
                            {ticketId ? (
                                <Link to="/support/tickets/$ticketId" params={{ ticketId }} className="flex items-center gap-1.5 text-[13px] hover:underline">
                                    <LifeBuoy className="size-3.5" />
                                    Support ticket #{ticketNumber}
                                </Link>
                            ) : (
                                <span className="flex items-center gap-1.5 text-[13px]">
                                    <LifeBuoy className="size-3.5" />
                                    Support ticket #{ticketNumber}
                                </span>
                            )}
                        </FormField>
                    )}
                    <Panel>
                        <PanelHead
                            icon={<Search />}
                            title="Duplicate search"
                            right={typeof project?.open_issues === "number" ? <span className="text-xs text-muted-foreground">{project.open_issues} open issues</span> : undefined}
                        />
                        <div className="mt-2 flex flex-col gap-1.5">
                            {similar.map((candidate) => (
                                <div key={candidate.issue_id} className="flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-[13px] leading-[18px]">
                                    <div className="min-w-0 flex-1">
                                        <div className="text-sm leading-5 font-medium">
                                            #{candidate.number} {candidate.title}
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                            {[
                                                candidate.state === "open" || !candidate.state ? "Open" : candidate.state,
                                                typeof candidate.ticket_count === "number"
                                                    ? `${candidate.ticket_count} linked ${candidate.ticket_count === 1 ? "ticket" : "tickets"}`
                                                    : null,
                                                candidate.note,
                                            ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </div>
                                    </div>
                                    {canFile && (
                                        <Button
                                            size="xs"
                                            variant="outline"
                                            disabled={link.isPending || busy !== null}
                                            onClick={() =>
                                                link.mutate(candidate, {
                                                    onSuccess: () => {
                                                        toast.success(`Linked to #${candidate.number}.`);
                                                        onClose();
                                                    },
                                                })
                                            }
                                        >
                                            {link.isPending ? <Spinner /> : <Link2 />}
                                            Link instead
                                        </Button>
                                    )}
                                </div>
                            ))}
                            <span className="text-xs text-muted-foreground">
                                {similar.length > 0 ? "No other close matches." : "No close matches in the repo's open issues."}
                            </span>
                            <ErrorNote error={link.error} />
                        </div>
                    </Panel>
                    <Panel>
                        <PanelHead icon={<ShieldCheck />} title="Before it goes public" />
                        <div className="mt-2 flex flex-col gap-1.5 text-[13px] leading-[18px]">
                            <span className="flex items-center gap-2">
                                <Check className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                No player names, Discord IDs, UUIDs or IPs
                            </span>
                            {logs && (
                                <span className="flex items-center gap-2">
                                    <Check className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                    {redacted === 0
                                        ? "Nothing needed redacting in the log lines"
                                        : `${redacted} server ${redacted === 1 ? "address" : "addresses"} redacted in the log lines`}
                                </span>
                            )}
                            <span className="flex items-center gap-2">
                                <Image className="size-3.5 shrink-0" />
                                No screenshots. Add one on GitHub after checking it.
                            </span>
                        </div>
                    </Panel>
                    {capped && project && (
                        <Notice
                            tone="info"
                            icon={<Hourglass />}
                            title={`${project.name} is at today's cap`}
                            description="Filing by hand doesn't count toward it."
                        />
                    )}
                </div>
            </div>
            {outcome && <UnrecordedNote outcome={outcome} issue={issue} />}
            {!outcome && <ErrorNote error={error} />}
        </InsetSheet>
    );
}
