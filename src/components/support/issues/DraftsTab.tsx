import { useState } from "react";
import { CircleDot, Copy, FileText, Github, Link2, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SupportError, errorText, supportRequest, useSupportMutation } from "@/lib/support/api";
import type { SupportAccess } from "@/lib/support/access";
import type { Project } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { ErrorNote, InsetDialog, QueryState, Spinner } from "@/components/support/shared";
import { DraftEditor } from "@/components/support/issues/DraftEditor";
import {
    ISSUE_INVALIDATE,
    findProject,
    personalDataError,
    unrecorded,
    useGithubDown,
    useIssues,
    type FieldError,
    type IssueRow,
    type SimilarIssue,
    type Unrecorded,
} from "@/components/support/issues/data";
import { AskRow, CountPill, GithubDownNotice, Panel, PanelHead, ReasonChip, UnrecordedNote } from "@/components/support/issues/parts";
import { PhoneRow } from "@/components/support/tools/mobile";

export function useLinkInstead(issue: IssueRow) {
    return useSupportMutation<SimilarIssue>(
        async (session, target) => {
            const ticketIds = issue.ticket_ids ?? [];
            let moved = 0;
            try {
                for (const ticketId of ticketIds) {
                    await supportRequest(session, "POST", `/admin/support/issues/${target.issue_id}/tickets/${ticketId}`);
                    await supportRequest(session, "DELETE", `/admin/support/issues/${issue.id}/tickets/${ticketId}`).catch((caught) => {
                        if (!(caught instanceof SupportError && caught.status === 404)) throw caught;
                    });
                    moved += 1;
                }
                await supportRequest(session, "DELETE", `/admin/support/issues/${issue.id}`);
            } catch (caught) {
                if (moved === 0) throw caught;
                if (moved === ticketIds.length) {
                    throw new Error(`Every ticket is linked to #${target.number}, but the draft couldn't be removed. ${errorText(caught)} Discard it to finish.`);
                }
                throw new Error(`Linked ${moved} of ${ticketIds.length} tickets to #${target.number}, then it stopped. ${errorText(caught)} Try again to move the rest.`);
            }
        },
        ISSUE_INVALIDATE,
    );
}

export function DraftsCard({
    access,
    projects,
    project,
    match,
    className,
}: {
    access: SupportAccess;
    projects: Project[] | undefined;
    project: string | null;
    match?: (issue: IssueRow) => boolean;
    className?: string;
}) {
    const drafts = useIssues({ state: "draft", project: project ?? undefined });
    const paused = !!useGithubDown();
    const [editing, setEditing] = useState<{ issue: IssueRow; error: FieldError | null } | null>(null);
    const [discarding, setDiscarding] = useState<IssueRow | null>(null);
    const list = draftList(drafts.data, match);

    return (
        <Panel className={className}>
            <PanelHead icon={<FileText />} title="Drafts" right={drafts.data ? <CountPill count={list.length} /> : undefined} />
            <p className="mt-1 text-xs text-muted-foreground">
                Saved instead of filed. {access.manage ? "Staff file, edit or discard them." : "Staff with Manage support file, edit or discard them."}
            </p>
            <div className="-mx-4 mt-2 -mb-4">
                <QueryState query={drafts} what="Issue drafts" isEmpty={list.length === 0} empty="No drafts waiting. Every issue got filed.">
                    <ul className="flex flex-col">
                        {list.map((issue) => (
                            <DraftRow
                                key={issue.id}
                                issue={issue}
                                project={findProject(projects, issue.project_id)}
                                canFile={access.manage}
                                paused={paused}
                                onEdit={(error) => setEditing({ issue, error })}
                                onDiscard={() => setDiscarding(issue)}
                            />
                        ))}
                    </ul>
                </QueryState>
            </div>
            <DraftEditor
                issue={editing?.issue ?? null}
                project={findProject(projects, editing?.issue.project_id)}
                initialError={editing?.error ?? null}
                canFile={access.manage}
                onClose={() => setEditing(null)}
                onDiscard={(issue) => {
                    setEditing(null);
                    setDiscarding(issue);
                }}
            />
            <DiscardDialog issue={discarding} onClose={() => setDiscarding(null)} />
        </Panel>
    );
}

