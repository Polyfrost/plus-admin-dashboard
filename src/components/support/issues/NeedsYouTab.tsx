import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Bell, Check, CheckCheck, CircleCheck, Clock, Copy, Eraser, ExternalLink, Github, Inbox, Rocket, Server, Siren } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess, type SupportAccess } from "@/lib/support/access";
import { ago, since } from "@/lib/support/format";
import type { Issue, Project } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState, ErrorNote, QueryState, Spinner, Tag } from "@/components/support/shared";
import { isBundles, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField, ModField } from "@/components/support/ticket/sidebar/fields";
import { maintains } from "@/components/support/test-builds/model";
import { AdaptiveDialog } from "@/components/support/tools/mobile";
import type { IncidentView } from "@/components/support/incidents/fields";
import { AskRow, CountPill, Panel, PanelHead } from "@/components/support/issues/parts";
import { PhoneRow, PhoneSheet } from "@/components/support/tools/mobile";
import {
    ISSUE_INVALIDATE,
    findProject,
    issueName,
    relDay,
    shortDay,
    ticketCount,
    useIssues,
    useNeedsYou,
    type DuplicateTarget,
    type IssueRow,
    type IssueUpdate,
    type NeedsYouRow,
    type ShippedBody,
} from "@/components/support/issues/data";

const DAY = 24 * 60 * 60_000;
const FEED_AFTER = 14 * DAY;
const KEEP_DONE = 14 * DAY;

type NeedsYouQuery = ReturnType<typeof useNeedsYou>;

export function NeedsYouTab({
    needsYou,
    access,
    projects,
}: {
    needsYou: NeedsYouQuery;
    access: SupportAccess;
    projects: Project[] | undefined;
}) {
    const items = [...(needsYou.data ?? [])].sort((a, b) => a.asked_at.localeCompare(b.asked_at)).reverse();
    const ordered = [...items.filter((item) => item.kind === "fixed_version"), ...items.filter((item) => item.kind !== "fixed_version")];
    const mine = (projects ?? []).filter((project) => access.userId !== null && project.maintainer_ids.includes(access.userId)).map((project) => project.name);
    const confirmed = useIssues({ state: "closed_completed" });
    const confirmedEmpty = !!confirmed.data && confirmedRows(confirmed.data).length === 0;

    const noAsks = !!needsYou.data && items.length === 0;
    const nothing = (
        <EmptyState
            icon={<CheckCheck />}
            title="Nothing needs you"
            description={`When an issue in ${mine.length === 1 ? mine[0] : "your projects"} closes as completed, you confirm the version here.`}
        />
    );

    if (noAsks && confirmedEmpty) return nothing;

    return (
        <div className={cn("grid items-start gap-4", !confirmedEmpty && "xl:grid-cols-[minmax(0,1fr)_460px]")}>
            {noAsks ? (
                nothing
            ) : (
                <Panel>
                    <PanelHead icon={<Inbox />} title="Waiting on you" right={needsYou.data ? <CountPill count={items.length} /> : undefined} />
                    <p className="mt-1 text-xs text-muted-foreground">Nothing goes to the linked tickets until a maintainer confirms the version.</p>
                    <div className="-mx-4 mt-2 -mb-4">
                        <QueryState query={needsYou} what="Needs you">
                            <ul className="flex flex-col">
                                {ordered.map((item) => (
                                    <ItemBody key={item.id} item={item} access={access} project={findProject(projects, item.project_id ?? item.issue?.project_id)} />
                                ))}
                            </ul>
                        </QueryState>
                    </div>
                </Panel>
            )}
            {!confirmedEmpty && <Confirmed issues={confirmed} />}
        </div>
    );
}

function confirmedRows(issues: IssueRow[]): IssueRow[] {
    const now = Date.now();
    return issues.filter(
        (issue) => issue.fixed_in_version && !issue.gone_at && (!issue.delivery?.done_at || now - new Date(issue.delivery.done_at).getTime() <= KEEP_DONE),
    );
}

