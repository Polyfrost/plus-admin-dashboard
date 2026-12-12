import { useMemo, useState, type ReactNode } from "react";
import { Info, MoreHorizontal, Plus, Search, Send, Sparkles, Trash2, Workflow, Zap } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { errorText, supportRequest, useSupportMutation } from "@/lib/support/api";
import { useSupportAccess, type SupportAccess } from "@/lib/support/access";
import { CATEGORIES, REQUEST_LABELS, categoryLabel } from "@/lib/support/copy";
import type { Rule } from "@/lib/support/types";
import { Page, PageHeader } from "@/components/page";
import { ErrorNote, QueryState } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { RuleEditor } from "@/components/support/tools/RuleEditor";
import {
    AUTO_REPLY_LINE,
    NONE,
    daysAgoText,
    isKnownConflict,
    mayAuto,
    useEditParam,
    useMacros,
    useProjects,
    useRules,
    type RuleRow,
} from "@/components/support/tools/common";
import { Badge, Code, EmptyBlock, FilterChip, RatioBar, SegTabs, tableCell, tableHead } from "@/components/support/tools/ui";

export function RulesPage() {
    const [edit, setEdit] = useEditParam("rule");
    if (edit) return <RuleEditor key={edit} id={edit} onOpen={setEdit} />;
    return <RuleList onOpen={setEdit} />;
}

type View = "all" | "known" | "suggest" | "auto" | "off";

const VIEWS: { id: View; label: string; test: (rule: Rule) => boolean }[] = [
    { id: "all", label: "All", test: () => true },
    { id: "known", label: "Known conflicts", test: isKnownConflict },
    { id: "suggest", label: "Suggest", test: (rule) => rule.enabled && rule.mode === "suggest" },
    { id: "auto", label: "Auto reply", test: (rule) => rule.enabled && rule.mode === "auto_reply" },
    { id: "off", label: "Off", test: (rule) => !rule.enabled },
];

function matchesText(rule: Rule, text: string): boolean {
    const needle = text.trim().toLowerCase();
    if (!needle) return true;
    const haystack = [
        rule.name,
        ...(rule.match.keywords ?? []),
        ...(rule.match.log_signatures ?? []),
        ...(rule.match.log_mods ?? []),
        rule.set?.resolution_detail ?? "",
    ]
        .join("\n")
        .toLowerCase();
    return haystack.includes(needle);
}

