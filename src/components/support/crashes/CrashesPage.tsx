import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
    CircleCheck,
    CircleDot,
    Copy,
    Ellipsis,
    ExternalLink,
    Eye,
    EyeOff,
    Fingerprint,
    Github,
    Info,
    Link2,
    Lock,
    RefreshCw,
    Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSupportAccess, type SupportAccess } from "@/lib/support/access";
import { useTopBarItems } from "@/lib/support/crumbs";
import { ago } from "@/lib/support/format";
import type { Project } from "@/lib/support/types";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErrorNote, PlayerAvatar, QueryState, Spinner, StatusPill, Tag } from "@/components/support/shared";
import { Code, EmptyBlock, FilterChip, HBars, Panel, SegTabs } from "@/components/support/tools/ui";
import { useProjects } from "@/components/support/ticket/sidebar/common";
import { maintains } from "@/components/support/test-builds/model";
import { shortDay } from "@/components/support/issues/data";
import { IgnoreCrashDialog, LinkCrashDialog } from "@/components/support/crashes/dialogs";
import {
    CRASH_TABS,
    RETURN_AFTER,
    canChange,
    issueRef,
    shortException,
    shortFrame,
    shortHash,
    tabCount,
    useCrash,
    useCrashes,
    useIgnoreCrash,
    useNewestTicket,
    versionCounts,
    versionLine,
    type Crash,
    type CrashTab,
    type CrashTicket,
} from "@/components/support/crashes/data";

interface Group {
    key: string;
    name: string;
    crashes: Crash[];
    tickets: number;
}

function plural(count: number, one: string, many: string): string {
    return `${count} ${count === 1 ? one : many}`;
}

function hidden(crash: Crash): boolean {
    return !!crash.ignored_at && !crash.came_back;
}

function ignoredLine(crash: Crash): string {
    const who = crash.ignored_by?.username ?? "Someone";
    const since = crash.tickets_since_ignored ?? 0;
    return `Ignored by ${who}, ${shortDay(crash.ignored_at)} · ${since === 0 ? "none since" : `${plural(since, "new ticket", "new tickets")} in 7 days`}`;
}

function useStopIgnoring() {
    const unignore = useIgnoreCrash();
    const stop = (crash: Crash) =>
        unignore.mutate(
            { fingerprint: crash.fingerprint, ignore: false },
            {
                onSuccess: () => toast.success("It stays on the list now."),
                onError: () => toast.error("Couldn't stop ignoring it. Try again."),
            },
        );
    return { stop, busy: unignore.isPending };
}

function projectName(projects: Project[] | undefined, id: string | null): string {
    if (!id) return "No project";
    return projects?.find((project) => project.id === id)?.name ?? "Unknown project";
}

function Hash({ fingerprint, className }: { fingerprint: string; className?: string }) {
    return (
        <Code className={cn("shrink-0", className)}>
            <span title={fingerprint}>{shortHash(fingerprint)}</span>
        </Code>
    );
}

