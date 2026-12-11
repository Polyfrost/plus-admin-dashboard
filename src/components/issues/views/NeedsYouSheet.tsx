import { useState, type ReactNode } from "react";
import { Check, ExternalLink, Rocket } from "lucide-react";
import { toast } from "sonner";
import { SupportError, projectsOf, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { ago, day } from "@/lib/support/format";
import type { Project } from "@/lib/support/types";
import { useIssueAccess, useIssueByRef, type IssueRow as TrackerIssue } from "@/lib/issues-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote, InsetSheet, Spinner, Tag } from "@/components/support/shared";
import { FormField, ModField } from "@/components/support/ticket/sidebar/fields";
import {
    AgeTag,
    NEEDS_YOU_TITLES,
    SCAN_DATA_TEXT,
    ScanDataDetails,
    purgeText,
    sheetNote,
    useFixedVersion,
    useNeedsYouDone,
    versionHelp,
} from "@/components/support/issues/NeedsYouTab";
import { ISSUE_INVALIDATE, ticketCount, type DuplicateTarget, type NeedsYouRow } from "@/components/support/issues/data";
import { REPO_PATTERN } from "@/components/support/settings/projects/sources";
import { AiSummaryTag, BandChip, issueRef } from "@/components/issues/parts";

export interface NeedsYouSheetProps {
    item: NeedsYouRow;
    issue: TrackerIssue | undefined;
    project: Project | undefined;
    admin: boolean;
    onClose: () => void;
    onOpenIssue?: (id: string) => void;
}

export function NeedsYouSheet(props: NeedsYouSheetProps) {
    if (props.item.kind === "fixed_version") return <FixedSheet {...props} />;
    if (props.item.kind === "duplicate_of") return <DuplicateSheet {...props} />;
    return <DoneSheet {...props} />;
}

function subjectLine({ item, issue, project }: NeedsYouSheetProps): string | undefined {
    if (issue) return `${issueRef(issue)} · ${issue.project?.name ?? project?.name ?? issue.repo}`;
    if (item.issue) return project?.name ?? "Support issue";
    return undefined;
}

function Frame({
    props,
    footer,
    children,
}: {
    props: NeedsYouSheetProps;
    footer: ReactNode;
    children: ReactNode;
}) {
    return (
        <InsetSheet
            open
            onOpenChange={(open) => !open && props.onClose()}
            width={480}
            title={NEEDS_YOU_TITLES[props.item.kind]}
            description={subjectLine(props)}
            footer={footer}
        >
            <Subject {...props} />
            <Facts item={props.item} />
            {children}
        </InsetSheet>
    );
}

function Subject({ item, issue, project, onOpenIssue }: NeedsYouSheetProps) {
    if (issue) {
        return (
            <div className="rounded-[10px] border px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <BandChip band={issue.band} pinned={issue.pinned} manual={!!issue.manual_band} />
                    <span className="font-medium text-foreground">{issueRef(issue)}</span>
                    <span>{issue.state === "open" ? "Open" : "Closed"}</span>
                </div>
                <div className="mt-1.5 text-sm leading-5 font-medium break-words">{issue.title}</div>
                {issue.summary && (
                    <div className="mt-0.5 text-[13px] leading-[18px] break-words text-muted-foreground">
                        <AiSummaryTag className="mr-1.5 align-text-bottom" />
                        {issue.summary}
                    </div>
                )}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {onOpenIssue && (
                        <Button size="xs" variant="outline" onClick={() => onOpenIssue(issue.id)}>
                            Open issue
                        </Button>
                    )}
                    <Button size="xs" variant="ghost" asChild>
                        <a href={issue.url} target="_blank" rel="noopener noreferrer nofollow">
                            Open on GitHub
                            <ExternalLink />
                        </a>
                    </Button>
                </div>
            </div>
        );
    }
    if (!item.issue) return null;
    return (
        <div className="rounded-[10px] border px-3 py-2.5">
            <div className="text-xs text-muted-foreground">{project?.name ?? "No project"}</div>
            <div className="mt-1 text-sm leading-5 font-medium break-words">{item.issue.title}</div>
        </div>
    );
}

function Facts({ item }: { item: NeedsYouRow }) {
    const count = ticketCount(item.issue);
    const closed = item.issue?.closed_at;
    const privacy = item.kind === "github_purge" || item.kind === "scan_data_removal";
    return (
        <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px] leading-[18px]">
            <dt className="text-muted-foreground">Asked</dt>
            <dd className="flex flex-wrap items-center gap-1.5">
                {privacy ? `${ago(item.asked_at)}, after a privacy deletion` : ago(item.asked_at)}
                <AgeTag item={item} />
            </dd>
            {closed && !privacy && (
                <>
                    <dt className="text-muted-foreground">{item.kind === "duplicate_of" ? "Closed as a duplicate" : "Closed"}</dt>
                    <dd>{day(closed)}</dd>
                </>
            )}
            {count !== null && !privacy && (
                <>
                    <dt className="text-muted-foreground">Linked tickets</dt>
                    <dd className="tabular-nums">{count}</dd>
                </>
            )}
        </dl>
    );
}

