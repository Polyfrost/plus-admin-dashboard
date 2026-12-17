import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CircleDot, Cpu, ExternalLink, Gamepad2, Github, Monitor, Package, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { isSupportError, supportKey, supportRequest, supportText, ticketPath } from "@/lib/support/api";
import { suspectedLabel } from "@/lib/support/format";
import type { Issue, IssueFields, Project, StaffAttachment, TicketDetail } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { ISSUE_INVALIDATE, ticketCount, useIssues } from "@/components/support/issues/data";
import { contentPath } from "@/components/support/ticket/attachments/files";
import { useTicket } from "@/components/support/ticket/context";
import { useAction, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField } from "@/components/support/ticket/sidebar/fields";

const PERSONAL = "This may hold personal data, like a player name, an ID or a server address. Remove it and try again.";
const LOG_LINES = 10;
const SHOWN_LINES = 2;
const STOP_WORDS = new Set(["the", "and", "with", "when", "for", "not", "game", "any", "after", "from", "into", "this", "that", "doesn", "don", "can", "crash", "crashes"]);

type FieldKey = keyof IssueFields | "repo";
type VersionIcon = "package" | "monitor" | "cpu" | "gamepad";

interface VersionChip {
    icon: VersionIcon;
    text: string;
}

interface Outcome {
    kind: "draft" | "unrecorded";
    url?: string | null;
    number?: number | null;
}

interface LogExcerpt {
    start: number;
    lines: string[];
}

const CHIP_ICONS: Record<VersionIcon, ReactNode> = {
    package: <Package />,
    monitor: <Monitor />,
    cpu: <Cpu />,
    gamepad: <Gamepad2 />,
};

function noteField(notes: string | null, keys: string[]): string {
    if (!notes) return "";
    for (const line of notes.split("\n")) {
        const match = line.match(/^\s*(?:[-*]\s*)?\**([A-Za-z ]+?)\**\s*:\s*(.+)$/);
        if (match && keys.includes(match[1].trim().toLowerCase())) return match[2].trim();
    }
    return "";
}

function modVersion(ticket: TicketDetail, project: Project | undefined): string | null {
    if (!project) return null;
    const mods = ticket.client_info?.polyfrost_mods ?? [];
    const hit = mods.find((mod) => project.mod_ids.includes(mod.id));
    return hit ? `${project.name} ${hit.version}` : null;
}

function versionChips(ticket: TicketDetail, project: Project | undefined): VersionChip[] {
    const info = ticket.client_info ?? {};
    const log = ticket.log_summary ?? {};
    const chips: VersionChip[] = [];
    const mod = modVersion(ticket, project) ?? suspectedLabel(log);
    if (mod) chips.push({ icon: "package", text: mod });
    const game = [info.mc_version ?? log.minecraft_version, info.loader ?? log.loader, info.loader_version ?? log.loader_version].filter(Boolean).join(" ");
    if (game) chips.push({ icon: "package", text: game });
    const os = info.os ?? log.os;
    const java = log.java ?? info.java;
    const system = [os, java && `Java ${java}`].filter(Boolean).join(" · ");
    if (system) chips.push({ icon: "monitor", text: system });
    const renderer = info.renderer ?? log.renderer;
    if (renderer) chips.push({ icon: "monitor", text: /^vulkan$/i.test(renderer) ? "Vulkan" : /^opengl$/i.test(renderer) ? "OpenGL" : renderer });
    const gpu = [info.gpu_vendor, info.gpu_model].filter(Boolean).join(" ") || log.gpu;
    if (gpu) chips.push({ icon: "cpu", text: gpu });
    if (info.instance_type === "bundle") chips.push({ icon: "gamepad", text: "OneClient bundle" });
    else if (info.launcher) chips.push({ icon: "gamepad", text: info.instance_type ? `${info.launcher}, ${info.instance_type} instance` : info.launcher });
    return chips;
}