function Confirmed({ issues }: { issues: ReturnType<typeof useIssues> }) {
    const rows = confirmedRows(issues.data ?? []);
    return (
        <Panel>
            <PanelHead icon={<Rocket />} title="Confirmed, waiting to reach players" />
            <div className="-mx-4 mt-2 -mb-4">
                <QueryState query={issues} what="Confirmed fixes" isEmpty={rows.length === 0} empty="No confirmed fixes on their way.">
                    <ul className="flex flex-col">
                        {rows.map((issue) => (
                            <ConfirmedRow key={issue.id} issue={issue} />
                        ))}
                    </ul>
                </QueryState>
            </div>
        </Panel>
    );
}

function ConfirmedRow({ issue }: { issue: IssueRow }) {
    const access = useSupportAccess();
    const projects = useProjects();
    const [changing, setChanging] = useState(false);
    const delivery = issue.delivery;
    const count = ticketCount(issue) ?? 0;
    const project = findProject(projects.data, issue.project_id);
    const settled = !!delivery?.done_at || (!!delivery?.released && delivery.told >= delivery.total);
    const canChange = !settled && (access.manage || (access.dev && maintains(project, access)));
    let status: { text: string; tone: string };
    let note: string;
    if (!delivery || !delivery.released) {
        status = { text: "Not released yet", tone: "text-muted-foreground" };
        const waiting = delivery?.total ?? count;
        note = `${waiting} ${waiting === 1 ? "ticket" : "tickets"} waiting`;
    } else if (delivery.told >= delivery.total) {
        status = { text: `${delivery.told} of ${delivery.total} told`, tone: "text-emerald-600 dark:text-emerald-400" };
        note = delivery.done_at ? `Done ${shortDay(delivery.done_at)}` : delivery.note ?? "";
    } else {
        status = { text: `${delivery.told} of ${delivery.total} told`, tone: "text-amber-700 dark:text-amber-400" };
        note = delivery.note ?? `${delivery.total - delivery.told} still waiting`;
    }
    return (
        <li className="border-t px-4 py-3">
            <div className="text-[13px] leading-[18px] font-medium">
                {issue.number ? `#${issue.number} ` : ""}
                {issue.title}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <Tag tone="gray" square>
                    Fixed in {issue.fixed_mod_id ? `${issue.fixed_mod_id} ` : ""}
                    {issue.fixed_in_version}
                </Tag>
                <span className={status.tone}>{status.text}</span>
                {note && <span className="text-muted-foreground">· {note}</span>}
                {canChange && (
                    <Button size="xs" variant="outline" className="ml-auto" onClick={() => setChanging(true)}>
                        Change
                    </Button>
                )}
            </div>
            {canChange && changing && <FixVersionDialog issue={issue} project={project} onClose={() => setChanging(false)} />}
        </li>
    );
}

function FixVersionDialog({ issue, project, onClose }: { issue: IssueRow; project: Project | undefined; onClose: () => void }) {
    const [version, setVersion] = useState(issue.fixed_in_version ?? "");
    const [mod, setMod] = useState(issue.fixed_mod_id ?? "");
    const bundles = isBundles(project);
    const save = useSupportMutation<IssueUpdate>(
        (session, body) => supportRequest(session, "PUT", `/admin/support/issues/${issue.id}`, body),
        ISSUE_INVALIDATE,
    );
    const trimmed = version.trim();
    const changed = trimmed !== issue.fixed_in_version || (bundles && mod.trim() !== (issue.fixed_mod_id ?? ""));
    const valid = !!trimmed && (!bundles || !!mod.trim()) && changed;

    const submit = () =>
        save.mutate(
            { fixed_in_version: trimmed, mod_id: bundles ? mod.trim() : undefined },
            {
                onSuccess: () => {
                    toast.success(`Fix version changed to ${trimmed}.`);
                    onClose();
                },
            },
        );

    return (
        <AdaptiveDialog
            open
            onOpenChange={(open) => !open && onClose()}
            width={420}
            title="Change the fix version"
            description={`${issueName(issue)} ${issue.title}`}
            footer={
                <>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button onClick={submit} disabled={!valid || save.isPending}>
                        {save.isPending ? <Spinner /> : <Check />}
                        Save
                    </Button>
                </>
            }
        >
            <FormField
                label="Version"
                htmlFor={`fix-version-${issue.id}`}
                help="Linked tickets that haven't heard yet get the fix message when this version reaches them."
            >
                <Input id={`fix-version-${issue.id}`} value={version} onChange={(event) => setVersion(event.target.value)} placeholder="1.4.32" />
            </FormField>
            {bundles && <ModField id={`fix-mod-${issue.id}`} project={project} value={mod} onChange={setMod} />}
            <ErrorNote error={save.error} />
        </AdaptiveDialog>
    );
}