function IssueCell({ crash }: { crash: Crash }) {
    const issue = crash.issue;
    if (!issue) return <span className="text-xs text-amber-700 dark:text-amber-400">No issue yet</span>;
    const open = issue.state === "open";
    const draft = issue.state === "draft";
    const ref = <span className="font-mono">{issueRef(issue)}</span>;
    return (
        <span className="flex min-w-0 items-center gap-[5px] text-xs">
            {open || draft ? (
                <CircleDot className={cn("size-3 shrink-0", open ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")} />
            ) : (
                <CircleCheck className="size-3 shrink-0 text-violet-600 dark:text-violet-400" />
            )}
            {open ? (
                ref
            ) : (
                <span className="flex min-w-0 flex-col">
                    {ref}
                    <span className="text-muted-foreground">{draft ? "Draft" : "Closed"}</span>
                </span>
            )}
        </span>
    );
}

function CrashCell({ crash }: { crash: Crash }) {
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-medium">{shortException(crash.exception)}</span>
                {crash.came_back && (
                    <Tag tone="amber" square icon={<Undo2 />}>
                        Came back
                    </Tag>
                )}
            </span>
            <span className="flex min-w-0 items-center gap-1.5">
                <Hash fingerprint={crash.fingerprint} className="text-[11px] leading-4" />
                {crash.top_frame && <span className="truncate font-mono text-xs text-muted-foreground">at {shortFrame(crash.top_frame)}</span>}
            </span>
        </div>
    );
}

function VersionsCell({ crash }: { crash: Crash }) {
    const project = versionLine(crash.versions?.project);
    const minecraft = versionLine(crash.versions?.minecraft);
    if (!project && !minecraft) return <span className="text-xs text-muted-foreground">None seen</span>;
    return (
        <div className="flex min-w-0 flex-col gap-px">
            {project && <span className="truncate">{project}</span>}
            {minecraft && <span className="truncate text-xs text-muted-foreground">MC {minecraft}</span>}
        </div>
    );
}

interface CrashActions {
    canFile: boolean;
    canChange: (crash: Crash) => boolean;
    onFile: (crash: Crash) => void;
    onLink: (crash: Crash) => void;
    onIgnore: (crash: Crash) => void;
}

function RowMenu({ crash, actions }: { crash: Crash; actions: CrashActions }) {
    const unignore = useStopIgnoring();
    const writable = actions.canChange(crash);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon-xs"
                    className="[&_svg:not([class*='size-'])]:size-4"
                    aria-label={`Actions for ${shortException(crash.exception)} ${shortHash(crash.fingerprint)}`}
                    onClick={(event) => event.stopPropagation()}
                >
                    <Ellipsis />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
                {!crash.issue && actions.canFile && crash.newest_ticket_id && (
                    <DropdownMenuItem onSelect={() => actions.onFile(crash)}>
                        <Github />
                        File issue
                    </DropdownMenuItem>
                )}
                {writable && (
                    <DropdownMenuItem onSelect={() => actions.onLink(crash)}>
                        <Link2 />
                        Link to issue
                    </DropdownMenuItem>
                )}
                {writable && !hidden(crash) && (
                    <DropdownMenuItem onSelect={() => actions.onIgnore(crash)}>
                        <EyeOff />
                        {crash.came_back ? "Ignore again" : "Ignore"}
                    </DropdownMenuItem>
                )}
                {writable && crash.ignored_at && (
                    <DropdownMenuItem onSelect={() => unignore.stop(crash)}>
                        <Eye />
                        Stop ignoring
                    </DropdownMenuItem>
                )}
                {(writable || (!crash.issue && actions.canFile)) && <DropdownMenuSeparator />}
                {crash.issue?.url && (
                    <DropdownMenuItem asChild>
                        <a href={crash.issue.url} target="_blank" rel="noreferrer">
                            <ExternalLink />
                            Open the issue on GitHub
                        </a>
                    </DropdownMenuItem>
                )}
                <DropdownMenuItem
                    onSelect={() => {
                        void navigator.clipboard.writeText(crash.fingerprint).then(
                            () => toast.success("Fingerprint copied."),
                            () => toast.error("Couldn't copy the fingerprint."),
                        );
                    }}
                >
                    <Copy />
                    Copy fingerprint
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function CrashTable({
    groups,
    selected,
    onSelect,
    actions,
}: {
    groups: Group[];
    selected: string | null;
    onSelect: (crash: Crash) => void;
    actions: CrashActions;
}) {
    const head = "h-9 px-2 text-left text-[13px] font-medium whitespace-nowrap text-foreground";
    return (
        <div className="min-w-0 overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[720px] table-fixed border-collapse text-[13px]">
                <colgroup>
                    <col />
                    <col className="w-[52px]" />
                    <col className="w-[56px]" />
                    <col className="w-[70px]" />
                    <col className="w-[140px]" />
                    <col className="w-[140px]" />
                    <col className="w-[48px]" />
                </colgroup>
                <thead>
                    <tr className="border-b">
                        <th className={cn(head, "pl-4")}>Crash</th>
                        <th className={cn(head, "text-right")}>7 d</th>
                        <th className={cn(head, "text-right")}>30 d</th>
                        <th className={cn(head, "text-right")}>Players</th>
                        <th className={head}>Versions seen</th>
                        <th className={head}>Issue</th>
                        <th className={cn(head, "pr-4")}>
                            <span className="sr-only">Actions</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {groups.flatMap((group) => [
                        <tr key={`g-${group.key}`} className="border-b">
                            <td colSpan={7} className="bg-muted/50 px-4 py-[7px]">
                                <span className="flex items-center gap-2 text-[13px] leading-[18px]">
                                    <span className="font-semibold">{group.name}</span>
                                    <span className="text-xs text-muted-foreground">
                                        {plural(group.crashes.length, "crash", "crashes")} · {plural(group.tickets, "ticket", "tickets")} in 7 days
                                    </span>
                                </span>
                            </td>
                        </tr>,
                        ...group.crashes.map((crash) => {
                            const on = crash.fingerprint === selected;
                            return (
                                <tr
                                    key={crash.fingerprint}
                                    onClick={() => onSelect(crash)}
                                    aria-selected={on}
                                    className={cn("cursor-pointer border-b last:border-b-0 hover:bg-muted/40", on && "bg-primary/9 hover:bg-primary/9")}
                                >
                                    <td className="py-2 pr-2 pl-4">
                                        <button
                                            type="button"
                                            className="block w-full min-w-0 text-left focus-visible:outline-2 focus-visible:outline-ring"
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                onSelect(crash);
                                            }}
                                        >
                                            <CrashCell crash={crash} />
                                        </button>
                                    </td>
                                    <td className="px-2 py-2 text-right font-medium tabular-nums">{crash.tickets_7d}</td>
                                    <td className="px-2 py-2 text-right tabular-nums">{crash.tickets_30d}</td>
                                    <td className="px-2 py-2 text-right tabular-nums">{crash.players}</td>
                                    <td className="px-2 py-2">
                                        <VersionsCell crash={crash} />
                                    </td>
                                    <td className="px-2 py-2">
                                        <IssueCell crash={crash} />
                                    </td>
                                    <td className="py-2 pr-4 pl-2 text-right">
                                        <RowMenu crash={crash} actions={actions} />
                                    </td>
                                </tr>
                            );
                        }),
                    ])}
                </tbody>
            </table>
        </div>
    );
}