function FixedSheet(props: NeedsYouSheetProps) {
    const { item, project, onClose } = props;
    const fix = useFixedVersion(item, project);
    return (
        <Frame
            props={props}
            footer={
                <>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <span className="ml-auto" />
                    {fix.showShipped ? (
                        <Button disabled={!fix.canShip} onClick={() => fix.submitShipped(onClose)}>
                            {fix.shipping ? <Spinner /> : <Rocket />}
                            Shipped now
                        </Button>
                    ) : (
                        <Button disabled={!fix.canConfirm} onClick={() => fix.submitConfirm(onClose)}>
                            {fix.confirming ? <Spinner /> : <Check />}
                            {fix.running ? "Confirm version" : "Confirm"}
                        </Button>
                    )}
                </>
            }
        >
            <FormField label="Version" htmlFor={`ny-version-${item.id}`} help={versionHelp(project, item)}>
                <Input
                    id={`ny-version-${item.id}`}
                    value={fix.running ?? fix.version}
                    readOnly={!!fix.running}
                    onChange={(event) => fix.setVersion(event.target.value)}
                    placeholder="1.4.32"
                />
            </FormField>
            {fix.bundles && <ModField id={`ny-mod-${item.id}`} project={project} value={fix.mod} onChange={fix.setMod} />}
            {!fix.showShipped && <p className="text-xs leading-4 text-muted-foreground">{sheetNote(project, fix.trimmed)}</p>}
            <ErrorNote error={fix.error} />
        </Frame>
    );
}