function draftList(rows: IssueRow[] | undefined, match?: (issue: IssueRow) => boolean): IssueRow[] {
    return (rows ?? [])
        .filter((issue) => issue.state === "draft" && (!match || match(issue)))
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function PhoneDrafts({
    access,
    projects,
    match,
}: {
    access: SupportAccess;
    projects: Project[] | undefined;
    match?: (issue: IssueRow) => boolean;
}) {
    const drafts = useIssues({ state: "draft", project: undefined });
    const github = useGithubDown();
    const [editing, setEditing] = useState<IssueRow | null>(null);
    const [discarding, setDiscarding] = useState<IssueRow | null>(null);
    const list = draftList(drafts.data, match);

    return (
        <>
            {github && <GithubDownNotice health={github} className="m-3" />}
            <QueryState query={drafts} what="Issue drafts" isEmpty={list.length === 0} empty="No drafts waiting. Every issue got filed.">
                <ul className="flex flex-col">
                    {list.map((issue) => {
                        const project = findProject(projects, issue.project_id);
                        const duplicate = issue.possible_duplicate ?? null;
                        const numbers = (issue.ticket_numbers ?? []).map((number) => `#${number}`).join(", ");
                        return (
                            <PhoneRow
                                key={issue.id}
                                onClick={() => setEditing(issue)}
                                lead={<CircleDot className="mt-px size-4 shrink-0 text-muted-foreground" />}
                            >
                                <span className="font-medium break-words">{issue.title}</span>
                                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                    {project?.name ?? issue.repo}
                                    {numbers && ` · ${numbers}`}
                                    <ReasonChip issue={issue} project={project} />
                                </span>
                                {duplicate && !github && <span className="text-xs text-amber-700 dark:text-amber-400">Possible duplicate: #{duplicate.number}</span>}
                            </PhoneRow>
                        );
                    })}
                </ul>
            </QueryState>
            <DraftEditor
                issue={editing}
                project={findProject(projects, editing?.project_id)}
                initialError={null}
                canFile={access.manage}
                onClose={() => setEditing(null)}
                onDiscard={(issue) => {
                    setEditing(null);
                    setDiscarding(issue);
                }}
            />
            <DiscardDialog issue={discarding} onClose={() => setDiscarding(null)} />
        </>
    );
}

function DraftRow({
    issue,
    project,
    canFile,
    paused,
    onEdit,
    onDiscard,
}: {
    issue: IssueRow;
    project: Project | undefined;
    canFile: boolean;
    paused: boolean;
    onEdit: (error: FieldError | null) => void;
    onDiscard: () => void;
}) {
    const [outcome, setOutcome] = useState<Unrecorded | null>(null);
    const file = useSupportMutation<void, IssueRow>(
        (session) => supportRequest<IssueRow>(session, "POST", `/admin/support/issues/${issue.id}/file`),
        ISSUE_INVALIDATE,
    );
    const link = useLinkInstead(issue);
    const duplicate = issue.possible_duplicate ?? null;
    const busy = file.isPending || link.isPending;

    const submit = () => {
        setOutcome(null);
        file.mutate(undefined, {
            onSuccess: (filed) => {
                toast.success(filed?.number ? `Filed ${filed.repo} #${filed.number}. Its tickets are resolved as Bug filed.` : "Issue filed.");
            },
            onError: (caught) => {
                const personal = personalDataError(caught);
                if (personal) {
                    file.reset();
                    onEdit(personal);
                    return;
                }
                const filed = unrecorded(caught);
                if (filed) setOutcome(filed);
            },
        });
    };

    const numbers = issue.ticket_numbers ?? [];
    const names = issue.contact_names ?? [];
    const tickets = numbers.map((number, index) => `#${number}${names[index] ? ` ${names[index]}` : ""}`).join(", ");

    const actions = !canFile || paused ? (
        <>
            <Button size="sm" variant="outline" onClick={() => onEdit(null)}>
                Edit
            </Button>
            <Button size="sm" disabled>
                File
            </Button>
        </>
    ) : (
        <>
            <Button size="icon-sm" variant="ghost" aria-label="Discard draft" onClick={onDiscard} disabled={busy}>
                <Trash2 />
            </Button>
            {duplicate ? (
                <>
                    <Button size="sm" variant="outline" onClick={submit} disabled={busy}>
                        {file.isPending && <Spinner />}
                        File anyway
                    </Button>
                    <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                            link.mutate(duplicate, { onSuccess: () => toast.success(`Linked to #${duplicate.number}.`) })
                        }
                    >
                        {link.isPending ? <Spinner /> : <Link2 />}
                        Link instead
                    </Button>
                </>
            ) : (
                <>
                    <Button size="sm" variant="outline" onClick={() => onEdit(null)} disabled={busy}>
                        Edit
                    </Button>
                    <Button size="sm" onClick={submit} disabled={busy}>
                        {file.isPending ? <Spinner /> : <Github />}
                        File
                    </Button>
                </>
            )}
        </>
    );

    return (
        <AskRow
            icon={<CircleDot />}
            onOpen={() => onEdit(null)}
            title={<span className="break-words">{issue.title}</span>}
            meta={
                <span className="flex flex-wrap items-center gap-1.5">
                    {project?.name ?? issue.repo}
                    {tickets && ` · ${tickets}`}
                    <ReasonChip issue={issue} project={project} />
                </span>
            }
            extra={
                <>
                    {!paused && (
                        <span className={cn("flex min-w-0 items-center gap-2 text-xs", duplicate ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
                            {duplicate ? <Copy className="size-3 shrink-0" /> : <Search className="size-3 shrink-0" />}
                            <span className="truncate">
                                {duplicate ? `Possible duplicate: #${duplicate.number} ${duplicate.title}` : "No duplicate in the repo's open issues"}
                            </span>
                        </span>
                    )}
                    {outcome ? <UnrecordedNote outcome={outcome} issue={issue} /> : <ErrorNote error={file.error ?? link.error} />}
                </>
            }
            actions={actions}
        />
    );
}

function DiscardDialog({ issue, onClose }: { issue: IssueRow | null; onClose: () => void }) {
    const discard = useSupportMutation<string>(
        (session, id) => supportRequest(session, "DELETE", `/admin/support/issues/${id}`),
        ISSUE_INVALIDATE,
    );
    const close = () => {
        discard.reset();
        onClose();
    };

    return (
        <InsetDialog
            open={issue !== null}
            onOpenChange={(open) => !open && close()}
            width={420}
            title="Discard this draft?"
            description="Its tickets go back to Up for grabs with a note, so a person decides what happens next. If Frost has a draft waiting that puts one of them on hold, that draft can't be sent after this."
            footer={
                <>
                    <Button size="sm" variant="outline" onClick={close}>
                        Keep it
                    </Button>
                    <Button
                        size="sm"
                        variant="destructive"
                        disabled={!issue || discard.isPending}
                        onClick={() => {
                            if (!issue) return;
                            discard.mutate(issue.id, {
                                onSuccess: () => {
                                    toast.success("Draft discarded. Its tickets are up for grabs.");
                                    close();
                                },
                            });
                        }}
                    >
                        {discard.isPending ? <Spinner /> : <Trash2 />}
                        Discard
                    </Button>
                </>
            }
        >
            {issue && <p className="text-sm font-medium break-words">{issue.title}</p>}
            <ErrorNote error={discard.error} />
        </InsetDialog>
    );
}