function IgnoredList({
    crashes,
    selected,
    onSelect,
    actions,
}: {
    crashes: Crash[];
    selected: string | null;
    onSelect: (crash: Crash) => void;
    actions: CrashActions;
}) {
    const unignore = useStopIgnoring();
    return (
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
            {crashes.map((crash) => {
                const on = crash.fingerprint === selected;
                return (
                    <div
                        key={crash.fingerprint}
                        aria-selected={on}
                        onClick={() => onSelect(crash)}
                        className={cn(
                            "flex cursor-pointer items-center gap-3 border-b px-4 py-2.5 last:border-b-0 hover:bg-muted/40",
                            on && "bg-primary/9 hover:bg-primary/9",
                        )}
                    >
                        <button
                            type="button"
                            className="flex min-w-0 flex-1 flex-col gap-0.5 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-ring"
                            onClick={(event) => {
                                event.stopPropagation();
                                onSelect(crash);
                            }}
                        >
                            <span className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-medium">{shortException(crash.exception)}</span>
                                <Hash fingerprint={crash.fingerprint} className="text-[11px] leading-4" />
                            </span>
                            <span className="truncate text-xs text-muted-foreground">{ignoredLine(crash)}</span>
                        </button>
                        {actions.canChange(crash) && (
                            <Button
                                variant="ghost"
                                size="sm"
                                disabled={unignore.busy}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    unignore.stop(crash);
                                }}
                            >
                                Stop ignoring
                            </Button>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

function Label({ children }: { children: ReactNode }) {
    return <span className="text-xs font-medium text-muted-foreground">{children}</span>;
}

function Frames({ crash }: { crash: Crash }) {
    return (
        <pre className="overflow-x-auto rounded-lg bg-muted/60 px-2.5 py-2 font-mono text-[11px] leading-[17px]">
            <span className="text-destructive">{crash.exception}</span>
            {crash.frames.map((frame, index) => (
                <span key={`${frame}-${index}`} className="block">
                    at {frame}
                </span>
            ))}
        </pre>
    );
}

function NewestTickets({ tickets, pending }: { tickets: CrashTicket[] | undefined; pending: boolean }) {
    if (!tickets) {
        return (
            <div className="flex flex-col gap-1">
                <Label>Newest tickets</Label>
                {pending ? <Spinner /> : <span className="text-xs text-muted-foreground">Couldn't load the newest tickets.</span>}
            </div>
        );
    }
    if (tickets.length === 0) return null;
    return (
        <div className="flex flex-col gap-1">
            <Label>Newest tickets</Label>
            {tickets.map((ticket) => (
                <Link
                    key={ticket.id}
                    to="/support/tickets/$ticketId"
                    params={{ ticketId: ticket.id }}
                    className="flex min-w-0 items-center gap-2 rounded-md py-[3px] text-[13px] hover:underline"
                >
                    <span className="w-12 shrink-0 font-medium tabular-nums">#{ticket.number}</span>
                    <PlayerAvatar name={ticket.contact_name} uuid={ticket.contact_uuid} size="sm" className="rounded-[4px]" />
                    <span className="min-w-0 flex-1 truncate">{ticket.contact_name ?? "Player"}</span>
                    <span className="text-xs text-muted-foreground">{ago(ticket.created_at)}</span>
                    <StatusPill status={ticket.status} />
                </Link>
            ))}
            <span className="text-xs text-muted-foreground">File issue starts from #{tickets[0].number}, the newest.</span>
        </div>
    );
}

function CrashDetail({ crash, project, actions }: { crash: Crash; project: string; actions: CrashActions }) {
    const writable = actions.canChange(crash);
    const projectVersions = versionCounts(crash.versions?.project);
    const minecraft = versionCounts(crash.versions?.minecraft);
    const issue = crash.issue;
    const detail = useCrash(crash.fingerprint);
    const unignore = useStopIgnoring();
    const off = hidden(crash);
    return (
        <Panel className="flex flex-col gap-3">
            <div className="flex min-w-0 items-center gap-2">
                <Fingerprint className="size-4 shrink-0" />
                <span className="truncate font-semibold">{shortException(crash.exception)}</span>
                <Hash fingerprint={crash.fingerprint} />
                <span className="ml-auto">
                    {crash.came_back ? (
                        <Tag tone="amber" square icon={<Undo2 />}>
                            Came back
                        </Tag>
                    ) : off ? (
                        <Tag tone="gray" square icon={<EyeOff />}>
                            Ignored
                        </Tag>
                    ) : issue ? (
                        <Tag tone={issue.state === "open" ? "green" : "gray"} square>
                            {issueRef(issue)}
                        </Tag>
                    ) : (
                        <Tag tone="amber" square>
                            No issue yet
                        </Tag>
                    )}
                </span>
            </div>
            <p className="-mt-1.5 text-xs text-muted-foreground">
                {project} · first seen {shortDay(crash.first_seen_at)} · last seen {ago(crash.last_seen_at)} · {plural(crash.tickets_30d, "ticket", "tickets")},{" "}
                {plural(crash.players, "player", "players")}
            </p>
            {crash.came_back && crash.ignored_at && (
                <p className="text-[13px] leading-[18px]">
                    {crash.ignored_by?.username ?? "Someone"} ignored this on {shortDay(crash.ignored_at)}. It got{" "}
                    {plural(crash.tickets_since_ignored ?? crash.tickets_7d, "new ticket", "new tickets")} in the last 7 days, so it's back on the list.
                </p>
            )}
            {off && <p className="text-[13px] leading-[18px]">{ignoredLine(crash)}</p>}
            {issue && (
                <p className="flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px]">
                    <span className="min-w-0 truncate">
                        Linked to {issueRef(issue)}: {issue.title}
                    </span>
                    {issue.url && (
                        <a href={issue.url} target="_blank" rel="noreferrer" className="shrink-0 text-muted-foreground hover:text-foreground" aria-label="Open the issue on GitHub">
                            <ExternalLink className="size-3.5" />
                        </a>
                    )}
                </p>
            )}
            {(writable || (!issue && actions.canFile)) && (
                <div className="flex flex-wrap gap-1.5">
                    {!issue && actions.canFile && (
                        <Button size="sm" disabled={!crash.newest_ticket_id} onClick={() => actions.onFile(crash)}>
                            <Github />
                            File issue
                        </Button>
                    )}
                    {writable && (
                        <Button variant="outline" size="sm" onClick={() => actions.onLink(crash)}>
                            <Link2 />
                            Link to issue
                        </Button>
                    )}
                    {writable && !off && (
                        <Button variant="ghost" size="sm" onClick={() => actions.onIgnore(crash)}>
                            <EyeOff />
                            {crash.came_back ? "Ignore again" : "Ignore"}
                        </Button>
                    )}
                    {writable && off && (
                        <Button variant="ghost" size="sm" disabled={unignore.busy} onClick={() => unignore.stop(crash)}>
                            <Eye />
                            Stop ignoring
                        </Button>
                    )}
                </div>
            )}
            <div className="flex flex-col gap-1.5">
                <Label>Frames</Label>
                <Frames crash={crash} />
                <span className="text-xs text-muted-foreground">
                    The top 5 frames in Polyfrost and bundled packages. Line numbers, lambda suffixes and mixin prefixes are removed.
                </span>
            </div>
            {(projectVersions.length > 0 || minecraft.length > 0) && (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    {projectVersions.length > 0 && (
                        <div className="flex min-w-0 flex-col gap-1.5">
                            <Label>{project}</Label>
                            <HBars
                                columns="56px minmax(0,1fr) 28px"
                                rows={projectVersions.map(([version, count]) => ({ key: version, label: version, value: count }))}
                            />
                        </div>
                    )}
                    {minecraft.length > 0 && (
                        <div className="flex min-w-0 flex-col gap-1.5">
                            <Label>Minecraft</Label>
                            <HBars
                                columns="56px minmax(0,1fr) 28px"
                                rows={minecraft.map(([version, count]) => ({ key: version, label: version, value: count }))}
                            />
                        </div>
                    )}
                </div>
            )}
            {crash.newest_ticket_id && <NewestTickets tickets={detail.data?.newest_tickets} pending={detail.isPending} />}
        </Panel>
    );
}

function groupCrashes(crashes: Crash[], projects: Project[] | undefined): Group[] {
    const map = new Map<string, Group>();
    for (const crash of crashes) {
        const key = crash.project_id ?? "";
        const group = map.get(key) ?? { key, name: projectName(projects, crash.project_id), crashes: [], tickets: 0 };
        group.crashes.push(crash);
        group.tickets += crash.tickets_7d;
        map.set(key, group);
    }
    return [...map.values()].sort((a, b) => b.tickets - a.tickets || a.name.localeCompare(b.name));
}

function ScopeChip({
    access,
    projects,
    mine,
    value,
    onChange,
}: {
    access: SupportAccess;
    projects: Project[];
    mine: Project[];
    value: string | null;
    onChange: (value: string | null) => void;
}) {
    if (access.devOnly) {
        const only = mine.length === 1 ? mine[0] : null;
        return (
            <span className="flex flex-wrap items-center gap-2">
                {only ? (
                    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-input/30 px-2.5 text-[13px] font-medium whitespace-nowrap">
                        <Lock className="size-3.5" />
                        Project
                        <span className="border-l pl-1.5 font-normal">{only.name}</span>
                    </span>
                ) : (
                    <FilterChip
                        label="Project"
                        value={value ? [value] : []}
                        options={mine.map((project) => ({ value: project.id, label: project.name }))}
                        onChange={(next) => onChange(next[0] ?? null)}
                    />
                )}
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Lock className="size-3" />
                    Only the projects you maintain
                </span>
            </span>
        );
    }
    return (
        <FilterChip
            label="Project"
            value={value ? [value] : []}
            options={projects.map((project) => ({ value: project.id, label: project.name }))}
            onChange={(next) => onChange(next[0] ?? null)}
        />
    );
}

function emptyText(tab: CrashTab, projectLabel: string | null): { title: string; description: string } {
    if (tab === "none") return { title: "Nothing to file", description: "Every crash here is linked to an issue." };
    if (tab === "linked") return { title: "No linked crashes", description: "No crash is linked to an issue yet." };
    if (tab === "ignored") return { title: "Nothing ignored", description: "No crash is hidden right now." };
    return {
        title: "No crashes yet",
        description: projectLabel
            ? `No ${projectLabel} ticket has a crash report or a log with a stack trace yet.`
            : "No ticket has a crash report or a log with a stack trace yet.",
    };
}

export function CrashesPage() {
    const search = useSearch({ from: "/support/crashes" });
    const navigate = useNavigate({ from: "/support/crashes" });
    const access = useSupportAccess();
    useTopBarItems({ status: false });
    const projectsQuery = useProjects();
    const projects = useMemo(() => (projectsQuery.data ?? []).filter((project) => !project.archived), [projectsQuery.data]);
    const mine = useMemo(() => projects.filter((project) => maintains(project, access)), [projects, access]);
    const tab: CrashTab = search.tab ?? "all";
    const project = search.project ?? null;
    const crashes = useCrashes(project, tab);
    const [linking, setLinking] = useState<Crash | null>(null);
    const [ignoring, setIgnoring] = useState<Crash | null>(null);
    const newestTicket = useNewestTicket();

    const items = useMemo(() => {
        const seen = new Set<string>();
        return (crashes.data?.pages ?? [])
            .flatMap((page) => page.items)
            .filter((crash) => {
                if (seen.has(crash.fingerprint)) return false;
                seen.add(crash.fingerprint);
                return true;
            });
    }, [crashes.data]);
    const groups = useMemo(() => groupCrashes(items, projectsQuery.data), [items, projectsQuery.data]);
    const counts = crashes.data?.pages[0]?.counts;
    const ordered = tab === "ignored" ? items : groups.flatMap((group) => group.crashes);
    const listed = ordered.find((crash) => crash.fingerprint === search.fingerprint) ?? null;
    const single = useCrash(search.fingerprint && !listed && crashes.isSuccess ? search.fingerprint : null);
    const selected = listed ?? single.data?.item ?? ordered[0] ?? null;
    const projectLabel = project ? projectName(projectsQuery.data, project) : access.devOnly && mine.length === 1 ? mine[0].name : null;

    const setSearch = (next: Partial<typeof search>) =>
        void navigate({ search: (previous) => ({ ...previous, ...next }), replace: true });

    const actions: CrashActions = {
        canFile: access.manage,
        canChange: (crash) => canChange(crash, access, projectsQuery.data),
        onFile: (crash) => {
            if (!crash.newest_ticket_id) return;
            newestTicket(crash.fingerprint).then(
                (ticketId) => {
                    if (ticketId) void navigate({ to: "/support/tickets/$ticketId", params: { ticketId }, search: { file: "issue" } });
                    else toast.error("You can't open any of the tickets with this crash.");
                },
                () => toast.error("Couldn't load the tickets with this crash."),
            );
        },
        onLink: setLinking,
        onIgnore: setIgnoring,
    };

    const empty = emptyText(tab, projectLabel);
    const noScope = access.devOnly && projectsQuery.isSuccess && mine.length === 0;

    return (
        <Page className="max-w-none">
            <PageHeader
                title="Crashes"
                description="Crash reports and logs with a stack trace, grouped by fingerprint. Most tickets in the last 7 days first."
                actions={
                    <>
                        <ScopeChip
                            access={access}
                            projects={projects}
                            mine={mine}
                            value={search.project ?? null}
                            onChange={(value) => setSearch({ project: value ?? undefined, fingerprint: undefined })}
                        />
                        <Button
                            variant="outline"
                            size="icon-sm"
                            aria-label="Refresh"
                            disabled={crashes.isFetching}
                            onClick={() => void crashes.refetch()}
                        >
                            {crashes.isFetching && !crashes.isPending ? <Spinner /> : <RefreshCw />}
                        </Button>
                    </>
                }
            />
            <div className="-mt-2 flex flex-wrap items-center gap-3">
                <SegTabs
                    label="Crashes"
                    items={CRASH_TABS.map((item) => ({ id: item.id, label: item.label, count: tabCount(counts, item.id) }))}
                    value={tab}
                    onChange={(next) => setSearch({ tab: next === "all" ? undefined : next, fingerprint: undefined })}
                />
                <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Info className="size-3 shrink-0" />
                    Ignored crashes come back after {RETURN_AFTER} new tickets in 7 days.
                </span>
            </div>
            {noScope ? (
                <EmptyBlock
                    dashed
                    icon={<Fingerprint />}
                    title="No projects to show"
                    description="You don't maintain any projects yet, so there are no crashes to show."
                />
            ) : (
                <QueryState
                    query={{ isPending: crashes.isPending, error: crashes.isFetchNextPageError ? null : crashes.error, data: crashes.data }}
                    what="Crashes"
                    rows={6}
                >
                    {items.length === 0 && !selected ? (
                        <EmptyBlock dashed icon={<Fingerprint />} title={empty.title} description={empty.description} />
                    ) : (
                        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_500px]">
                            <div className="flex min-w-0 flex-col gap-3">
                                {items.length === 0 ? (
                                    <EmptyBlock dashed icon={<Fingerprint />} title={empty.title} description={empty.description} />
                                ) : tab === "ignored" ? (
                                    <IgnoredList
                                        crashes={items}
                                        selected={selected?.fingerprint ?? null}
                                        onSelect={(crash) => setSearch({ fingerprint: crash.fingerprint })}
                                        actions={actions}
                                    />
                                ) : (
                                    <CrashTable
                                        groups={groups}
                                        selected={selected?.fingerprint ?? null}
                                        onSelect={(crash) => setSearch({ fingerprint: crash.fingerprint })}
                                        actions={actions}
                                    />
                                )}
                                {crashes.hasNextPage && (
                                    <div className="flex justify-center">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={crashes.isFetchingNextPage}
                                            onClick={() => void crashes.fetchNextPage()}
                                        >
                                            {crashes.isFetchingNextPage && <Spinner />}
                                            Load more
                                        </Button>
                                    </div>
                                )}
                                {crashes.isFetchNextPageError && <ErrorNote error={crashes.error} />}
                            </div>
                            {selected && (
                                <CrashDetail
                                    key={selected.fingerprint}
                                    crash={selected}
                                    project={projectName(projectsQuery.data, selected.project_id)}
                                    actions={actions}
                                />
                            )}
                        </div>
                    )}
                </QueryState>
            )}
            <LinkCrashDialog crash={linking} onClose={() => setLinking(null)} />
            <IgnoreCrashDialog crash={ignoring} onClose={() => setIgnoring(null)} />
        </Page>
    );
}
