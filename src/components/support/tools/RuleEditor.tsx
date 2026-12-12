import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
    BarChart3,
    Calendar,
    Check,
    CircleAlert,
    CircleX,
    FlaskConical,
    ListFilter,
    Lock,
    Plus,
    RefreshCw,
    Regex,
    Timer,
    X,
    Zap,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SupportError, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { usePageCrumb } from "@/lib/support/crumbs";
import { CATEGORIES, REQUEST_KINDS, RESOLUTION_HINTS, categoryLabel, categoryShort } from "@/lib/support/copy";
import type { NewRule, RequestKind, Resolution, RuleMatch, RuleMode, RuleSet, RuleTestResult } from "@/lib/support/types";
import { Page } from "@/components/page";
import { ErrorNote, NotBuilt, QueryState, Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    AUTO_REPLY_LINE,
    FormField,
    LOG_BUDGET_MS,
    NONE,
    ReadOnlyBar,
    SET_RESOLUTIONS,
    TagInput,
    checkTags,
    isKnownConflict,
    joinNames,
    mayAuto,
    useMacros,
    useProjects,
    useRules,
    type RuleRow,
} from "@/components/support/tools/common";
import { RuleMarks } from "@/components/support/tools/RulesPage";
import { Badge, Notice, OptionCard, Panel, PickBox, SectionHead, Sparkline } from "@/components/support/tools/ui";

interface Form {
    name: string;
    enabled: boolean;
    categories: string[];
    keywords: string[];
    signatures: string[];
    mods: string[];
    firstOnly: boolean;
    macroId: string;
    priority: string;
    tags: string[];
    projects: string[];
    requests: RequestKind[];
    resolution: string;
    detail: string;
    mode: RuleMode;
}

function toForm(rule: RuleRow | null): Form {
    return {
        name: rule?.name ?? "",
        enabled: rule?.enabled ?? true,
        categories: rule?.match.categories ?? [],
        keywords: rule?.match.keywords ?? [],
        signatures: rule?.match.log_signatures ?? [],
        mods: rule?.match.log_mods ?? [],
        firstOnly: rule?.match.first_message_only ?? false,
        macroId: rule?.macro_id ?? NONE,
        priority: rule?.set?.priority === undefined ? NONE : String(rule.set.priority),
        tags: rule?.set?.tags ?? [],
        projects: rule?.set?.project_ids ?? [],
        requests: rule?.set?.requests ?? [],
        resolution: rule?.set?.resolution ?? NONE,
        detail: rule?.set?.resolution_detail ?? "",
        mode: rule?.mode ?? "suggest",
    };
}

function toMatch(form: Form): RuleMatch {
    const match: RuleMatch = { first_message_only: form.firstOnly };
    if (form.categories.length) match.categories = form.categories;
    if (form.keywords.length) match.keywords = form.keywords;
    const signatures = form.signatures.map((pattern) => pattern.trim()).filter(Boolean);
    if (signatures.length) match.log_signatures = signatures;
    if (form.mods.length) match.log_mods = form.mods;
    return match;
}

function toSet(form: Form): RuleSet | null {
    const set: RuleSet = {};
    if (form.priority !== NONE) set.priority = Number(form.priority);
    if (form.tags.length) set.tags = form.tags;
    if (form.projects.length) set.project_ids = form.projects;
    if (form.requests.length) set.requests = form.requests;
    if (form.resolution !== NONE) {
        set.resolution = form.resolution as Resolution;
        if (form.resolution === "third_party_mod" && form.detail.trim()) set.resolution_detail = form.detail.trim();
    }
    return Object.keys(set).length ? set : null;
}

function toBody(form: Form): NewRule & { set: RuleSet | null; macro_id: string | null; mode: RuleMode } {
    return {
        name: form.name.trim(),
        enabled: form.enabled,
        match: toMatch(form),
        set: toSet(form),
        macro_id: form.macroId === NONE ? null : form.macroId,
        mode: form.mode,
    };
}

interface Problems {
    name?: string;
    match?: string;
    mods?: string;
    detail?: string;
    macro?: string;
    tags?: string;
}

function hasMatch(form: Form): boolean {
    return form.categories.length > 0 || form.keywords.length > 0 || form.mods.length > 0 || form.signatures.some((pattern) => pattern.trim());
}