function ItemBody({ item, access, project }: { item: NeedsYouRow; access: SupportAccess; project: Project | undefined }) {
    if (item.kind === "fixed_version") return <FixedVersion item={item} project={project} />;
    if (item.kind === "duplicate_of") return <DuplicateOf item={item} />;
    if (item.kind === "github_purge") return <GithubPurge item={item} admin={access.admin} />;
    if (item.kind === "incident_fix") return <IncidentFix item={item} />;
    return <ScanDataRemoval item={item} admin={access.admin} />;
}

function inFeed(item: NeedsYouRow): boolean {
    return since(item.asked_at) >= FEED_AFTER;
}

function closedText(item: NeedsYouRow): string {
    const closed = item.issue?.closed_at ?? item.asked_at;
    if (inFeed(item)) return `Closed ${shortDay(closed)} · posted to the panel feed ${relDay(new Date(new Date(item.asked_at).getTime() + FEED_AFTER).toISOString())}`;
    if (item.reasked_at) return `Closed ${shortDay(closed)} · asked again ${relDay(item.reasked_at)}`;
    return `Closed as completed ${ago(closed)}`;
}

function metaLine(item: NeedsYouRow, closed: string): string {
    const issue = item.issue;
    const count = ticketCount(issue);
    return [
        issue ? `${issueName(issue)} ${issue.title}` : null,
        closed,
        count !== null ? `${count} linked ${count === 1 ? "ticket" : "tickets"}` : null,
    ]
        .filter(Boolean)
        .join(" · ");
}

function OpenIssue({ issue }: { issue: Issue | null | undefined }) {
    if (!issue?.url || issue.gone_at) return null;
    return (
        <Button size="sm" variant="ghost" asChild>
            <a href={issue.url} target="_blank" rel="noreferrer">
                Open issue
                <ExternalLink />
            </a>
        </Button>
    );
}

function AgeTag({ item }: { item: NeedsYouRow }) {
    if (inFeed(item)) {
        return (
            <Tag tone="red" square icon={<Bell />}>
                In the panel feed
            </Tag>
        );
    }
    if (item.reasked_at) {
        return (
            <Tag tone="amber" square icon={<Clock />}>
                Asked again
            </Tag>
        );
    }
    return null;
}

function versionHelp(project: Project | undefined, item: NeedsYouRow): string {
    if (project?.release_source === "self") {
        return "Enter the backend version with the fix. The fix message goes out when the backend runs it, at once if it already does.";
    }
    if (project?.release_source === "none") return "This project has no release check. Press Shipped now once the fix is out.";
    if (item.suggested_version && item.suggested_released_at) {
        if (inFeed(item)) return `Released ${shortDay(item.suggested_released_at)}`;
        return `Released ${shortDay(item.suggested_released_at)}. Players who have it hear right away`;
    }
    if (item.suggested_version) return "Next version from the release check";
    return "The version that has the fix";
}

