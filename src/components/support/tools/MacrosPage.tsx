import { useDeferredValue, useMemo, useState } from "react";
import { BookOpen, CircleCheck, Clock, FileText, Gauge, Image, List, MoreHorizontal, Plus, Search, Tag, Trash2, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { errorText, supportRequest, useSupportMutation } from "@/lib/support/api";
import { useSupportAccess, type SupportAccess } from "@/lib/support/access";
import { CATEGORIES, STATUS_LABELS, categoryLabel } from "@/lib/support/copy";
import type { MacroUpdate, RequestKind } from "@/lib/support/types";
import { Page, PageHeader } from "@/components/page";
import { ErrorNote, QueryState } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { MacroEditor } from "@/components/support/tools/MacroEditor";
import {
    NONE,
    articleFor,
    articleChanged,
    joinNames,
    macroUse,
    numberWord,
    ownerName,
    reviewedDays,
    useArticles,
    useEditParam,
    useMacros,
    type MacroRow,
    type MacroUse,
    useRules,
} from "@/components/support/tools/common";
import { ActionChip, Badge, EmptyBlock, FilterChip, RatioBar, StaffName, tableCell, tableHead } from "@/components/support/tools/ui";

export function MacrosPage() {
    const [edit, setEdit] = useEditParam("macro");
    if (edit) return <MacroEditor key={edit} id={edit} onOpen={setEdit} />;
    return <MacroList onOpen={setEdit} />;
}

function MacroList({ onOpen }: { onOpen: (id: string) => void }) {
    const access = useSupportAccess();
    const [search, setSearch] = useState("");
    const [category, setCategory] = useState<string[]>([]);
    const [owner, setOwner] = useState<string[]>([]);
    const [triage, setTriage] = useState<string[]>([]);
    const [show, setShow] = useState<string[]>(["stale"]);
    const q = useDeferredValue(search);
    const macros = useMacros({ q });
    const rules = useRules();
    const articles = useArticles(true);
    const uses = useMemo(() => macroUse(rules.data), [rules.data]);
    const all = macros.data ?? [];

    const owners = useMemo(() => {
        const map = new Map<string, string>();
        for (const macro of all) {
            if (macro.owner_id === null) map.set(NONE, "Nobody");
            else map.set(String(macro.owner_id), ownerName(macro, access));
        }
        return [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    }, [all, access]);

    const shown = useMemo(() => {
        let list = all;
        if (category.length) list = list.filter((macro) => category.includes(macro.category ?? NONE));
        if (owner.length) list = list.filter((macro) => owner.includes(macro.owner_id === null ? NONE : String(macro.owner_id)));
        if (triage.includes("yes")) list = list.filter((macro) => macro.triage);
        if (triage.includes("no")) list = list.filter((macro) => !macro.triage);
        if (show.includes("stale")) list = [...list].sort((a, b) => Number(b.stale) - Number(a.stale));
        if (show.includes("sent")) list = [...list].sort((a, b) => b.uses - a.uses);
        return list;
    }, [all, category, owner, triage, show]);

    const staleCount = all.filter((macro) => macro.stale).length;
    const filtered = !!search.trim() || category.length > 0 || owner.length > 0 || triage.length > 0;

    return (
        <Page className="max-w-none gap-4">
            <PageHeader
                title="Macros"
                description="Saved replies for the reply box. Type / in a reply to pick one. Placeholders: {{player}}, {{ticket}} and {{os}}."
                actions={
                    access.manage ? (
                        <Button onClick={() => onOpen("new")}>
                            <Plus />
                            New macro
                        </Button>
                    ) : undefined
                }
            />
            <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-[300px]">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search macros"
                        aria-label="Search macros"
                        className="pl-8"
                    />
                </div>
                <FilterChip
                    label="Category"
                    value={category}
                    multiple
                    onChange={setCategory}
                    options={[{ value: NONE, label: "Any" }, ...CATEGORIES.map((value) => ({ value, label: categoryLabel(value) }))]}
                />
                <FilterChip label="Owner" value={owner} multiple onChange={setOwner} options={owners} />
                <FilterChip
                    label="Triage"
                    value={triage}
                    onChange={setTriage}
                    options={[
                        { value: "yes", label: "Triage macros" },
                        { value: "no", label: "Not triage" },
                    ]}
                />
                <FilterChip
                    label="Show"
                    value={show}
                    onChange={setShow}
                    options={[
                        { value: "stale", label: "Stale first" },
                        { value: "sent", label: "Most sent first" },
                    ]}
                />
                {staleCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground sm:ml-auto">
                        <Clock className="size-3" />
                        {staleCount === 1 ? "1 macro" : `${staleCount} macros`} not reviewed for 90 days
                    </span>
                )}
            </div>
            <QueryState
                query={macros}
                what="Macros"
                rows={6}
                isEmpty={shown.length === 0}
                empty={
                    filtered ? (
                        "No macros match these filters."
                    ) : (
                        <EmptyBlock
                            icon={<Zap />}
                            title="No macros yet"
                            description="Macros are saved replies. Pick one with / in the reply box, and it can set the status, tags and requests when it's sent."
                            action={
                                access.manage ? (
                                    <Button size="sm" onClick={() => onOpen("new")}>
                                        <Plus />
                                        New macro
                                    </Button>
                                ) : undefined
                            }
                        />
                    )
                }
            >
                <MacroTable macros={shown} uses={uses} access={access} articles={articles.data?.articles} onOpen={onOpen} />
                <MacroCards macros={shown} uses={uses} access={access} articles={articles.data?.articles} onOpen={onOpen} />
            </QueryState>
        </Page>
    );
}

const REQUEST_SHORT: Record<RequestKind, string> = {
    latest_log: "latest.log",
    crash_report: "crash report",
    launcher_log: "launcher log",
    hs_err: "hs_err log",
    spark_profile: "spark profile",
    screenshot: "screenshot",
    mod_list: "mod list",
};

function requestIcon(kind: RequestKind) {
    if (kind === "spark_profile") return <Gauge />;
    if (kind === "screenshot") return <Image />;
    if (kind === "mod_list") return <List />;
    return <FileText />;
}

export function OnSend({ macro }: { macro: MacroRow }) {
    const { actions } = macro;
    const chips = [
        ...(actions.requests ?? []).map((kind) => (
            <ActionChip key={`r-${kind}`} icon={requestIcon(kind)}>
                Request {REQUEST_SHORT[kind]}
            </ActionChip>
        )),
        actions.resolution ? (
            <ActionChip key="resolution" icon={<CircleCheck />}>
                Resolve · {actions.resolution}
                {actions.resolution === "third_party_mod" && actions.resolution_detail ? ` · ${actions.resolution_detail}` : ""}
            </ActionChip>
        ) : actions.status ? (
            <ActionChip key="status">Set {STATUS_LABELS[actions.status].toLowerCase()}</ActionChip>
        ) : null,
        ...(actions.tags ?? []).map((tag) => (
            <ActionChip key={`t-${tag}`} icon={<Tag />}>
                {tag}
            </ActionChip>
        )),
    ].filter(Boolean);
    if (chips.length === 0) return <span className="text-muted-foreground">Text only</span>;
    return <span className="flex min-w-0 items-center gap-1 overflow-hidden">{chips}</span>;
}

export function ReviewedMark({ macro }: { macro: MacroRow }) {
    const days = reviewedDays(macro);
    if (macro.stale) {
        return (
            <Badge tone="amber" icon={<Clock />}>
                {days === null ? "Stale · never reviewed" : `Stale · ${days} d ago`}
            </Badge>
        );
    }
    return <span className="text-muted-foreground">{days === null ? "Never" : days === 0 ? "Today" : `${days} d ago`}</span>;
}

function Accepted({ use }: { use: MacroUse | undefined }) {
    if (!use) return <span className="text-xs text-muted-foreground">No rule suggests it</span>;
    return <RatioBar part={use.accepted} whole={use.hits} countWidth={62} />;
}

function preview(body: string): string {
    return body.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

type Articles = Parameters<typeof articleFor>[1];

function MacroName({ macro, articles }: { macro: MacroRow; articles: Articles }) {
    const article = articleFor(macro, articles);
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0 font-medium">{macro.name}</span>
                {macro.kb_url && (
                    <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                        <BookOpen className="size-3 shrink-0" />
                        <span className="truncate">{article?.title ?? macro.kb_url.replace(/^https?:\/\//, "")}</span>
                    </span>
                )}
                {articleChanged(macro, article) && (
                    <Badge tone="amber" sq>
                        Article changed
                    </Badge>
                )}
            </span>
            <span className="truncate text-xs text-muted-foreground">{preview(macro.body)}</span>
        </div>
    );
}

function MacroTable({
    macros,
    uses,
    access,
    articles,
    onOpen,
}: {
    macros: MacroRow[];
    uses: Map<string, MacroUse>;
    access: SupportAccess;
    articles: Articles;
    onOpen: (id: string) => void;
}) {
    return (
        <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
            <table className="w-full table-fixed border-collapse text-sm">
                <colgroup>
                    <col />
                    <col className="w-[130px]" />
                    <col className="w-[200px]" />
                    <col className="w-[70px]" />
                    <col className="w-24" />
                    <col className="w-[200px]" />
                    <col className="w-[110px]" />
                    <col className="w-[150px]" />
                    <col className="w-14" />
                </colgroup>
                <thead>
                    <tr>
                        <th className={tableHead}>Macro</th>
                        <th className={tableHead}>Category</th>
                        <th className={tableHead}>On send</th>
                        <th className={tableHead}>Triage</th>
                        <th className={cn(tableHead, "text-right")}>Sent, 30 d</th>
                        <th className={tableHead}>Accepted when suggested</th>
                        <th className={tableHead}>Owner</th>
                        <th className={tableHead}>Reviewed</th>
                        <th className={tableHead}>
                            <span className="sr-only">Actions</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {macros.map((macro) => (
                        <tr
                            key={macro.id}
                            className="cursor-pointer hover:bg-muted/50 [&:last-child>td]:border-b-0"
                            onClick={() => onOpen(macro.id)}
                        >
                            <td className={cn(tableCell, "overflow-hidden")}>
                                <MacroName macro={macro} articles={articles} />
                            </td>
                            <td className={cn(tableCell, "truncate")}>{macro.category ? categoryLabel(macro.category) : "Any"}</td>
                            <td className={cn(tableCell, "overflow-hidden")}>
                                <OnSend macro={macro} />
                            </td>
                            <td className={tableCell}>
                                {macro.triage && (
                                    <Badge sq>Triage</Badge>
                                )}
                            </td>
                            <td className={cn(tableCell, "text-right tabular-nums")}>{macro.uses.toLocaleString()}</td>
                            <td className={tableCell}>
                                <Accepted use={uses.get(macro.id)} />
                            </td>
                            <td className={cn(tableCell, "overflow-hidden")}>
                                {macro.owner_id === null ? <span className="text-muted-foreground">Nobody</span> : <StaffName name={ownerName(macro, access)} />}
                            </td>
                            <td className={tableCell}>
                                <ReviewedMark macro={macro} />
                            </td>
                            <td className={cn(tableCell, "text-right")} onClick={(event) => event.stopPropagation()}>
                                <MacroMenu macro={macro} access={access} uses={uses} onOpen={onOpen} />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function MacroCards({
    macros,
    uses,
    access,
    articles,
    onOpen,
}: {
    macros: MacroRow[];
    uses: Map<string, MacroUse>;
    access: SupportAccess;
    articles: Articles;
    onOpen: (id: string) => void;
}) {
    return (
        <ul className="flex flex-col divide-y rounded-xl border bg-card md:hidden">
            {macros.map((macro) => (
                <li key={macro.id} className="flex items-start gap-2 p-3 text-sm">
                    <button type="button" className="flex min-w-0 flex-1 flex-col gap-1.5 text-left" onClick={() => onOpen(macro.id)}>
                        <MacroName macro={macro} articles={articles} />
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            <span>{macro.category ? categoryLabel(macro.category) : "Any category"}</span>
                            <span aria-hidden>·</span>
                            <span>Sent {macro.uses.toLocaleString()}</span>
                            {macro.triage && <Badge sq>Triage</Badge>}
                            <ReviewedMark macro={macro} />
                        </div>
                        <OnSend macro={macro} />
                        <Accepted use={uses.get(macro.id)} />
                    </button>
                    <MacroMenu macro={macro} access={access} uses={uses} onOpen={onOpen} />
                </li>
            ))}
        </ul>
    );
}

function MacroMenu({
    macro,
    access,
    uses,
    onOpen,
}: {
    macro: MacroRow;
    access: SupportAccess;
    uses: Map<string, MacroUse>;
    onOpen: (id: string) => void;
}) {
    const [deleting, setDeleting] = useState(false);
    const review = useSupportMutation(
        (session, id: string) =>
            supportRequest<MacroRow>(session, "PUT", `/admin/support/macros/${id}`, { reviewed: true } satisfies MacroUpdate),
        [["macros"]],
    );
    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${macro.name}`}>
                        <MoreHorizontal className="size-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => onOpen(macro.id)}>{access.manage ? "Edit" : "Open"}</DropdownMenuItem>
                    {access.manage && (
                        <DropdownMenuItem
                            onSelect={() =>
                                review.mutate(macro.id, {
                                    onSuccess: () => toast.success(`Marked ${macro.name} as reviewed.`),
                                    onError: (error) => toast.error(errorText(error)),
                                })
                            }
                        >
                            Mark reviewed
                        </DropdownMenuItem>
                    )}
                    {access.manage && (
                        <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
                                <Trash2 />
                                Delete
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
            <DeleteMacroDialog macro={macro} use={uses.get(macro.id)} open={deleting} onOpenChange={setDeleting} />
        </>
    );
}

export function DeleteMacroDialog({
    macro,
    use,
    open,
    onOpenChange,
    onDeleted,
}: {
    macro: MacroRow;
    use: MacroUse | undefined;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onDeleted?: () => void;
}) {
    const remove = useSupportMutation(
        (session, macroId: string) => supportRequest<void>(session, "DELETE", `/admin/support/macros/${macroId}`),
        [["macros"], ["rules"]],
    );
    const rules = use?.rules ?? [];
    const names = rules.map((rule) => rule.name);
    const description =
        rules.length === 0
            ? "No rule suggests this macro. This can't be undone."
            : `${rules.length === 1 ? "One rule suggests" : `${numberWord(rules.length)} rules suggest`} this macro: ${joinNames(names)}. ${
                  rules.length === 1 ? "It stays on and keeps setting its fields" : "They stay on and keep setting their fields"
              }, but suggest${rules.length === 1 ? "s" : ""} nothing until you pick another macro.`;
    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent className="data-[size=default]:sm:max-w-[400px]">
                <AlertDialogCancel variant="ghost" size="icon-sm" className="absolute top-2 right-2" aria-label="Close">
                    <X />
                </AlertDialogCancel>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete {macro.name}?</AlertDialogTitle>
                    <AlertDialogDescription>{description}</AlertDialogDescription>
                </AlertDialogHeader>
                <ErrorNote error={remove.error} />
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                        variant="destructive"
                        disabled={remove.isPending}
                        onClick={(event) => {
                            event.preventDefault();
                            remove.mutate(macro.id, {
                                onSuccess: () => {
                                    toast.success(`Deleted ${macro.name}.`);
                                    onOpenChange(false);
                                    onDeleted?.();
                                },
                            });
                        }}
                    >
                        <Trash2 />
                        Delete macro
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