interface PatternProblem {
    index: number;
    detail: string;
}

function patternProblem(error: unknown): PatternProblem | null {
    if (!(error instanceof SupportError) || error.status !== 400) return null;
    const message = typeof error.body.message === "string" ? error.body.message : "";
    const found = /^log_signatures\[(\d+)\] isn't a valid pattern: ([\s\S]*)$/.exec(message);
    if (!found) return null;
    const detail = (/^error: (.+)$/m.exec(found[2])?.[1] ?? found[2]).trim().replace(/\.$/, "");
    return { index: Number(found[1]), detail };
}

function validate(form: Form): Problems {
    const problems: Problems = {};
    const name = form.name.trim();
    if (!name || name.length > 100) problems.name = "Give it a name of 1 to 100 characters.";
    if (!hasMatch(form)) problems.match = "Add at least one condition: categories, words, log signatures or mods.";
    const resolving = form.resolution !== NONE;
    const noMacro = form.macroId === NONE;
    if (form.mode === "suggest" && resolving && noMacro) {
        problems.macro = "A suggest rule needs a macro to set a resolution.";
    } else if (noMacro && !toSet(form)) {
        problems.macro = "Pick a macro, fields to set, or both.";
    }
    if (form.resolution === "third_party_mod") {
        if (form.mods.length === 0) problems.mods = "A rule that resolves as third_party_mod needs at least one mod here.";
        if (!form.detail.trim()) problems.detail = "Name the mod that caused it.";
    }
    const tags = checkTags(form.tags);
    if (tags) problems.tags = tags;
    return problems;
}

function modTitle(id: string): string {
    return id.charAt(0).toUpperCase() + id.slice(1);
}

function updatedText(rule: RuleRow): string {
    const days = Math.floor(Math.max(0, Date.now() - new Date(rule.updated_at).getTime()) / 86_400_000);
    const when = days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
    return `Rule · updated ${when}${rule.updated_by_name ? ` by ${rule.updated_by_name}` : ""}`;
}

export function RuleEditor({ id, onOpen }: { id: string; onOpen: (id: string | undefined) => void }) {
    const creating = id === "new";
    const rule = useSupportQuery<RuleRow>(["rules", id], creating ? null : `/admin/support/rules/${id}`);
    return (
        <Page className="max-w-none gap-4">
            {creating ? (
                <RuleForm rule={null} onOpen={onOpen} />
            ) : (
                <QueryState query={rule} what="This rule" rows={6}>
                    {rule.data && <RuleForm rule={rule.data} onOpen={onOpen} />}
                </QueryState>
            )}
        </Page>
    );
}