function useFixedVersion(item: NeedsYouRow, project: Project | undefined) {
    const issueId = item.issue_id;
    const [version, setVersion] = useState(item.suggested_version ?? "");
    const [mod, setMod] = useState(project?.mod_ids.length === 1 ? project.mod_ids[0] : "");
    const bundles = isBundles(project);
    const source = project?.release_source;
    const running = source === "self" && item.suggested_version ? item.suggested_version : null;

    const confirm = useSupportMutation<IssueUpdate>(
        (session, body) => supportRequest(session, "PUT", `/admin/support/issues/${issueId}`, body),
        ISSUE_INVALIDATE,
    );
    const shipped = useSupportMutation<ShippedBody>(
        (session, body) => supportRequest(session, "POST", `/admin/support/issues/${issueId}/shipped`, body),
        ISSUE_INVALIDATE,
    );
    const busy = confirm.isPending || shipped.isPending;
    const trimmed = (running ?? version).trim();
    const modOk = !bundles || !!mod.trim();

    const submitConfirm = (onDone?: () => void) =>
        confirm.mutate(
            { fixed_in_version: trimmed, mod_id: bundles ? mod.trim() : undefined },
            {
                onSuccess: () => {
                    toast.success(running ? `Confirmed ${trimmed}. The fix message is going out.` : `Confirmed ${trimmed}. Linked tickets hear when it reaches them.`);
                    onDone?.();
                },
            },
        );
    const submitShipped = (onDone?: () => void) =>
        shipped.mutate(
            { version: trimmed || undefined, mod_id: bundles ? mod.trim() : undefined },
            {
                onSuccess: () => {
                    toast.success("Marked as shipped. The fix message is going out.");
                    onDone?.();
                },
            },
        );

    return {
        issueId,
        version,
        setVersion,
        mod,
        setMod,
        bundles,
        source,
        running,
        trimmed,
        busy,
        error: confirm.error ?? shipped.error,
        confirming: confirm.isPending,
        shipping: shipped.isPending,
        canConfirm: !!issueId && !!trimmed && modOk && !busy,
        canShip: !!issueId && modOk && !busy,
        showConfirm: source !== "none",
        showShipped: source === "none",
        submitConfirm,
        submitShipped,
    };
}

function FixedVersion({ item, project }: { item: NeedsYouRow; project: Project | undefined }) {
    const fix = useFixedVersion(item, project);
    const late = !!item.reasked_at || inFeed(item);
    const count = ticketCount(item.issue);

    if (fix.running) {
        return (
            <AskRow
                icon={<CircleCheck />}
                tone={late ? "amber" : "green"}
                title={
                    <>
                        Fixed in which version?
                        <AgeTag item={item} />
                    </>
                }
                meta={metaLine(item, closedText(item))}
                extra={
                    <>
                        <span className="flex items-start gap-1.5 text-xs text-muted-foreground">
                            <Server className="mt-0.5 size-3 shrink-0" />
                            <span>
                                {project?.name ?? "This project"} has release source Self and runs {fix.running} now. Confirm {fix.running} and the fix
                                message goes to {count === null ? "every linked ticket" : count === 1 ? "its 1 ticket" : `all ${count} tickets`} at once.
                            </span>
                        </span>
                        <ErrorNote error={fix.error} />
                    </>
                }
                actions={
                    <Button size="sm" disabled={!fix.canConfirm} onClick={() => fix.submitConfirm()}>
                        {fix.confirming ? <Spinner /> : <Check />}
                        Confirm version
                    </Button>
                }
            />
        );
    }

    return (
        <AskRow
            icon={<CircleCheck />}
            tone={late ? "amber" : "green"}
            title={
                <>
                    Fixed in which version?
                    <AgeTag item={item} />
                </>
            }
            meta={metaLine(item, closedText(item))}
            extra={
                <>
                    <div className="flex flex-wrap items-center gap-2">
                        <Input
                            aria-label="Fixed in version"
                            value={fix.version}
                            onChange={(event) => fix.setVersion(event.target.value)}
                            placeholder="1.4.32"
                            className="h-7 w-[110px] text-[13px] md:text-[13px]"
                        />
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            {fix.source === "self" && <Server className="size-3 shrink-0" />}
                            {versionHelp(project, item)}
                        </span>
                    </div>
                    {fix.bundles && (
                        <div className="sm:max-w-xs">
                            <ModField id={`mod-${item.id}`} project={project} value={fix.mod} onChange={fix.setMod} />
                        </div>
                    )}
                    <ErrorNote error={fix.error} />
                </>
            }
            actions={
                <>
                    <OpenIssue issue={item.issue} />
                    {fix.showConfirm && (
                        <Button size="sm" disabled={!fix.canConfirm} onClick={() => fix.submitConfirm()}>
                            {fix.confirming ? <Spinner /> : <Check />}
                            Confirm
                        </Button>
                    )}
                    {fix.showShipped && (
                        <Button size="sm" disabled={!fix.canShip} onClick={() => fix.submitShipped()}>
                            {fix.shipping ? <Spinner /> : <Rocket />}
                            Shipped now
                        </Button>
                    )}
                </>
            }
        />
    );
}