function parseSteps(text: string): string[] {
    return text
        .split("\n")
        .map((line) => line.replace(/^\s*\d+[.)]\s*/, "").trim())
        .filter(Boolean);
}

function parseOutcome(text: string): { expected: string; actual: string } {
    let expected = "";
    let actual = "";
    for (const line of text.split("\n")) {
        const match = line.match(/^\s*(expected|actual)\s*:\s*(.*)$/i);
        if (!match) continue;
        if (match[1].toLowerCase() === "expected") expected = match[2].trim();
        else actual = match[2].trim();
    }
    return { expected, actual };
}

function words(text: string): Set<string> {
    return new Set(
        text
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((word) => word.length >= 3 && !STOP_WORDS.has(word)),
    );
}

function similarIssue(issues: Issue[] | undefined, repo: string, text: string, linked: string[]): Issue | null {
    if (!issues) return null;
    const mine = words(text);
    let best: { issue: Issue; score: number } | null = null;
    for (const issue of issues) {
        if (issue.repo !== repo || linked.includes(issue.id) || issue.gone_at) continue;
        const score = [...words(issue.title)].filter((word) => mine.has(word)).length;
        if (score >= 2 && (!best || score > best.score)) best = { issue, score };
    }
    return best?.issue ?? null;
}

function shortFrame(line: string): string {
    const frame = line.match(/^(\s*at\s+)([\w.$<>]+)\(([^:)]*):(\d+)\)\s*$/);
    if (!frame) return line.replace(/\t/g, "    ");
    const parts = frame[2].split(".");
    const name = parts.length > 3 ? `\u2026${parts.slice(-3).join(".")}` : frame[2];
    return `${frame[1].replace(/\t/g, "    ")}${name}(\u2026:${frame[4]})`;
}

function excerpt(text: string): LogExcerpt | null {
    const lines = text.split(/\r?\n/);
    const first = lines.findIndex((line) => /(Exception|Error)(:|$)|^\s*Caused by:/.test(line) && !/\/(INFO|WARN|DEBUG)\]/.test(line));
    if (first < 0) return null;
    return { start: first + 1, lines: lines.slice(first, first + LOG_LINES) };
}

function useLogExcerpt(attachment: StaffAttachment | undefined) {
    const session = useSession();
    return useQuery({
        queryKey: supportKey(session.env, "issue-log", attachment?.id),
        queryFn: async () => excerpt(await supportText(session, contentPath(attachment!.id))),
        enabled: !!attachment,
        staleTime: Infinity,
    });
}

export function IssueDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket } = useTicket();
    const projects = useProjects();
    const primary = projects.data?.find((project) => project.id === ticket.project_ids[0]);
    const [preview, setPreview] = useState(false);
    const persona = ticket.persona ?? "Frost";
    const prefilled = !!(ticket.agent_notes || ticket.log_summary);

    const change = (next: boolean) => {
        if (!next) setPreview(false);
        onOpenChange(next);
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={change}
            width={760}
            align="start"
            autoFocus={false}
            className="grid-cols-[minmax(0,1fr)]"
            title="Create GitHub issue"
            description={prefilled ? `Prefilled from ${persona}'s notes and the log summary.` : "Fill in the template. Nothing that identifies the player goes to GitHub."}
        >
            {open && (
                <IssueForm
                    key={`${ticket.id}-${primary?.id ?? "none"}`}
                    primary={primary}
                    projects={projects.data ?? []}
                    preview={preview}
                    setPreview={setPreview}
                    onDone={() => change(false)}
                />
            )}
        </InsetDialog>
    );
}