function RuleForm({ rule, onOpen }: { rule: RuleRow | null; onOpen: (id: string | undefined) => void }) {
    const access = useSupportAccess();
    const macros = useMacros();
    usePageCrumb(rule ? rule.name : "New rule");
    const [form, setForm] = useState<Form>(() => toForm(rule));
    const [touched, setTouched] = useState(false);
    const [more, setMore] = useState(() => {
        const start = toForm(rule);
        return start.priority !== NONE || start.projects.length > 0 || start.requests.length > 0;
    });

    const canAuto = mayAuto(access);
    const autoLocked = !!rule && rule.mode === "auto_reply" && !canAuto;
    const editable = access.manage && !autoLocked;
    const problems = validate(form);
    const hasProblems = Object.keys(problems).length > 0;
    const show = (key: keyof Problems) => (touched ? problems[key] : undefined);
    const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));

    const save = useSupportMutation(
        (session, body: ReturnType<typeof toBody>) =>
            rule
                ? supportRequest<RuleRow>(session, "PUT", `/admin/support/rules/${rule.id}`, body)
                : supportRequest<RuleRow>(session, "POST", "/admin/support/rules", body),
        [["rules"], ["macros"]],
    );
    const test = useSupportMutation((session, body: { match: RuleMatch; set: RuleSet | null; macro_id: string | null; days: number }) =>
        supportRequest<RuleTestResult>(session, "POST", "/admin/support/rules/test", body),
    );

    const submit = () => {
        setTouched(true);
        if (hasProblems || !editable) return;
        save.mutate(toBody(form), {
            onSuccess: (result) => {
                toast.success(rule ? "Rule saved." : "Rule added.");
                setForm(toForm(result));
                setTouched(false);
                if (!rule) onOpen(result.id);
            },
        });
    };

    const known = isKnownConflict({ mode: form.mode, match: toMatch(form), set: toSet(form) });
    const sortedMacros = useMemo(() => [...(macros.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [macros.data]);
    const savePattern = patternProblem(save.error);
    const badPattern = savePattern ?? patternProblem(test.error);
    const saveProblem = !savePattern && save.error instanceof SupportError && (save.error.status === 400 || save.error.status === 422);
    const slow = test.data && !test.isPending && test.data.slow_logs > 0 ? test.data : null;
    const blocked = hasProblems && touched;
    const setSignatures = (signatures: string[]) => {
        set("signatures", signatures);
        if (savePattern) save.reset();
        if (patternProblem(test.error)) test.reset();
    };

    return (
        <>
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex min-w-0 flex-col">
                    <div className="flex min-w-0 items-center gap-2">
                        <h1 className="truncate text-2xl font-semibold tracking-tight">{rule ? rule.name : "New rule"}</h1>
                        {rule ? (
                            <RuleMarks rule={rule} />
                        ) : (
                            known && (
                                <Badge tone="blue" sq>
                                    Known conflict
                                </Badge>
                            )
                        )}
                    </div>
                    {rule && <p className="mt-1 text-sm text-muted-foreground">{updatedText(rule)}</p>}
                </div>
                {editable && (
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" onClick={() => onOpen(undefined)}>
                            Cancel
                        </Button>
                        <Button onClick={submit} disabled={save.isPending || blocked}>
                            {save.isPending && <Spinner />}
                            Save
                        </Button>
                    </div>
                )}
            </div>

            {!access.manage && <ReadOnlyBar>Editing rules needs Manage support. You can still test this rule.</ReadOnlyBar>}
            {access.manage && autoLocked && (
                <ReadOnlyBar>This rule replies on its own, so changing it needs Manage support rules or Administrator.</ReadOnlyBar>
            )}

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_440px]">
                <div className="flex min-w-0 flex-col gap-3">
                    <div className="flex items-end gap-3">
                        <FormField label="Name" htmlFor="rule-name" error={show("name")} className="min-w-0 flex-1">
                            <Input
                                id="rule-name"
                                value={form.name}
                                disabled={!editable}
                                onChange={(event) => set("name", event.target.value)}
                                aria-invalid={!!show("name") || undefined}
                            />
                        </FormField>
                        <label className="flex h-8 items-center gap-2 text-[13px]">
                            <Switch checked={form.enabled} onCheckedChange={(on) => set("enabled", on)} disabled={!editable} />
                            {form.enabled ? "On" : "Off"}
                        </label>
                    </div>

                    <Panel>
                        <SectionHead
                            icon={<ListFilter />}
                            title="Match"
                            right={<span className="text-xs text-muted-foreground">Every condition set here must match</span>}
                        />
                        <div className="mt-3 flex flex-col gap-3">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <FormField label="Categories">
                                    <PickBox
                                        label="Categories"
                                        value={form.categories}
                                        onChange={(categories) => set("categories", categories)}
                                        options={CATEGORIES.map((value) => ({ value, label: categoryLabel(value) }))}
                                        disabled={!editable}
                                    />
                                </FormField>
                                <FormField label="Words" htmlFor="rule-words">
                                    <TagInput
                                        id="rule-words"
                                        value={form.keywords}
                                        onChange={(keywords) => set("keywords", keywords)}
                                        placeholder="Whole words, any case"
                                        disabled={!editable}
                                    />
                                </FormField>
                            </div>
                            {slow && (
                                <Notice tone="warn" icon={<Timer />} title={`Too slow on ${slow.slow_logs.toLocaleString()} of ${slow.logs_read.toLocaleString()} logs`}>
                                    This pattern took {slow.slowest_log_ms} ms
                                    {slow.slowest_ticket_number ? ` on #${slow.slowest_ticket_number}'s log` : ""}, over the {LOG_BUDGET_MS} ms budget. On a
                                    live ticket the rule would skip that log.
                                </Notice>
                            )}
                            <SignatureList
                                value={form.signatures}
                                onChange={setSignatures}
                                disabled={!editable}
                                slow={!!slow}
                                problem={badPattern}
                            />
                            <div className="grid gap-3 sm:grid-cols-2">
                                <FormField
                                    label="Mods in the log summary"
                                    error={show("mods")}
                                    hint={
                                        form.resolution === "third_party_mod" && form.mods.length > 0
                                            ? `${form.mods.length === 1 ? "It must be a mod" : form.mods.length === 2 ? "Both must be mods" : "Each must be a mod"} the player added. OneClient's own ${joinNames(form.mods.map(modTitle))} ${form.mods.length === 1 ? "is" : "are"} ours, so this rule skips them.`
                                            : "All of these must be in the log summary. Use mod IDs."
                                    }
                                >
                                    <TagInput
                                        id="rule-mods"
                                        value={form.mods}
                                        onChange={(mods) => set("mods", mods)}
                                        mono
                                        lowercase
                                        disabled={!editable}
                                        invalid={!!show("mods")}
                                    />
                                </FormField>
                                <Label className="h-8 self-start text-sm font-normal sm:mt-[26px]">
                                    <Checkbox checked={form.firstOnly} onCheckedChange={(on) => set("firstOnly", on === true)} disabled={!editable} />
                                    First message only
                                </Label>
                            </div>
                            {show("match") && <p className="text-sm text-destructive">{show("match")}</p>}
                        </div>
                    </Panel>

                    <Panel>
                        <SectionHead icon={<Zap />} title="When it matches" />
                        <div className="mt-3 flex flex-col gap-3">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <FormField label="Macro" error={show("macro")}>
                                    <Select value={form.macroId} onValueChange={(value) => set("macroId", value)} disabled={!editable}>
                                        <SelectTrigger aria-label="Macro" className="w-full justify-start [&>svg:last-child]:ml-auto" aria-invalid={!!show("macro") || undefined}>
                                            <Zap />
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value={NONE}>No macro, set fields only</SelectItem>
                                            {form.macroId !== NONE && !sortedMacros.some((macro) => macro.id === form.macroId) && (
                                                <SelectItem value={form.macroId}>A macro that's gone</SelectItem>
                                            )}
                                            {sortedMacros.map((macro) => (
                                                <SelectItem key={macro.id} value={macro.id}>
                                                    {macro.name}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </FormField>
                                <FormField label="Set tags" htmlFor="rule-tags" error={show("tags")}>
                                    <TagInput id="rule-tags" value={form.tags} onChange={(tags) => set("tags", tags)} mono disabled={!editable} />
                                </FormField>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <FormField
                                    label="Resolution"
                                    hint={
                                        form.resolution !== NONE && form.resolution !== "third_party_mod"
                                            ? RESOLUTION_HINTS[form.resolution as Resolution]
                                            : undefined
                                    }
                                >
                                    <Select value={form.resolution} onValueChange={(value) => set("resolution", value)} disabled={!editable}>
                                        <SelectTrigger aria-label="Resolution" className="w-full">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value={NONE}>None</SelectItem>
                                            {SET_RESOLUTIONS.map((value) => (
                                                <SelectItem key={value} value={value}>
                                                    <span className="font-mono text-[13px]">{value}</span>
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </FormField>
                                {form.resolution === "third_party_mod" && (
                                    <FormField
                                        label="Mod name"
                                        htmlFor="rule-detail"
                                        error={show("detail")}
                                        hint="Saved with the resolution, so stats can count each mod."
                                    >
                                        <Input
                                            id="rule-detail"
                                            value={form.detail}
                                            disabled={!editable}
                                            onChange={(event) => set("detail", event.target.value)}
                                            aria-invalid={!!show("detail") || undefined}
                                        />
                                    </FormField>
                                )}
                            </div>
                            {more ? (
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <FormField label="Priority">
                                        <Select value={form.priority} onValueChange={(value) => set("priority", value)} disabled={!editable}>
                                            <SelectTrigger aria-label="Priority" className="w-full">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value={NONE}>No change</SelectItem>
                                                <SelectItem value="0">Normal</SelectItem>
                                                <SelectItem value="1">High</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </FormField>
                                    <FormField label="Requests">
                                        <PickBox
                                            label="Requests"
                                            mono
                                            value={form.requests}
                                            onChange={(requests) => set("requests", requests as RequestKind[])}
                                            options={REQUEST_KINDS.map((kind) => ({ value: kind, label: kind }))}
                                            disabled={!editable}
                                        />
                                    </FormField>
                                    <ProjectsField value={form.projects} onChange={(projects) => set("projects", projects)} disabled={!editable} />
                                </div>
                            ) : (
                                editable && (
                                    <Button variant="ghost" size="xs" className="-ml-2 w-fit text-muted-foreground" onClick={() => setMore(true)}>
                                        <Plus />
                                        Priority, requests and projects
                                    </Button>
                                )
                            )}
                            <div role="radiogroup" aria-label="Mode" className="grid gap-2.5 sm:grid-cols-2">
                                <OptionCard
                                    selected={form.mode === "suggest"}
                                    disabled={!editable}
                                    onSelect={() => set("mode", "suggest")}
                                    title="Suggest"
                                    text="Shows the macro above the reply box with Send."
                                />
                                <OptionCard
                                    selected={form.mode === "auto_reply"}
                                    disabled={!editable || !canAuto}
                                    onSelect={() => set("mode", "auto_reply")}
                                    title={
                                        <>
                                            Auto reply
                                            {!canAuto && <Lock className="size-[13px]" />}
                                        </>
                                    }
                                    text={
                                        canAuto
                                            ? "Sends it as an auto message as soon as a ticket matches."
                                            : "Switching a rule to auto reply needs Manage support rules or Administrator."
                                    }
                                />
                            </div>
                            {!canAuto && editable && <p className="text-xs text-muted-foreground">You can still edit what this rule matches and suggests.</p>}
                            <p className="text-xs text-muted-foreground">Every auto reply ends with: "{AUTO_REPLY_LINE}"</p>
                        </div>
                    </Panel>

                    {saveProblem ? (
                        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                            The server didn't take this rule: {save.error?.message}
                        </div>
                    ) : (
                        <ErrorNote error={savePattern ? null : save.error} />
                    )}
                    {touched && hasProblems && <p className="text-sm text-destructive">Fix the fields marked above, then save again.</p>}
                </div>

                <div className="flex min-w-0 flex-col gap-3">
                    <TestPanel form={form} test={test} />
                    {rule && <HitsCard rule={rule} />}
                </div>
            </div>
        </>
    );
}

function SignatureList({
    value,
    onChange,
    disabled,
    slow,
    problem,
}: {
    value: string[];
    onChange: (next: string[]) => void;
    disabled: boolean;
    slow: boolean;
    problem: PatternProblem | null;
}) {
    const rows = value.length ? value : [""];
    const update = (index: number, text: string) => {
        const next = [...rows];
        next[index] = text;
        onChange(next);
    };
    const sent = [...new Set(rows.map((pattern) => pattern.trim()).filter(Boolean))];
    const bad = problem ? sent[problem.index] : undefined;
    const badRow = bad === undefined ? -1 : rows.findIndex((pattern) => pattern.trim() === bad);
    const first = problem
        ? badRow >= 0
            ? `Log signature ${badRow + 1} isn't a valid pattern: ${problem.detail}.`
            : `A log signature isn't a valid pattern: ${problem.detail}.`
        : null;
    return (
        <div className="flex flex-col gap-1.5">
            <Label>Log signatures</Label>
            {rows.map((pattern, index) => (
                <div key={index} className="relative flex items-center gap-1.5">
                    <Regex className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={pattern}
                        disabled={disabled}
                        onChange={(event) => update(index, event.target.value)}
                        placeholder="A regex, like Mod 'Iris' .+ requires .+ 'Sodium'"
                        aria-label={`Log signature ${index + 1}`}
                        aria-invalid={(bad !== undefined && pattern.trim() === bad) || undefined}
                        className="pl-8 font-mono"
                        spellCheck={false}
                    />
                    {!disabled && rows.length > 1 && (
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove log signature ${index + 1}`}
                            onClick={() => onChange(rows.filter((_, other) => other !== index))}
                        >
                            <X />
                        </Button>
                    )}
                </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2">
                {first ? (
                    <p className="text-xs text-destructive">{first}</p>
                ) : slow ? (
                    <p className="text-xs text-muted-foreground">Patterns with nested repeats are the usual cause. Anchor it or use a fixed word.</p>
                ) : (
                    <p className="text-xs text-muted-foreground">Checked on crash tickets with a log: first 2 MB, {LOG_BUDGET_MS} ms per rule.</p>
                )}
                {!disabled && rows.some((pattern) => pattern.trim()) && (
                    <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={() => onChange([...rows, ""])}>
                        <Plus />
                        Add pattern
                    </Button>
                )}
            </div>
        </div>
    );
}

function ProjectsField({ value, onChange, disabled }: { value: string[]; onChange: (next: string[]) => void; disabled: boolean }) {
    const projects = useProjects();
    if (projects.error) {
        const notBuilt = projects.error instanceof SupportError && projects.error.notBuilt;
        return <FormField label="Projects">{notBuilt ? <NotBuilt what="Projects" /> : <ErrorNote error={projects.error} />}</FormField>;
    }
    const list = (projects.data ?? []).filter((project) => !project.archived || value.includes(project.id));
    return (
        <FormField label="Projects" hint={projects.isPending ? "Loading projects..." : list.length === 0 ? "No projects yet." : undefined}>
            <PickBox
                label="Projects"
                value={value}
                onChange={onChange}
                options={list.map((project) => ({ value: project.id, label: project.name }))}
                disabled={disabled}
            />
        </FormField>
    );
}

type TestMutation = {
    mutate: (body: { match: RuleMatch; set: RuleSet | null; macro_id: string | null; days: number }) => void;
    isPending: boolean;
    data: RuleTestResult | undefined;
    error: unknown;
};

function sampleText(result: RuleTestResult, categories: string[]): string {
    if (result.with_log == null) return `${result.checked.toLocaleString()} tickets checked`;
    const kind = categories.length === 1 ? `${categoryShort(categories[0]).toLowerCase()} tickets` : "tickets";
    return `${result.with_log.toLocaleString()} ${kind} with a log`;
}

function TestPanel({ form, test }: { form: Form; test: TestMutation }) {
    const [ran, setRan] = useState<{ signature: string; categories: string[] } | null>(null);
    const [days, setDays] = useState("30");
    const body = { match: toMatch(form), set: toSet(form), macro_id: form.macroId === NONE ? null : form.macroId, days: Number(days) };
    const signature = JSON.stringify(body);
    const ready = hasMatch(form);
    const result = test.data;
    const run = () => {
        setRan({ signature, categories: form.categories });
        test.mutate(body);
    };
    const macroName = (name: string | null | undefined) => name ?? "nothing";
    return (
        <Panel>
            <SectionHead
                icon={<FlaskConical />}
                title="Test on past tickets"
                right={
                    <Button variant="outline" size="xs" onClick={run} disabled={!ready || test.isPending}>
                        {test.isPending ? <Spinner className="size-3" /> : <RefreshCw />}
                        {result ? "Run again" : "Run"}
                    </Button>
                }
            />
            <div className="mt-2.5 flex items-center gap-2">
                <Select value={days} onValueChange={setDays}>
                    <SelectTrigger size="sm" aria-label="Test range" className="text-[13px]">
                        <Calendar />
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="7">Last 7 days</SelectItem>
                        <SelectItem value="30">Last 30 days</SelectItem>
                    </SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">
                    {result ? sampleText(result, ran?.categories ?? form.categories) : "Up to 2,000 tickets. Nothing changes."}
                </span>
            </div>
            {!ready && <p className="mt-3 text-sm text-muted-foreground">Add a condition to test the rule.</p>}
            {test.isPending && (
                <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                    <Spinner />
                    Checking tickets. This can take up to 20 seconds.
                </p>
            )}
            {patternProblem(test.error) ? (
                <p className="mt-3 text-sm text-destructive">Fix the marked log signature, then run it again.</p>
            ) : (
                <ErrorNote error={test.error} className="mt-3" />
            )}
            {result && !test.isPending && (
                <>
                    {ran?.signature !== signature && (
                        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">The rule changed since this run. Run it again to see the new result.</p>
                    )}
                    <div className="mt-3 grid grid-cols-3 gap-3">
                        {[
                            ["Matched", result.matched],
                            ["Staff sent this macro", result.staff_sent],
                            ["Missed", result.missed],
                        ].map(([label, value]) => (
                            <div key={label as string} className="flex flex-col">
                                <span className="text-xs text-muted-foreground">{label}</span>
                                <span className="text-xl leading-7 font-semibold tabular-nums">{value == null ? "–" : (value as number).toLocaleString()}</span>
                            </div>
                        ))}
                    </div>
                    {result.timed_out && (
                        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                            <Timer className="mt-0.5 size-3 shrink-0" />
                            The test stopped after 20 seconds, so it only covers the tickets checked by then.
                        </p>
                    )}
                    {result.tickets.length > 0 && (
                        <div className="mt-2 flex flex-col">
                            {result.tickets.map((ticket) => {
                                const outcome = ticket.outcome ?? "matched";
                                return (
                                    <Link
                                        key={ticket.id}
                                        to="/support/tickets/$ticketId"
                                        params={{ ticketId: ticket.id }}
                                        className="flex items-center gap-2 border-t py-[7px] text-[13px] leading-[18px] hover:bg-muted/40"
                                    >
                                        {outcome === "missed" ? (
                                            <CircleX className="size-3.5 shrink-0 text-destructive" />
                                        ) : outcome === "other_macro" ? (
                                            <CircleAlert className="size-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                                        ) : (
                                            <Check className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                        )}
                                        <span className="w-11 shrink-0 font-medium tabular-nums">#{ticket.number}</span>
                                        <span className="flex min-w-0 flex-1 flex-col">
                                            <span className="truncate">{ticket.subject || "No subject"}</span>
                                            <span className="truncate text-xs text-muted-foreground">
                                                {ticket.outcome === undefined
                                                    ? categoryLabel(ticket.category)
                                                    : `${outcome === "missed" ? "Not matched" : "Matched"} · staff sent ${macroName(ticket.staff_macro_name)}`}
                                            </span>
                                        </span>
                                    </Link>
                                );
                            })}
                        </div>
                    )}
                    {result.tickets.length === 0 && result.matched === 0 && <p className="mt-2 text-sm text-muted-foreground">No tickets matched.</p>}
                    {result.slowest_log_ms != null && (
                        <p className={cn("mt-2 flex items-center gap-1.5 text-xs", result.slow_logs > 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
                            <Timer className="size-3" />
                            Slowest log: {result.slowest_log_ms} ms of the {LOG_BUDGET_MS} ms budget
                        </p>
                    )}
                    {result.logs_skipped > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                            {result.logs_skipped.toLocaleString()} logs skipped, since a test reads logs for at most 200 messages.
                        </p>
                    )}
                    {result.inconclusive > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                            {result.inconclusive === 1 ? "1 ticket is" : `${result.inconclusive.toLocaleString()} tickets are`} left out of the match counts because a
                            log was skipped or couldn't be read.
                        </p>
                    )}
                    {(result.logs_unread ?? 0) > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                            {result.logs_unread === 1 ? "1 log" : `${result.logs_unread.toLocaleString()} logs`} couldn't be read. Links to older files on Discord expire, and a test
                            doesn't renew them.
                        </p>
                    )}
                </>
            )}
        </Panel>
    );
}

function HitsCard({ rule }: { rule: RuleRow }) {
    const rules = useRules();
    const fresh = rules.data?.find((item) => item.id === rule.id) ?? rule;
    const weeks = fresh.hits_by_week ?? rule.hits_by_week;
    return (
        <Panel>
            <SectionHead icon={<BarChart3 />} title="Hits" right={weeks ? <span className="text-xs text-muted-foreground">Last {weeks.length} weeks</span> : undefined} />
            <div className="mt-2 flex items-end gap-4">
                <div className="flex flex-col">
                    <span className="text-xs text-muted-foreground">Hits, 30 d</span>
                    <span className="text-xl leading-7 font-semibold tabular-nums">{fresh.hits.toLocaleString()}</span>
                </div>
                <div className="flex flex-col">
                    <span className="text-xs text-muted-foreground">Accepted</span>
                    <span className="text-xl leading-7 font-semibold tabular-nums">{fresh.macro_id ? fresh.accepted.toLocaleString() : "–"}</span>
                </div>
                {weeks && (
                    <div className="ml-auto">
                        <Sparkline values={weeks} width={150} height={40} label="Hits per week" />
                    </div>
                )}
            </div>
        </Panel>
    );
}