function sheetNote(project: Project | undefined, version: string): string {
    if (project?.release_source === "self") return `Every linked ticket gets a release watch on ${version || "that version"}. The fix message goes out once the backend runs it.`;
    if (project?.release_source === "none") return "Every linked ticket gets the fix message now.";
    return `Every linked ticket gets a release watch on ${version || "that version"}. The fix message goes out when it reaches each player.`;
}

function FixedVersionSheet({
    item,
    project,
    onClose,
}: {
    item: NeedsYouRow;
    project: Project | undefined;
    onClose: () => void;
}) {
    const fix = useFixedVersion(item, project);
    const issue = item.issue;
    const count = ticketCount(issue);
    const description = [issue ? issueName(issue) : null, count === null ? null : `${count} linked ${count === 1 ? "ticket" : "tickets"}`]
        .filter(Boolean)
        .join(" · ");
    return (
        <PhoneSheet
            open
            onOpenChange={(open) => !open && onClose()}
            title="Fixed in which version?"
            description={description || undefined}
            footer={
                <>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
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
            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`phone-version-${item.id}`}>Version</Label>
                <Input
                    id={`phone-version-${item.id}`}
                    value={fix.running ?? fix.version}
                    readOnly={!!fix.running}
                    onChange={(event) => fix.setVersion(event.target.value)}
                    placeholder="1.4.32"
                />
                <span className="text-xs text-muted-foreground">{versionHelp(project, item)}</span>
            </div>
            {fix.bundles && <ModField id={`phone-mod-${item.id}`} project={project} value={fix.mod} onChange={fix.setMod} />}
            {!fix.showShipped && <p className="text-xs leading-4 text-muted-foreground">{sheetNote(project, fix.trimmed)}</p>}
            <ErrorNote error={fix.error} />
        </PhoneSheet>
    );
}

function DuplicateSheet({ item, onClose }: { item: NeedsYouRow; onClose: () => void }) {
    const issueId = item.issue_id;
    const [text, setText] = useState("");
    const [tried, setTried] = useState(false);
    const target = parseTarget(text, item.issue?.repo);
    const move = useSupportMutation<DuplicateTarget>(
        (session, value) => supportRequest(session, "PUT", `/admin/support/issues/${issueId}`, { duplicate_of: value }),
        ISSUE_INVALIDATE,
    );
    const issue = item.issue;
    const count = ticketCount(issue);
    const description = [issue ? issueName(issue) : null, count === null ? null : `${count} linked ${count === 1 ? "ticket" : "tickets"}`]
        .filter(Boolean)
        .join(" · ");
    return (
        <PhoneSheet
            open
            onOpenChange={(open) => !open && onClose()}
            title="Duplicate of which issue?"
            description={description || undefined}
            footer={
                <>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        disabled={!issueId || move.isPending}
                        onClick={() => {
                            setTried(true);
                            if (target) {
                                move.mutate(target, {
                                    onSuccess: () => {
                                        toast.success(`Moved the tickets to ${target.repo} #${target.number}.`);
                                        onClose();
                                    },
                                });
                            }
                        }}
                    >
                        {move.isPending ? <Spinner /> : <Check />}
                        Move tickets
                    </Button>
                </>
            }
        >
            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`phone-dup-${item.id}`}>Issue</Label>
                <Input
                    id={`phone-dup-${item.id}`}
                    value={text}
                    onChange={(event) => {
                        setText(event.target.value);
                        setTried(false);
                    }}
                    placeholder="#201"
                    aria-invalid={tried && target === null}
                />
                {tried && target === null && <p className="text-xs text-destructive">Enter the issue it duplicates, like #201.</p>}
            </div>
            <p className="text-xs leading-4 text-muted-foreground">GitHub didn't say which issue. The tickets move there with no player message.</p>
            <ErrorNote error={move.error} />
        </PhoneSheet>
    );
}