function RuleList({ onOpen }: { onOpen: (id: string) => void }) {
    const access = useSupportAccess();
    const rules = useRules();
    const macros = useMacros();
    const [view, setView] = useState<View>("all");
    const [search, setSearch] = useState("");
    const [category, setCategory] = useState<string[]>([]);
    const [macro, setMacro] = useState<string[]>([]);
    const macroNames = useMemo(() => new Map((macros.data ?? []).map((item) => [item.id, item.name])), [macros.data]);

    const all = rules.data ?? [];
    const counts = Object.fromEntries(VIEWS.map((entry) => [entry.id, all.filter(entry.test).length])) as Record<View, number>;
    const shown = useMemo(() => {
        const test = VIEWS.find((entry) => entry.id === view)!.test;
        return (rules.data ?? [])
            .filter(test)
            .filter((rule) => matchesText(rule, search))
            .filter((rule) => category.length === 0 || (rule.match.categories ?? []).some((item) => category.includes(item)))
            .filter((rule) => macro.length === 0 || macro.includes(rule.macro_id ?? NONE));
    }, [rules.data, view, search, category, macro]);

    const macroOptions = useMemo(() => {
        const used = new Set(all.map((rule) => rule.macro_id ?? NONE));
        return [...used]
            .map((id) => ({ value: id, label: id === NONE ? "No macro" : (macroNames.get(id) ?? "A deleted macro") }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [all, macroNames]);

    const filtered = view !== "all" || !!search.trim() || category.length > 0 || macro.length > 0;

    if (rules.data && rules.data.length === 0) {
        return (
            <Page className="min-h-[calc(100svh-3rem)] max-w-none">
                <RulesEmpty canAdd={access.manage} onAdd={() => onOpen("new")} />
            </Page>
        );
    }

    return (
        <Page className="max-w-none gap-4">
            <PageHeader
                title="Rules"
                description="Rules match new tickets and attached logs. Suggest shows the macro above the reply box. Auto reply sends it right away."
                actions={
                    access.manage ? (
                        <Button onClick={() => onOpen("new")}>
                            <Plus />
                            New rule
                        </Button>
                    ) : undefined
                }
            />
            <div className="flex flex-wrap items-center gap-3">
                <div className="max-w-full overflow-x-auto">
                    <SegTabs
                        label="Rule views"
                        value={view}
                        onChange={setView}
                        items={VIEWS.map((entry) => ({ id: entry.id, label: entry.label, count: counts[entry.id] }))}
                    />
                </div>
                <div className="relative w-full sm:w-[260px]">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search rules, words or patterns"
                        aria-label="Search rules"
                        className="pl-8"
                    />
                </div>
                <FilterChip
                    label="Category"
                    value={category}
                    multiple
                    onChange={setCategory}
                    options={CATEGORIES.map((value) => ({ value, label: categoryLabel(value) }))}
                />
                <FilterChip label="Macro" value={macro} multiple onChange={setMacro} options={macroOptions} />
                <span className="flex min-w-0 flex-1 basis-60 items-start gap-1.5 text-xs text-muted-foreground lg:ml-auto">
                    <Info className="mt-0.5 size-3 shrink-0" />
                    Auto replies end with "{AUTO_REPLY_LINE}"
                </span>
            </div>
            <QueryState
                query={rules}
                what="Rules"
                rows={6}
                isEmpty={shown.length === 0}
                empty={
                    filtered ? (
                        "No rules match these filters."
                    ) : (
                        <RulesEmpty canAdd={access.manage} onAdd={() => onOpen("new")} />
                    )
                }
            >
                <RuleTable rules={shown} macroNames={macroNames} access={access} onOpen={onOpen} />
                <RuleCards rules={shown} macroNames={macroNames} access={access} onOpen={onOpen} />
            </QueryState>
        </Page>
    );
}

export function RulesEmpty({ canAdd, onAdd }: { canAdd: boolean; onAdd: () => void }) {
    return (
        <EmptyBlock
            icon={<Workflow />}
            title="No rules yet"
            description="Rules suggest a macro or reply on their own when a ticket or log matches."
            action={
                canAdd ? (
                    <Button size="sm" onClick={onAdd}>
                        <Plus />
                        New rule
                    </Button>
                ) : undefined
            }
        />
    );
}

function simplePattern(pattern: string): boolean {
    return pattern.length <= 32 && !/[\\()[\]{}+*?|^$]/.test(pattern);
}

export function RuleSummary({ rule }: { rule: Rule }) {
    const projects = useProjects();
    const parts: ReactNode[] = [];
    const { match, set } = rule;
    if (match.keywords?.length) parts.push(<span key="k">Words: {match.keywords.join(", ")}</span>);
    if (match.log_mods?.length) {
        const ours = new Set((Array.isArray(projects.data) ? projects.data : []).flatMap((project) => project.mod_ids ?? []));
        const playerAdded = set?.resolution === "third_party_mod" && match.log_mods.some((mod) => ours.has(mod));
        parts.push(
            <span key="m" className="inline-flex items-center gap-1">
                Log summary mods
                {match.log_mods.map((mod) => (
                    <Code key={mod}>{mod}</Code>
                ))}
                {playerAdded && <span className="-ml-1">, player-added</span>}
            </span>,
        );
    }
    const signatures = match.log_signatures ?? [];
    if (signatures.length && signatures.every(simplePattern)) {
        parts.push(
            <span key="s" className="inline-flex items-center gap-1">
                Log
                {signatures.map((pattern) => (
                    <Code key={pattern}>{pattern}</Code>
                ))}
            </span>,
        );
    } else if (signatures.length) {
        parts.push(<span key="s">{signatures.length === 1 ? "log signature" : `${signatures.length} log signatures`}</span>);
    }
    if (match.first_message_only) parts.push(<span key="f">first message only</span>);
    if (set?.resolution) {
        parts.push(
            <span key="r">
                resolves {set.resolution}
                {set.resolution_detail ? ` · ${set.resolution_detail}` : ""}
            </span>,
        );
    }
    if (set?.requests?.length) {
        parts.push(<span key="q">requests {set.requests.map((kind) => REQUEST_LABELS[kind].toLowerCase()).join(", ")}</span>);
    }
    if (set?.priority === 1) parts.push(<span key="p">priority high</span>);
    if (set?.tags?.length) parts.push(<span key="t">tags {set.tags.join(", ")}</span>);
    if (match.categories?.length) parts.push(<span key="c">in {match.categories.map(categoryLabel).join(", ")}</span>);
    return (
        <span className="block truncate text-xs leading-[18px] text-muted-foreground">
            {parts.map((part, index) => (
                <span key={index}>
                    {index > 0 && " · "}
                    {part}
                </span>
            ))}
        </span>
    );
}

export function RuleMarks({ rule }: { rule: Rule }) {
    return (
        <>
            {isKnownConflict(rule) && (
                <Badge tone="blue" sq>
                    Known conflict
                </Badge>
            )}
            {rule.low_accept_rate && (
                <Badge tone="amber" sq title="Under 25% of its suggestions were accepted over 30 days">
                    Low accept rate
                </Badge>
            )}
        </>
    );
}

export function ModeBadge({ mode }: { mode: Rule["mode"] }) {
    return mode === "auto_reply" ? (
        <Badge tone="violet" icon={<Send />}>
            Auto reply
        </Badge>
    ) : (
        <Badge icon={<Sparkles />}>Suggest</Badge>
    );
}

function EnabledSwitch({ rule, access }: { rule: Rule; access: SupportAccess }) {
    const toggle = useSupportMutation(
        (session, enabled: boolean) => supportRequest<Rule>(session, "PUT", `/admin/support/rules/${rule.id}`, { enabled }),
        [["rules"]],
    );
    const locked = !access.manage || (rule.mode === "auto_reply" && !mayAuto(access));
    return (
        <Switch
            checked={toggle.isPending ? toggle.variables : rule.enabled}
            disabled={locked || toggle.isPending}
            aria-label={rule.enabled ? `Turn ${rule.name} off` : `Turn ${rule.name} on`}
            title={locked ? (access.manage ? "Changing automatic rules needs Manage support rules or Administrator." : "Changing rules needs Manage support.") : undefined}
            className="disabled:opacity-100"
            onCheckedChange={(on) =>
                toggle.mutate(on, {
                    onSuccess: () => toast.success(on ? `${rule.name} is on.` : `${rule.name} is off.`),
                    onError: (error) => toast.error(errorText(error)),
                })
            }
        />
    );
}

function MacroCell({ rule, macroNames }: { rule: Rule; macroNames: Map<string, string> }) {
    if (!rule.macro_id) return <span className="text-muted-foreground">Sets fields only</span>;
    return (
        <span className="flex min-w-0 items-center gap-1.5">
            <Zap className="size-3.5 shrink-0" />
            <span className="truncate">{macroNames.get(rule.macro_id) ?? "A deleted macro"}</span>
        </span>
    );
}

function AcceptCell({ rule }: { rule: Rule }) {
    if (!rule.macro_id) return <span className="text-xs text-muted-foreground">No macro to accept</span>;
    if (rule.hits === 0) return <span className="text-xs text-muted-foreground">{rule.enabled ? "No hits yet" : "Off"}</span>;
    return <RatioBar part={rule.accepted} whole={rule.hits} countWidth={52} tone={rule.low_accept_rate ? "amber" : undefined} />;
}

function RuleTable({
    rules,
    macroNames,
    access,
    onOpen,
}: {
    rules: RuleRow[];
    macroNames: Map<string, string>;
    access: SupportAccess;
    onOpen: (id: string) => void;
}) {
    return (
        <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
            <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                    <col className="w-[60px]" />
                    <col />
                    <col className="w-[230px]" />
                    <col className="w-[120px]" />
                    <col className="w-24" />
                    <col className="w-[200px]" />
                    <col className="w-[100px]" />
                    <col className="w-14" />
                </colgroup>
                <thead>
                    <tr>
                        <th className={tableHead}>On</th>
                        <th className={tableHead}>Rule</th>
                        <th className={tableHead}>Macro</th>
                        <th className={tableHead}>Mode</th>
                        <th className={cn(tableHead, "text-right")}>Hits, 30 d</th>
                        <th className={tableHead}>Accepted</th>
                        <th className={tableHead}>Updated</th>
                        <th className={tableHead}>
                            <span className="sr-only">Actions</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rules.map((rule) => (
                        <tr
                            key={rule.id}
                            className={cn("cursor-pointer hover:bg-muted/50 [&:last-child>td]:border-b-0", !rule.enabled && "[&>td]:opacity-55")}
                            onClick={() => onOpen(rule.id)}
                        >
                            <td className={tableCell} onClick={(event) => event.stopPropagation()}>
                                <EnabledSwitch rule={rule} access={access} />
                            </td>
                            <td className={cn(tableCell, "overflow-hidden")}>
                                <div className="flex min-w-0 flex-col gap-0.5">
                                    <span className="flex min-w-0 items-center gap-1.5">
                                        <span className="truncate font-medium">{rule.name}</span>
                                        <RuleMarks rule={rule} />
                                    </span>
                                    <RuleSummary rule={rule} />
                                </div>
                            </td>
                            <td className={cn(tableCell, "overflow-hidden")}>
                                <MacroCell rule={rule} macroNames={macroNames} />
                            </td>
                            <td className={tableCell}>
                                <ModeBadge mode={rule.mode} />
                            </td>
                            <td className={cn(tableCell, "text-right tabular-nums")}>{rule.hits.toLocaleString()}</td>
                            <td className={tableCell}>
                                <AcceptCell rule={rule} />
                            </td>
                            <td className={cn(tableCell, "text-muted-foreground")}>{daysAgoText(rule.updated_at)}</td>
                            <td className={cn(tableCell, "text-right")} onClick={(event) => event.stopPropagation()}>
                                <RuleMenu rule={rule} access={access} onOpen={onOpen} />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function RuleCards({
    rules,
    macroNames,
    access,
    onOpen,
}: {
    rules: RuleRow[];
    macroNames: Map<string, string>;
    access: SupportAccess;
    onOpen: (id: string) => void;
}) {
    return (
        <ul className="flex flex-col divide-y rounded-xl border bg-card md:hidden">
            {rules.map((rule) => (
                <li key={rule.id} className={cn("flex items-start gap-3 p-3 text-sm", !rule.enabled && "opacity-55")}>
                    <div className="pt-0.5">
                        <EnabledSwitch rule={rule} access={access} />
                    </div>
                    <button type="button" className="flex min-w-0 flex-1 flex-col gap-1.5 text-left" onClick={() => onOpen(rule.id)}>
                        <span className="flex flex-wrap items-center gap-1.5 font-medium">
                            {rule.name}
                            <RuleMarks rule={rule} />
                        </span>
                        <RuleSummary rule={rule} />
                        <span className="flex flex-wrap items-center gap-2">
                            <ModeBadge mode={rule.mode} />
                            <MacroCell rule={rule} macroNames={macroNames} />
                        </span>
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="tabular-nums">{rule.hits.toLocaleString()} hits</span>
                            <AcceptCell rule={rule} />
                        </span>
                    </button>
                    <RuleMenu rule={rule} access={access} onOpen={onOpen} />
                </li>
            ))}
        </ul>
    );
}

function RuleMenu({ rule, access, onOpen }: { rule: Rule; access: SupportAccess; onOpen: (id: string) => void }) {
    const editable = access.manage && (rule.mode !== "auto_reply" || mayAuto(access));
    const [deleting, setDeleting] = useState(false);
    const remove = useSupportMutation((session, ruleId: string) => supportRequest<void>(session, "DELETE", `/admin/support/rules/${ruleId}`), [["rules"]]);
    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${rule.name}`}>
                        <MoreHorizontal className="size-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => onOpen(rule.id)}>{editable ? "Edit" : "Open"}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onOpen(rule.id)}>Test on past tickets</DropdownMenuItem>
                    {editable && (
                        <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
                                Delete
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
            <AlertDialog open={deleting} onOpenChange={setDeleting}>
                <AlertDialogContent className="sm:max-w-[400px]">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete {rule.name}?</AlertDialogTitle>
                        <AlertDialogDescription>It stops matching new tickets. Tickets it already matched keep what it set.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <ErrorNote error={remove.error} />
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            variant="destructive"
                            disabled={remove.isPending}
                            onClick={(event) => {
                                event.preventDefault();
                                remove.mutate(rule.id, {
                                    onSuccess: () => {
                                        toast.success(`Deleted ${rule.name}.`);
                                        setDeleting(false);
                                    },
                                });
                            }}
                        >
                            <Trash2 />
                            Delete rule
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