function DuplicateSheet(props: NeedsYouSheetProps) {
    const { item, issue, onClose } = props;
    const startRepo = issue?.repo ?? item.issue?.repo ?? "";
    const [repo, setRepo] = useState(startRepo);
    const [text, setText] = useState("");
    const [tried, setTried] = useState(false);
    const projects = useSupportQuery<Project[]>(["projects"], "/admin/support/projects", { staleTime: 5 * 60_000, select: projectsOf });
    const repos = [...new Set([startRepo, ...(projects.data ?? []).map((row) => row.github_repo)].filter((name): name is string => !!name))].sort();
    const repoText = repo.trim();
    const repoValid = REPO_PATTERN.test(repoText);
    const number = Number(text.trim().replace(/^#/, ""));
    const numberValid = /^#?\d+$/.test(text.trim()) && Number.isSafeInteger(number) && number > 0;
    const target: DuplicateTarget | null = repoValid && numberValid ? { repo: repoText, number } : null;
    const canPreview = useIssueAccess().any;
    const lookup = canPreview ? target : null;
    const preview = useIssueByRef(lookup?.repo ?? null, lookup?.number ?? null);
    const same =
        !!target && !!item.issue && target.repo.toLowerCase() === item.issue.repo.toLowerCase() && target.number === item.issue.number;
    const move = useSupportMutation<DuplicateTarget>(
        (session, value) => supportRequest(session, "PUT", `/admin/support/issues/${item.issue_id}`, { duplicate_of: value }),
        ISSUE_INVALIDATE,
    );
    const submit = () => {
        setTried(true);
        if (!target || same) return;
        move.mutate(target, {
            onSuccess: () => {
                toast.success(`Moved the tickets to ${target.repo.split("/").pop()}#${target.number}.`);
                onClose();
            },
        });
    };

    return (
        <Frame
            props={props}
            footer={
                <>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <span className="ml-auto" />
                    <Button disabled={!item.issue_id || move.isPending} onClick={submit}>
                        {move.isPending ? <Spinner /> : <Check />}
                        Move tickets
                    </Button>
                </>
            }
        >
            <p className="text-[13px] leading-[18px]">GitHub didn't say which issue this one duplicates. Pick it, and the linked tickets move there with no player message.</p>
            <form
                className="grid grid-cols-[minmax(0,1fr)_110px] gap-2.5"
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <FormField label="Repo" htmlFor={`ny-repo-${item.id}`}>
                    <Input
                        id={`ny-repo-${item.id}`}
                        list={`ny-repos-${item.id}`}
                        value={repo}
                        placeholder="Polyfrost/Polydium"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={tried && !repoValid}
                        onChange={(event) => {
                            setRepo(event.target.value);
                            setTried(false);
                        }}
                    />
                    <datalist id={`ny-repos-${item.id}`}>
                        {repos.map((name) => (
                            <option key={name} value={name} />
                        ))}
                    </datalist>
                </FormField>
                <FormField label="Issue" htmlFor={`ny-number-${item.id}`}>
                    <Input
                        id={`ny-number-${item.id}`}
                        inputMode="numeric"
                        value={text}
                        placeholder="#201"
                        aria-invalid={tried && (!numberValid || same)}
                        onChange={(event) => {
                            setText(event.target.value);
                            setTried(false);
                        }}
                    />
                </FormField>
            </form>
            {tried && !repoValid && <p className="text-xs text-destructive">Enter the repo as owner/repo, like Polyfrost/Polydium.</p>}
            {tried && repoValid && !numberValid && <p className="text-xs text-destructive">Enter the issue number, like #201.</p>}
            {same && <p className="text-xs text-destructive">That's this issue. Pick the one it duplicates.</p>}
            {target && !same &&
                (canPreview ? (
                    <Preview query={preview} />
                ) : (
                    <p className="text-xs text-muted-foreground">Previews need the View issues permission. You can still move the tickets, and support checks it first.</p>
                ))}
            <ErrorNote error={move.error} />
        </Frame>
    );
}

function Preview({ query }: { query: ReturnType<typeof useIssueByRef> }) {
    if (query.isPending) return <p className="text-xs text-muted-foreground">Looking it up…</p>;
    const gone = query.error instanceof SupportError && (query.error.status === 403 || query.error.status === 404);
    const issue = gone ? undefined : query.data;
    if (!issue) {
        return <p className="text-xs text-muted-foreground">No issue you can see has that number. You can still move the tickets, and support checks it first.</p>;
    }
    return (
        <div className="flex items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-[13px] leading-[18px]">
            <BandChip band={issue.band} pinned={issue.pinned} manual={!!issue.manual_band} className="mt-px" />
            <div className="min-w-0 flex-1">
                <div className="text-sm leading-5 font-medium break-words">
                    {issueRef(issue)} {issue.title}
                </div>
                <div className="text-xs text-muted-foreground">
                    {[issue.state === "open" ? "Open" : "Closed", issue.project?.name, `${issue.players_affected} ${issue.players_affected === 1 ? "player" : "players"}`]
                        .filter(Boolean)
                        .join(" · ")}
                </div>
            </div>
        </div>
    );
}

function DoneSheet(props: NeedsYouSheetProps) {
    const { item, admin, onClose } = props;
    const done = useNeedsYouDone(item.id);
    const purge = item.kind === "github_purge";
    return (
        <Frame
            props={props}
            footer={
                <>
                    <Button variant="outline" onClick={onClose}>
                        {admin ? "Cancel" : "Close"}
                    </Button>
                    <span className="ml-auto" />
                    {admin ? (
                        <Button
                            disabled={done.isPending}
                            onClick={() =>
                                done.mutate(undefined, {
                                    onSuccess: () => {
                                        toast.success("Marked done.");
                                        onClose();
                                    },
                                })
                            }
                        >
                            {done.isPending ? <Spinner /> : <Check />}
                            Done
                        </Button>
                    ) : (
                        <Tag tone="gray" square>
                            Admins only
                        </Tag>
                    )}
                </>
            }
        >
            <p className="text-[13px] leading-[18px]">{purge ? purgeText(item) : SCAN_DATA_TEXT}</p>
            {!purge && <ScanDataDetails item={item} />}
            <ErrorNote error={done.error} />
        </Frame>
    );
}