function PrivacySheet({ item, admin, onClose }: { item: NeedsYouRow; admin: boolean; onClose: () => void }) {
    const done = useMarkDone(item.id);
    const issue = item.issue;
    const purge = item.kind === "github_purge";
    const discordId = item.data?.discord_user_id;
    const minecraftName = item.data?.minecraft_name;
    return (
        <PhoneSheet
            open
            autoFocus={false}
            onOpenChange={(open) => !open && onClose()}
            title={purge ? "Ask GitHub to purge edit history" : "Remove a person from scan-data/"}
            description={purge && issue ? issueName(issue) : `From a privacy deletion ${ago(item.asked_at)}`}
            footer={
                <>
                    <Button variant="outline" onClick={onClose}>
                        {admin ? "Cancel" : "Close"}
                    </Button>
                    {admin && (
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
                    )}
                </>
            }
        >
            {purge ? (
                <>
                    <p className="text-[13px] leading-[18px]">{purgeText(issue)}</p>
                    {issue?.url && !issue.gone_at && (
                        <Button variant="outline" size="sm" className="self-start" asChild>
                            <a href={issue.url} target="_blank" rel="noreferrer">
                                Open issue
                                <ExternalLink />
                            </a>
                        </Button>
                    )}
                </>
            ) : (
                <>
                    <p className="text-[13px] leading-[18px]">Their tickets were deleted. Remove them from the scan dump as well. These details are cleared once you mark it done.</p>
                    <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
                        <dt className="text-muted-foreground">Discord ID</dt>
                        <dd className="font-mono break-all select-all">{discordId || "None"}</dd>
                        <dt className="text-muted-foreground">Minecraft name</dt>
                        <dd className="font-mono break-all select-all">{minecraftName || "None"}</dd>
                    </dl>
                </>
            )}
            <ErrorNote error={done.error} />
        </PhoneSheet>
    );
}

function phoneSubject(item: NeedsYouRow, project: Project | undefined): string {
    const issue = item.issue;
    if (!issue) return project?.name ?? "";
    const name = project?.name ?? issue.repo;
    return `${name}${issue.number ? ` #${issue.number}` : ""} ${issue.title}`;
}

function phoneWhen(item: NeedsYouRow): string {
    if (item.kind === "github_purge" || item.kind === "scan_data_removal") return `From a privacy deletion ${ago(item.asked_at)}`;
    const count = ticketCount(item.issue);
    const closed = item.kind === "duplicate_of" ? `Closed as a duplicate ${ago(item.issue?.closed_at ?? item.asked_at)}` : closedText(item);
    return [count === null ? null : `${count} linked ${count === 1 ? "ticket" : "tickets"}`, closed].filter(Boolean).join(" · ");
}

export function PhoneNeedsYou({
    needsYou,
    access,
    projects,
}: {
    needsYou: NeedsYouQuery;
    access: SupportAccess;
    projects: Project[] | undefined;
}) {
    const [open, setOpen] = useState<string | null>(null);
    const items = [...(needsYou.data ?? [])].sort((a, b) => a.asked_at.localeCompare(b.asked_at)).reverse();
    const ordered = [...items.filter((item) => item.kind === "fixed_version"), ...items.filter((item) => item.kind !== "fixed_version")];
    const mine = (projects ?? []).filter((project) => access.userId !== null && project.maintainer_ids.includes(access.userId)).map((project) => project.name);
    const picked = ordered.find((item) => item.id === open) ?? null;
    const projectOf = (item: NeedsYouRow) => findProject(projects, item.project_id ?? item.issue?.project_id);

    if (needsYou.data && items.length === 0) {
        return (
            <EmptyState
                icon={<CheckCheck />}
                title="Nothing needs you"
                description={`When an issue in ${mine.length === 1 ? mine[0] : "your projects"} closes as completed, you confirm the version here.`}
            />
        );
    }

    return (
        <QueryState query={needsYou} what="Needs you">
            <ul className="flex flex-col">
                {ordered.map((item) => {
                    if (item.kind === "incident_fix") return <PhoneIncidentFix key={item.id} item={item} />;
                    const fixed = item.kind === "fixed_version";
                    return (
                        <PhoneRow
                            key={item.id}
                            onClick={() => setOpen(item.id)}
                            lead={
                                <span
                                    className={cn(
                                        "grid size-6 shrink-0 place-items-center rounded-md [&>svg]:size-3.5",
                                        fixed ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
                                    )}
                                >
                                    {fixed ? <CircleCheck /> : item.kind === "duplicate_of" ? <Copy /> : item.kind === "github_purge" ? <Github /> : <Eraser />}
                                </span>
                            }
                        >
                            <span className="flex flex-wrap items-center gap-1.5 font-medium">
                                {fixed
                                    ? "Fixed in which version?"
                                    : item.kind === "duplicate_of"
                                      ? "Duplicate of which issue?"
                                      : item.kind === "github_purge"
                                        ? "Ask GitHub to purge edit history"
                                        : "Remove a person from scan-data/"}
                                <AgeTag item={item} />
                            </span>
                            <span className="text-xs text-muted-foreground">{phoneSubject(item, projectOf(item))}</span>
                            <span className="text-xs text-muted-foreground">{phoneWhen(item)}</span>
                        </PhoneRow>
                    );
                })}
            </ul>
            {picked?.kind === "fixed_version" && <FixedVersionSheet key={picked.id} item={picked} project={projectOf(picked)} onClose={() => setOpen(null)} />}
            {picked?.kind === "duplicate_of" && <DuplicateSheet key={picked.id} item={picked} onClose={() => setOpen(null)} />}
            {(picked?.kind === "github_purge" || picked?.kind === "scan_data_removal") && (
                <PrivacySheet key={picked.id} item={picked} admin={access.admin} onClose={() => setOpen(null)} />
            )}
        </QueryState>
    );
}

