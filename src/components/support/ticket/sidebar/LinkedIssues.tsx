import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CircleCheck, CircleDot, CircleSlash, Copy, FileText, Github, Link2, Plus, Trash2, Unlink } from "lucide-react";
import { toast } from "sonner";
import { BandChip } from "@/components/issues/parts";
import { useIssueAccess, useIssueByRef } from "@/lib/issues-api";
import { SupportError, supportRequest, ticketPath } from "@/lib/support/api";
import type { Issue, IssueState, LinkedIssue } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { ISSUE_INVALIDATE } from "@/components/support/issues/data";
import { useTicket } from "@/components/support/ticket/context";
import { Block, Hint, useAction, useCanWrite, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { ItemRow, RING, useTrackSidebarDialog } from "@/components/support/ticket/sidebar/ui";

const STATES: Record<IssueState, { label: string; className: string; icon: typeof CircleDot }> = {
    draft: { label: "Draft", className: "text-amber-600 dark:text-amber-400", icon: FileText },
    open: { label: "Open", className: "text-emerald-600 dark:text-emerald-400", icon: CircleDot },
    closed_completed: { label: "Closed as completed", className: "text-violet-600 dark:text-violet-400", icon: CircleCheck },
    closed_not_planned: { label: "Closed as not planned", className: "text-muted-foreground", icon: CircleSlash },
    closed_duplicate: { label: "Closed as duplicate", className: "text-muted-foreground", icon: Copy },
};

function prNumber(url: string): string | null {
    const match = url.match(/\/pull\/(\d+)/);
    return match ? `#${match[1]}` : null;
}

type IssueExtras = LinkedIssue & { fixed_in_version?: string | null; ticket_count?: number | null };

function IssueRow({
    issue,
    withTitle,
    onUnlink,
    unlinking,
    disabled,
}: {
    issue: IssueExtras;
    withTitle: boolean;
    onUnlink?: () => void;
    unlinking?: boolean;
    disabled?: boolean;
}) {
    const access = useIssueAccess();
    const byRef = useIssueByRef(access.any && !issue.gone_at ? issue.repo : null, access.any && !issue.gone_at ? issue.number : null);
    const hidden = byRef.error instanceof SupportError && (byRef.error.status === 403 || byRef.error.status === 404);
    const tracked = hidden ? undefined : byRef.data;
    const state = STATES[issue.state] ?? STATES.open;
    const StateIcon = issue.gone_at ? Trash2 : state.icon;
    const ref = issue.number ? `${issue.repo} #${issue.number}` : issue.repo;
    const name = withTitle && issue.title ? `${ref} · ${issue.title}` : ref;

    const parts: string[] = [];
    if (issue.gone_at) parts.push(issue.gone_reason === "transferred_out" ? "Moved out of Polyfrost" : "Deleted on GitHub");
    else {
        parts.push(state.label);
        if (issue.pr_url) parts.push(`PR ${prNumber(issue.pr_url) ?? ""} ${issue.pr_state ?? "open"}`.replace(/\s+/g, " ").trim());
        if (issue.fixed_in_version) parts.push(`fixed in ${issue.fixed_in_version}`);
        if (typeof issue.ticket_count === "number" && issue.ticket_count > 1) parts.push(`${issue.ticket_count} tickets`);
    }

    const title =
        issue.url && !issue.gone_at ? (
            <a href={issue.url} target="_blank" rel="noreferrer" className="hover:underline" title={issue.title}>
                {name}
            </a>
        ) : issue.state === "draft" ? (
            <Link to="/issues" search={{ view: "drafts" }} className="hover:underline" title={issue.title}>
                {name}
            </Link>
        ) : (
            <span title={issue.title}>{name}</span>
        );

    const chip = tracked ? (
        <Link to="/issues" search={{ issue: tracked.id }} className="shrink-0" title="Open in Issues">
            <BandChip band={tracked.band} pinned={tracked.pinned} manual={tracked.manual_band !== null} />
        </Link>
    ) : null;

    const row = (
        <ItemRow
            icon={<StateIcon className={issue.gone_at ? "text-destructive" : state.className} />}
            title={
                chip ? (
                    <span className="flex min-w-0 items-center gap-1.5">
                        <span className="min-w-0 truncate">{title}</span>
                        {chip}
                    </span>
                ) : (
                    title
                )
            }
            sub={parts.join(" · ")}
            className="flex-1"
        />
    );
    if (!onUnlink) return row;

    return (
        <div className="flex min-w-0 items-start gap-1">
            {row}
            <Button
                size="icon-xs"
                variant="ghost"
                className="-my-0.5 shrink-0 text-muted-foreground"
                disabled={disabled}
                onClick={onUnlink}
                aria-label={`Unlink ${issue.repo}${issue.number ? ` #${issue.number}` : ""}`}
                title="Unlink from this ticket"
            >
                {unlinking ? <Spinner /> : <Unlink />}
            </Button>
        </div>
    );
}

export function LinkedIssues() {
    const { ticket } = useTicket();
    const canWrite = useCanWrite();
    const action = useAction();
    const [adding, setAdding] = useState(false);
    const issues = ticket.issues ?? [];
    if (issues.length === 0 && !canWrite) return null;

    const unlink = async (issue: LinkedIssue) => {
        const name = issue.number ? `${issue.repo} #${issue.number}` : issue.repo;
        const result = await action.run(
            `unlink:${issue.id}`,
            (session) => supportRequest(session, "DELETE", `/admin/support/issues/${issue.id}/tickets/${ticket.id}`),
            ISSUE_INVALIDATE,
        );
        if (result.ok) toast.success(`Unlinked ${name}. The ticket's status didn't change.`);
    };

    return (
        <Block
            title="Linked issues"
            actions={
                canWrite ? (
                    <Button
                        size="icon-xs"
                        variant="ghost"
                        className={cn(adding && RING)}
                        onClick={() => setAdding(true)}
                        aria-label="Link a GitHub issue"
                        title="Link a GitHub issue"
                    >
                        <Plus />
                    </Button>
                ) : undefined
            }
        >
            {issues.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                    {issues.map((issue) => (
                        <IssueRow
                            key={issue.id}
                            issue={issue}
                            withTitle={ticket.view !== "full"}
                            onUnlink={canWrite ? () => void unlink(issue) : undefined}
                            unlinking={action.busy === `unlink:${issue.id}`}
                            disabled={action.busy !== null}
                        />
                    ))}
                </div>
            ) : (
                <Hint>None yet.</Hint>
            )}
            <ErrorNote error={action.error} />
            {canWrite && <LinkIssueDialog open={adding} onOpenChange={setAdding} />}
        </Block>
    );
}

const GITHUB_URL = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)/i;
const REPO_AND_NUMBER = /^([\w.-]+\/[\w.-]+)(?:\s*#\s*|\s+)(\d+)$/;
const REPO = /^[\w.-]+\/[\w.-]+$/;

function parseIssue(text: string): { repo: string; number: string } | null {
    const value = text.trim();
    const match = GITHUB_URL.exec(value) ?? REPO_AND_NUMBER.exec(value);
    return match ? { repo: match[1], number: match[2] } : null;
}

function linkError(error: unknown): unknown {
    if (!(error instanceof SupportError)) return error;
    if (error.status === 502) return new Error("GitHub couldn't be reached. Try again in a bit.");
    if (error.code === "issue_gone") return new Error("GitHub has no issue with that number in this repo, or it was deleted or moved out of Polyfrost.");
    if (error.code === "github_not_configured") return new Error("The GitHub app isn't set up, so issues that support hasn't seen yet can't be linked.");
    return error;
}

function LinkIssueDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket } = useTicket();
    const action = useAction();
    const projects = useProjects();
    useTrackSidebarDialog(open);

    const primary = projects.data?.find((project) => project.id === ticket.project_ids[0]);
    const repos = [...new Set((projects.data ?? []).map((project) => project.github_repo).filter((value): value is string => !!value))];
    const [repo, setRepo] = useState<string | null>(null);
    const [number, setNumber] = useState("");
    const repoValue = repo ?? primary?.github_repo ?? "";
    const listId = `link-issue-repos-${ticket.id}`;

    const close = (next: boolean) => {
        if (!next) {
            setRepo(null);
            setNumber("");
            action.setError(null);
        }
        onOpenChange(next);
    };

    const pasteInto = (text: string, set: (value: string) => void) => {
        const parsed = parseIssue(text);
        if (parsed) {
            setRepo(parsed.repo);
            setNumber(parsed.number);
        } else {
            set(text);
        }
    };

    const trimmedRepo = repoValue.trim();
    const issueNumber = Number(number.trim());
    const repoValid = REPO.test(trimmedRepo);
    const numberValid = /^\d+$/.test(number.trim()) && issueNumber > 0;
    const already = (ticket.issues ?? []).some((issue) => issue.number === issueNumber && issue.repo.toLowerCase() === trimmedRepo.toLowerCase());

    const submit = async () => {
        if (!repoValid || !numberValid || already) return;
        const result = await action.run(
            "link",
            (session) => supportRequest<Issue>(session, "POST", ticketPath(ticket.id, "/issue-link"), { repo: trimmedRepo, number: issueNumber }),
            ISSUE_INVALIDATE,
        );
        if (result.ok) {
            toast.success(`Linked ${result.value?.repo ?? trimmedRepo} #${result.value?.number ?? issueNumber}.`);
            close(false);
        } else {
            action.setError(linkError(result.error));
        }
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={close}
            width={420}
            scrim="none"
            align="start"
            offset={160}
            top={56}
            title="Link a GitHub issue"
            description="Use this for an issue that's already on GitHub. If it's open, the ticket resolves as Bug filed. If it's a closed issue with a fixed version, the ticket gets a release watch."
            footer={
                <>
                    <Button variant="outline" onClick={() => close(false)}>
                        Cancel
                    </Button>
                    <Button onClick={() => void submit()} disabled={!repoValid || !numberValid || already || action.busy !== null}>
                        {action.busy === "link" ? <Spinner /> : <Link2 />}
                        Link issue
                    </Button>
                </>
            }
        >
            <form
                className="flex items-start gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    void submit();
                }}
            >
                <FormField label="Repository" htmlFor="link-issue-repo" className="flex-1" help="Paste a GitHub link to fill both.">
                    <div className="relative">
                        <Github className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            id="link-issue-repo"
                            list={listId}
                            value={repoValue}
                            onChange={(event) => pasteInto(event.target.value, setRepo)}
                            placeholder="Polyfrost/Polydium"
                            className="pl-8"
                            autoComplete="off"
                            spellCheck={false}
                        />
                        <datalist id={listId}>
                            {repos.map((value) => (
                                <option key={value} value={value} />
                            ))}
                        </datalist>
                    </div>
                </FormField>
                <FormField label="Issue" htmlFor="link-issue-number" className="w-24 shrink-0" error={already ? "Already linked." : undefined}>
                    <Input
                        id="link-issue-number"
                        inputMode="numeric"
                        value={number}
                        onChange={(event) => pasteInto(event.target.value, setNumber)}
                        placeholder="212"
                        autoComplete="off"
                    />
                </FormField>
                <button type="submit" hidden />
            </form>
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