function IssueForm({
    primary,
    projects,
    preview,
    setPreview,
    onDone,
}: {
    primary: Project | undefined;
    projects: Project[];
    preview: boolean;
    setPreview: (preview: boolean) => void;
    onDone: () => void;
}) {
    const { ticket } = useTicket();
    const action = useAction();

    const initial = useMemo(() => {
        const notes = ticket.agent_notes;
        const steps = noteField(notes, ["steps", "steps to reproduce"])
            .split(/\s*;\s*|\s*->\s*/)
            .filter(Boolean)
            .map((step, index) => `${index + 1}. ${step}`)
            .join("\n");
        const expected = noteField(notes, ["expected"]);
        const actual = noteField(notes, ["actual"]);
        return {
            title: noteField(notes, ["issue title", "title"]) || ticket.subject,
            summary: noteField(notes, ["problem", "summary"]),
            areas: noteField(notes, ["likely cause", "cause", "likely problem areas"]),
            steps,
            outcome: `Expected: ${expected}\nActual: ${actual}`,
            chips: versionChips(ticket, primary),
        };
    }, [ticket, primary]);

    const repos = [...new Set(projects.map((project) => project.github_repo).filter((value): value is string => !!value))];
    const [repo, setRepo] = useState(primary?.github_repo ?? repos[0] ?? "");
    const [title, setTitle] = useState(initial.title);
    const [summary, setSummary] = useState(initial.summary);
    const [steps, setSteps] = useState(initial.steps);
    const [outcomeText, setOutcomeText] = useState(initial.outcome);
    const [chips, setChips] = useState(initial.chips);
    const [newVersion, setNewVersion] = useState("");
    const [areas, setAreas] = useState(initial.areas);
    const [logOpen, setLogOpen] = useState(false);
    const [fieldError, setFieldError] = useState<{ field: FieldKey; message: string } | null>(null);
    const [outcome, setOutcome] = useState<Outcome | null>(null);

    const logAttachment = ticket.attachments.find(
        (attachment) =>
            (attachment.kind === "log" || attachment.kind === "crash_report") &&
            !attachment.gone_at &&
            (!ticket.log_summary?.attachment_id || attachment.id === ticket.log_summary.attachment_id),
    );
    const log = useLogExcerpt(logAttachment);
    const issues = useIssues({ state: "open", project: primary?.id }, !!primary);
    const similar = similarIssue(
        issues.data,
        repo,
        [title, summary, ticket.subject, ...(ticket.log_summary?.signatures ?? [])].join(" "),
        (ticket.issues ?? []).map((issue) => issue.id),
    );
    const similarCount = ticketCount(similar);

    const stepList = parseSteps(steps);
    const { expected, actual } = parseOutcome(outcomeText);
    const versionList = [...chips.map((chip) => chip.text), newVersion.trim()].filter(Boolean);
    const versions = versionList.join("\n");
    const addVersion = () => {
        const text = newVersion.trim();
        if (!text) return;
        setChips((current) => (current.some((chip) => chip.text === text) ? current : [...current, { icon: "package", text }]));
        setNewVersion("");
    };
    const logText = log.data ? log.data.lines.join("\n") : null;
    const valid = !!repo && !!title.trim() && !!summary.trim() && stepList.length > 0 && !!expected && !!actual && !!versions;

    const errorFor = (field: FieldKey) => (fieldError?.field === field ? fieldError.message : undefined);
    const outcomeError =
        errorFor("expected") ?? errorFor("actual") ?? (outcomeText.trim() && (!expected || !actual) ? 'Start one line with "Expected:" and one with "Actual:".' : undefined);

    const link = async (issue: Issue) => {
        const result = await action.run(
            "link",
            (session) => supportRequest(session, "POST", `/admin/support/issues/${issue.id}/tickets/${ticket.id}`),
            ISSUE_INVALIDATE,
        );
        if (result.ok) {
            toast.success(`Linked to ${issue.repo} #${issue.number}.`);
            onDone();
        }
    };

    const submit = async () => {
        setFieldError(null);
        setOutcome(null);
        const fields: IssueFields = {
            title: title.trim(),
            summary: summary.trim(),
            steps: stepList,
            expected,
            actual,
            versions,
            logs: logText,
            log_attachment_id: logAttachment?.id ?? null,
            problem_areas: areas.trim() || null,
        };
        const result = await action.run(
            "file",
            (session) => supportRequest<Issue>(session, "POST", ticketPath(ticket.id, "/github-issue"), { repo, fields }),
            [["issues"]],
        );
        if (result.ok) {
            const issue = result.value;
            toast.success(issue?.number ? `Filed ${issue.repo} #${issue.number}.` : "Issue saved.");
            onDone();
            return;
        }
        const error = result.error;
        if (isSupportError(error, "personal_data")) {
            const field = typeof error.body.field === "string" ? (error.body.field as FieldKey) : null;
            if (field) {
                setPreview(false);
                setFieldError({ field, message: PERSONAL });
                action.setError(null);
            }
        } else if (isSupportError(error, "repo_not_allowed")) {
            setPreview(false);
            setFieldError({ field: "repo", message: error.message });
            action.setError(null);
        } else if (isSupportError(error, "github_unavailable")) {
            setOutcome({ kind: "draft" });
        } else if (isSupportError(error, "filed_not_recorded")) {
            setOutcome({
                kind: "unrecorded",
                url: typeof error.body.url === "string" ? error.body.url : null,
                number: typeof error.body.number === "number" ? error.body.number : null,
            });
        }
    };

    const body = [
        `### Summary\n${summary.trim()}`,
        `### Steps to reproduce\n${stepList.map((step, index) => `${index + 1}. ${step}`).join("\n")}`,
        `### Expected\n${expected}`,
        `### Actual\n${actual}`,
        `### Affected versions\n${versionList.map((text) => `- ${text}`).join("\n")}`,
        logText && `### Logs\n<details><summary>${logAttachment?.file_name ?? "Log"}</summary>\n\n\`\`\`\n${logText}\n\`\`\`\n</details>`,
        areas.trim() && `### Likely problem areas\n${areas.trim()}`,
        `---\nSupport ticket #${ticket.number}`,
    ]
        .filter(Boolean)
        .join("\n\n");

    const optional = (label: string) => (
        <span>
            {label} <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
    );

    return (
        <>
            {preview ? (
                <div className="flex flex-col gap-1.5">
                    <span className="text-sm leading-5 font-medium">
                        {repo} · {title.trim()}
                    </span>
                    <pre className="max-h-[60svh] overflow-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap">{body}</pre>
                    <span className="text-xs text-muted-foreground">The backend adds the labels and the panel link when it files the issue.</span>
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {similar && (
                        <div className="grid grid-cols-[auto_1fr_auto] items-start gap-x-2 rounded-lg border bg-card px-2.5 py-2 text-sm">
                            <CircleDot className="mt-0.5 size-4 text-primary" />
                            <span className="font-medium">
                                Similar open issue: #{similar.number} {similar.title}
                            </span>
                            <span className="row-span-2 flex items-center self-center">
                                <Button variant="outline" size="sm" disabled={action.busy !== null} onClick={() => void link(similar)}>
                                    {action.busy === "link" && <Spinner />}
                                    Link instead
                                </Button>
                            </span>
                            <span className="col-start-2 text-[13px] text-muted-foreground">
                                {similarCount
                                    ? `${similarCount} ${similarCount === 1 ? "ticket" : "tickets"} linked. Linking adds this ticket to the count.`
                                    : "Linking adds this ticket to it."}
                            </span>
                        </div>
                    )}

                    <div className="flex items-start gap-3">
                        <FormField label="Repository" htmlFor="issue-repo" error={errorFor("repo")} className="w-[220px] shrink-0">
                            <Select value={repo} onValueChange={setRepo}>
                                <SelectTrigger id="issue-repo" className="w-full [&>[data-slot=select-value]]:flex-1" aria-invalid={!!errorFor("repo")}>
                                    <Github className="text-muted-foreground" />
                                    <SelectValue placeholder="Pick a repository" />
                                </SelectTrigger>
                                <SelectContent>
                                    {repos.map((value) => (
                                        <SelectItem key={value} value={value}>
                                            {value}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </FormField>
                        <FormField label="Title" htmlFor="issue-title" error={errorFor("title")} className="flex-1">
                            <Input
                                id="issue-title"
                                value={title}
                                onChange={(event) => setTitle(event.target.value)}
                                maxLength={256}
                                aria-invalid={!!errorFor("title")}
                            />
                        </FormField>
                    </div>

                    <FormField label="Summary" htmlFor="issue-summary" error={errorFor("summary")}>
                        <Textarea
                            id="issue-summary"
                            value={summary}
                            onChange={(event) => setSummary(event.target.value)}
                            placeholder="What breaks, and when."
                            className="min-h-11"
                            aria-invalid={!!errorFor("summary")}
                        />
                    </FormField>

                    <div className="flex items-start gap-3">
                        <FormField label="Steps to reproduce" htmlFor="issue-steps" error={errorFor("steps")} className="flex-1">
                            <Textarea
                                id="issue-steps"
                                value={steps}
                                onChange={(event) => setSteps(event.target.value)}
                                placeholder={"1. Open the inventory\n2. …"}
                                className="min-h-[68px]"
                                aria-invalid={!!errorFor("steps")}
                            />
                        </FormField>
                        <FormField label="Expected / actual" htmlFor="issue-outcome" error={outcomeError} className="flex-1">
                            <Textarea
                                id="issue-outcome"
                                value={outcomeText}
                                onChange={(event) => setOutcomeText(event.target.value)}
                                className="min-h-[68px]"
                                aria-invalid={!!outcomeError}
                            />
                        </FormField>
                    </div>

                    <FormField
                        label="Affected versions"
                        htmlFor="issue-version"
                        help={
                            initial.chips.length > 0
                                ? "From the game info and the log summary. Add anything that's missing."
                                : "This ticket has no game info or log summary, so add the versions yourself."
                        }
                        error={errorFor("versions")}
                    >
                        {chips.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                                {chips.map((chip, index) => (
                                    <span
                                        key={`${chip.text}-${index}`}
                                        className="group inline-flex h-[22px] items-center gap-[5px] rounded-[6px] border px-2 text-xs whitespace-nowrap [&>svg]:size-3 [&>svg]:shrink-0 [&>svg]:text-muted-foreground"
                                    >
                                        {CHIP_ICONS[chip.icon]}
                                        {chip.text}
                                        <button
                                            type="button"
                                            aria-label={`Remove ${chip.text}`}
                                            onClick={() => setChips((current) => current.filter((_, position) => position !== index))}
                                            className="-mr-1 hidden rounded-sm text-muted-foreground group-focus-within:inline-flex group-hover:inline-flex hover:text-foreground"
                                        >
                                            <X className="size-3" />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}
                        <div className="flex items-center gap-2">
                            <Input
                                id="issue-version"
                                value={newVersion}
                                onChange={(event) => setNewVersion(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter") {
                                        event.preventDefault();
                                        addVersion();
                                    }
                                }}
                                placeholder="PolySprint 1.2.0, Minecraft 1.21.11 Fabric"
                                maxLength={200}
                                aria-invalid={!!errorFor("versions")}
                            />
                            <Button variant="outline" disabled={!newVersion.trim()} onClick={addVersion}>
                                Add
                            </Button>
                        </div>
                    </FormField>

                    <div className="flex items-start gap-3">
                        <FormField
                            label="Logs"
                            className="flex-1"
                            error={errorFor("logs")}
                            help={
                                log.data
                                    ? `${log.data.lines.length} of up to 100 lines from ${logAttachment?.file_name ?? "the log"}, collapsed on GitHub.`
                                    : undefined
                            }
                        >
                            <LogBlock
                                attachment={logAttachment}
                                loading={log.isPending && !!logAttachment}
                                excerpt={log.data ?? null}
                                open={logOpen}
                                onToggle={() => setLogOpen((value) => !value)}
                            />
                        </FormField>
                        <FormField
                            label={optional("Likely problem areas")}
                            htmlFor="issue-areas"
                            help="As rough as you like. Leave it empty if you're not sure."
                            error={errorFor("problem_areas")}
                            className="flex-1"
                        >
                            <Textarea
                                id="issue-areas"
                                value={areas}
                                onChange={(event) => setAreas(event.target.value)}
                                placeholder="Inventory item rendering, ItemRenderMixin"
                                className="min-h-11"
                                aria-invalid={!!errorFor("problem_areas")}
                            />
                        </FormField>
                    </div>

                    <div className="flex flex-col gap-1.5 text-sm">
                        <span className="leading-5 font-medium">Ticket</span>
                        <span>
                            Support ticket #{ticket.number} <span className="text-muted-foreground">· links to the panel</span>
                        </span>
                    </div>
                </div>
            )}

            {outcome?.kind === "draft" && (
                <div role="alert" className="flex flex-col gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
                    <span>GitHub didn't take the issue, so it was saved as a draft. The ticket is on hold until someone files it.</span>
                    <Link to="/issues" search={{ view: "drafts" }} className="self-start text-primary hover:underline">
                        Open Issues
                    </Link>
                </div>
            )}
            {outcome?.kind === "unrecorded" && (
                <div role="alert" className="flex flex-col gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
                    <span>The issue is on GitHub, but the ticket couldn't be updated. Resolve the ticket by hand.</span>
                    {outcome.url && (
                        <a href={outcome.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 self-start text-primary hover:underline">
                            {outcome.number ? `Issue #${outcome.number}` : "Open the issue"}
                            <ExternalLink className="size-3" />
                        </a>
                    )}
                </div>
            )}
            {!outcome && <ErrorNote error={action.error} />}

            <div className="-mx-4 -mb-4 flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t bg-muted/50 p-4">
                <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ShieldCheck className="size-3 shrink-0" />
                    Labels: support, bug. No player names, IDs, IPs or screenshots.
                </span>
                {!outcome && (
                    <Button variant="ghost" onClick={() => setPreview(!preview)}>
                        {preview ? "Edit fields" : "Preview body"}
                    </Button>
                )}
                <Button variant="outline" onClick={onDone}>
                    {outcome ? "Close" : "Cancel"}
                </Button>
                {!outcome && (
                    <Button onClick={() => void submit()} disabled={!valid || action.busy !== null}>
                        {action.busy === "file" ? <Spinner /> : <Github />}
                        File issue
                    </Button>
                )}
            </div>
        </>
    );
}

function LogBlock({
    attachment,
    loading,
    excerpt,
    open,
    onToggle,
}: {
    attachment: StaffAttachment | undefined;
    loading: boolean;
    excerpt: LogExcerpt | null;
    open: boolean;
    onToggle: () => void;
}) {
    if (!attachment) return <span className="text-[13px] text-muted-foreground">No log on this ticket.</span>;
    if (loading) return <Spinner />;
    if (!excerpt) return <span className="text-[13px] text-muted-foreground">No error found in {attachment.file_name}. The issue links to it instead.</span>;
    const lines = open ? excerpt.lines : excerpt.lines.slice(0, SHOWN_LINES);
    const hidden = excerpt.lines.length - SHOWN_LINES;
    return (
        <div className="overflow-hidden rounded-lg bg-muted py-1.5 font-mono text-xs leading-5">
            {lines.map((line, index) => (
                <div key={index} className={cn("flex pr-3 whitespace-pre", index === 0 && "text-destructive")}>
                    <b className="w-[52px] shrink-0 pr-3.5 text-right font-normal text-muted-foreground select-none">{excerpt.start + index}</b>
                    <span className="min-w-0 overflow-hidden text-ellipsis whitespace-pre">{shortFrame(line)}</span>
                </div>
            ))}
            {hidden > 0 && (
                <button type="button" onClick={onToggle} className="pl-[52px] text-muted-foreground hover:text-foreground">
                    {open ? "Show less" : `+ ${hidden} ${hidden === 1 ? "line" : "lines"}, redacted`}
                </button>
            )}
        </div>
    );
}