function parseTarget(text: string, fallbackRepo: string | undefined): DuplicateTarget | null {
    const match = text.trim().match(/^(?:([\w.-]+\/[\w.-]+))?\s*#?(\d+)$/);
    if (!match) return null;
    const repo = match[1] ?? fallbackRepo;
    const number = Number(match[2]);
    if (!repo || !Number.isSafeInteger(number) || number <= 0) return null;
    return { repo, number };
}

function DuplicateOf({ item }: { item: NeedsYouRow }) {
    const issueId = item.issue_id;
    const [text, setText] = useState("");
    const [tried, setTried] = useState(false);
    const target = parseTarget(text, item.issue?.repo);
    const move = useSupportMutation<DuplicateTarget>(
        (session, value) => supportRequest(session, "PUT", `/admin/support/issues/${issueId}`, { duplicate_of: value }),
        ISSUE_INVALIDATE,
    );
    const closed = item.issue?.closed_at ?? item.asked_at;

    return (
        <AskRow
            icon={<Copy />}
            tone="amber"
            title={
                <>
                    Duplicate of which issue?
                    <AgeTag item={item} />
                </>
            }
            meta={metaLine(item, `closed as a duplicate ${ago(closed)}`)}
            extra={
                <>
                    <div className="flex flex-wrap items-center gap-2">
                        <Input
                            aria-label="Issue it duplicates"
                            value={text}
                            onChange={(event) => {
                                setText(event.target.value);
                                setTried(false);
                            }}
                            placeholder="#201"
                            className="h-7 w-[110px] text-[13px] md:text-[13px]"
                            aria-invalid={tried && target === null}
                        />
                        <span className="text-xs text-muted-foreground">GitHub didn't say which issue. The tickets move there with no player message.</span>
                    </div>
                    {tried && target === null && <p className="text-xs text-destructive">Enter the issue it duplicates, like #201.</p>}
                    <ErrorNote error={move.error} />
                </>
            }
            actions={
                <>
                    <OpenIssue issue={item.issue} />
                    <Button
                        size="sm"
                        disabled={!issueId || move.isPending}
                        onClick={() => {
                            setTried(true);
                            if (target) move.mutate(target, { onSuccess: () => toast.success(`Moved the tickets to ${target.repo} #${target.number}.`) });
                        }}
                    >
                        {move.isPending ? <Spinner /> : <Check />}
                        Move tickets
                    </Button>
                </>
            }
        />
    );
}

function useIncident(id: string | null) {
    return useSupportQuery<IncidentView>(["incident", id], id ? `/admin/support/incidents/${id}` : null, { staleTime: 60_000 }).data;
}

function incidentFixWhen(item: NeedsYouRow, incident: IncidentView | undefined): string {
    return `Its GitHub issue closed ${ago(incident?.github_issue_closed_at ?? item.asked_at)}`;
}

function IncidentFix({ item }: { item: NeedsYouRow }) {
    const incident = useIncident(item.incident_id);
    return (
        <AskRow
            icon={<Siren />}
            tone="amber"
            title="Mark the incident fixed?"
            meta={[incident?.title, incidentFixWhen(item, incident)].filter(Boolean).join(" · ")}
            extra={<p className="text-[13px]">Mark the incident fixed once the fix is released. Nothing goes to players until you do.</p>}
            actions={
                item.incident_id ? (
                    <Button size="sm" variant="outline" asChild>
                        <Link to="/support/incidents/$incidentId" params={{ incidentId: item.incident_id }}>
                            Open incident
                        </Link>
                    </Button>
                ) : null
            }
        />
    );
}

function PhoneIncidentFix({ item }: { item: NeedsYouRow }) {
    const incident = useIncident(item.incident_id);
    const navigate = useNavigate();
    const incidentId = item.incident_id;
    return (
        <PhoneRow
            onClick={incidentId ? () => void navigate({ to: "/support/incidents/$incidentId", params: { incidentId } }) : undefined}
            lead={
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-400 [&>svg]:size-3.5">
                    <Siren />
                </span>
            }
        >
            <span className="font-medium">Mark the incident fixed?</span>
            {incident?.title && <span className="text-xs text-muted-foreground">{incident.title}</span>}
            <span className="text-xs text-muted-foreground">{incidentFixWhen(item, incident)}</span>
        </PhoneRow>
    );
}

function useMarkDone(id: string) {
    return useSupportMutation<void>((session) => supportRequest(session, "POST", `/admin/support/needs-you/${id}/done`), [["needs-you"]]);
}

function purgeText(issue: Issue | null | undefined): string {
    return issue?.gone_reason === "transferred_out"
        ? "This issue moved out of Polyfrost, so the app couldn't edit it. Remove the deleted tickets' log lines, versions and ticket links by hand, then ask GitHub to purge the edit history."
        : "A privacy deletion removed a person's log lines, versions and ticket links from this issue. GitHub keeps edit history, so send GitHub a request to purge it.";
}

function DoneButton({ id, admin }: { id: string; admin: boolean }) {
    const done = useMarkDone(id);
    if (!admin) return null;
    return (
        <div className="flex flex-col items-end gap-1">
            <Button size="sm" disabled={done.isPending} onClick={() => done.mutate(undefined, { onSuccess: () => toast.success("Marked done.") })}>
                {done.isPending ? <Spinner /> : <Check />}
                Done
            </Button>
            <ErrorNote error={done.error} />
        </div>
    );
}

function GithubPurge({ item, admin }: { item: NeedsYouRow; admin: boolean }) {
    const issue = item.issue;
    return (
        <AskRow
            icon={<Github />}
            title="Ask GitHub to purge edit history"
            meta={`${issue ? `${issueName(issue)} ${issue.title} · ` : ""}from a privacy deletion ${ago(item.asked_at)}`}
            extra={<p className="text-[13px]">{purgeText(issue)}</p>}
            actions={
                <>
                    <OpenIssue issue={issue} />
                    <DoneButton id={item.id} admin={admin} />
                </>
            }
        />
    );
}

function ScanDataRemoval({ item, admin }: { item: NeedsYouRow; admin: boolean }) {
    const discordId = item.data?.discord_user_id;
    const minecraftName = item.data?.minecraft_name;
    return (
        <AskRow
            icon={<Eraser />}
            title="Remove a person from scan-data/"
            meta={`from a privacy deletion ${ago(item.asked_at)}`}
            extra={
                <>
                    <p className="text-[13px]">Their tickets were deleted. Remove them from the scan dump as well. These details are cleared once you mark it done.</p>
                    <dl className={cn("grid grid-cols-[8rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]")}>
                        <dt className="text-muted-foreground">Discord ID</dt>
                        <dd className="font-mono break-all select-all">{discordId || "None"}</dd>
                        <dt className="text-muted-foreground">Minecraft name</dt>
                        <dd className="font-mono break-all select-all">{minecraftName || "None"}</dd>
                    </dl>
                </>
            }
            actions={<DoneButton id={item.id} admin={admin} />}
        />
    );
}
