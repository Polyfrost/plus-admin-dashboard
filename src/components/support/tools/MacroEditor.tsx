import { Fragment, useMemo, useState } from "react";
import { BarChart3, BookOpen, Check, CheckCheck, Clock, ExternalLink, Eye, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { errorText, query, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { usePageCrumb } from "@/lib/support/crumbs";
import { CATEGORIES, REQUEST_KINDS, REQUEST_LABELS, RESOLUTION_HINTS, categoryLabel, resolutionLabel } from "@/lib/support/copy";
import type {
    MacroActions,
    MacroUpdate,
    NewMacro,
    Page as ListPage,
    RequestKind,
    Resolution,
    TicketDetail,
    TicketStatus,
    TicketSummary,
} from "@/lib/support/types";
import { Page } from "@/components/page";
import { ErrorNote, QueryState, Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    FormField,
    NONE,
    ReadOnlyBar,
    SET_RESOLUTIONS,
    TagInput,
    articleChanged,
    articleFor,
    checkTags,
    daysAgoText,
    macroUse,
    mayAuto,
    ownerName,
    reviewedDays,
    useArticles,
    useRules,
    type MacroRow,
} from "@/components/support/tools/common";
import { DeleteMacroDialog } from "@/components/support/tools/MacrosPage";
import { MacroImages, uploadMacroImages } from "@/components/support/tools/MacroImages";
import { ReplyEditor } from "@/components/support/tools/ReplyEditor";
import { Badge, HBars, Notice, Panel, SectionHead } from "@/components/support/tools/ui";
import { checkTemplate, renderSample, type Os } from "@/components/support/tools/template";

const MAX_BODY = 4000;

interface Form {
    name: string;
    body: string;
    category: string;
    owner: string;
    status: string;
    resolution: string;
    detail: string;
    tags: string[];
    requests: RequestKind[];
    triage: boolean;
    kbUrl: string;
}

function toForm(macro: MacroRow | null, userId: number | null): Form {
    return {
        name: macro?.name ?? "",
        body: macro?.body ?? "",
        category: macro?.category ?? NONE,
        owner: macro ? (macro.owner_id === null ? NONE : String(macro.owner_id)) : userId === null ? NONE : String(userId),
        status: macro?.actions.status ?? NONE,
        resolution: macro?.actions.resolution ?? NONE,
        detail: macro?.actions.resolution_detail ?? "",
        tags: macro?.actions.tags ?? [],
        requests: macro?.actions.requests ?? [],
        triage: macro?.triage ?? false,
        kbUrl: macro?.kb_url ?? "",
    };
}

function toActions(form: Form): MacroActions {
    const actions: MacroActions = {};
    if (form.status !== NONE) actions.status = form.status as TicketStatus;
    if (form.resolution !== NONE) {
        actions.resolution = form.resolution as Resolution;
        if (form.resolution === "third_party_mod" && form.detail.trim()) actions.resolution_detail = form.detail.trim();
    }
    if (form.tags.length) actions.tags = form.tags;
    if (form.requests.length) actions.requests = form.requests;
    return actions;
}

function toBody(form: Form): NewMacro {
    return {
        name: form.name.trim(),
        body: form.body,
        category: form.category === NONE ? null : form.category,
        actions: toActions(form),
        triage: form.triage,
        kb_url: form.kbUrl.trim() || null,
        owner_id: form.owner === NONE ? null : Number(form.owner),
    };
}

interface Problems {
    name?: string;
    body?: string;
    status?: string;
    detail?: string;
    tags?: string;
    kbUrl?: string;
}

function validate(form: Form): Problems {
    const problems: Problems = {};
    const name = form.name.trim();
    if (!name || name.length > 100) problems.name = "Give it a name of 1 to 100 characters.";
    if (!form.body.trim()) problems.body = "Write the reply.";
    else if (form.body.length > MAX_BODY) problems.body = `That's over ${MAX_BODY.toLocaleString()} characters.`;
    else {
        const template = checkTemplate(form.body);
        if (template) problems.body = template;
    }
    const resolving = form.resolution !== NONE;
    if (form.status === "resolved" && !resolving) problems.status = "A macro that resolves needs a resolution.";
    if (resolving && (form.status === "pending" || form.status === "on_hold")) {
        problems.status = "A resolution needs the status set to Resolved.";
    }
    if (form.resolution === "third_party_mod" && !form.detail.trim()) problems.detail = "Name the mod that caused it.";
    const tags = checkTags(form.tags);
    if (tags) problems.tags = tags;
    const link = form.kbUrl.trim();
    if (link && (!/^https?:\/\//.test(link) || link.length > 500)) problems.kbUrl = "Use an https link.";
    return problems;
}

function shortDate(iso: string): string {
    return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function MacroEditor({ id, onOpen }: { id: string; onOpen: (id: string | undefined) => void }) {
    const creating = id === "new";
    const macro = useSupportQuery<MacroRow>(["macros", id], creating ? null : `/admin/support/macros/${id}`);
    return (
        <Page className="max-w-none gap-4">
            {creating ? (
                <MacroForm macro={null} onOpen={onOpen} />
            ) : (
                <QueryState query={macro} what="This macro" rows={6}>
                    {macro.data && <MacroForm macro={macro.data} onOpen={onOpen} />}
                </QueryState>
            )}
        </Page>
    );
}

function MacroForm({ macro, onOpen }: { macro: MacroRow | null; onOpen: (id: string | undefined) => void }) {
    const access = useSupportAccess();
    const rules = useRules();
    usePageCrumb(macro ? macro.name : "New macro");
    const articles = useArticles(!!macro?.kb_url);
    const [form, setForm] = useState<Form>(() => toForm(macro, access.userId));
    const [touched, setTouched] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [newImages, setNewImages] = useState<File[]>([]);

    const use = useMemo(() => (macro ? macroUse(rules.data).get(macro.id) : undefined), [rules.data, macro]);
    const sendingRules = (use?.rules ?? []).filter((rule) => rule.mode === "auto_reply");
    const lockedByRule = !!macro && sendingRules.length > 0 && !mayAuto(access);
    const editable = access.manage && !lockedByRule;
    const problems = validate(form);
    const hasProblems = Object.keys(problems).length > 0;
    const article = macro ? articleFor(macro, articles.data?.articles) : undefined;

    const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));

    const save = useSupportMutation(
        async (session, body: NewMacro) => {
            if (macro) return supportRequest<MacroRow>(session, "PUT", `/admin/support/macros/${macro.id}`, body satisfies MacroUpdate);
            const created = await supportRequest<MacroRow>(session, "POST", "/admin/support/macros", body);
            await uploadMacroImages(session, created.id, newImages).catch((error: unknown) => toast.error(errorText(error)));
            return created;
        },
        [["macros"]],
    );
    const review = useSupportMutation(
        (session, macroId: string) =>
            supportRequest<MacroRow>(session, "PUT", `/admin/support/macros/${macroId}`, { reviewed: true } satisfies MacroUpdate),
        [["macros"]],
    );
    const markReviewed = () =>
        macro &&
        review.mutate(macro.id, {
            onSuccess: () => toast.success("Marked as reviewed."),
            onError: (error) => toast.error(errorText(error)),
        });

    const submit = () => {
        setTouched(true);
        if (hasProblems || !editable) return;
        save.mutate(toBody(form), {
            onSuccess: (result) => {
                toast.success(macro ? "Macro saved." : "Macro added.");
                const next = toForm(result, access.userId);
                setForm(next);
                setTouched(false);
                if (!macro) onOpen(result.id);
            },
        });
    };

    const pickResolution = (value: string) => {
        setForm((current) => ({
            ...current,
            resolution: value,
            status: value !== NONE ? "resolved" : current.status === "resolved" ? NONE : current.status,
        }));
    };

    const show = (key: keyof Problems) => (touched ? problems[key] : undefined);
    const staleDays = macro ? reviewedDays(macro) : null;
    const mentions = macro?.stale_mentions ?? [];

    const images = (!macro || (macro.images && (editable || macro.images.length > 0))) && (
        <MacroImages macroId={macro?.id ?? null} saved={macro?.images ?? []} waiting={newImages} onWaiting={setNewImages} editable={editable} />
    );

    if (!macro && !access.manage) return <ReadOnlyBar>Adding macros needs Manage support.</ReadOnlyBar>;

    return (
        <>
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex min-w-0 items-center gap-2">
                    <h1 className="truncate text-2xl font-semibold tracking-tight">{macro ? macro.name : "New macro"}</h1>
                    {form.triage && <Badge sq>Triage</Badge>}
                </div>
                {editable && (
                    <div className="flex flex-wrap items-center gap-2">
                        {macro && (
                            <Button variant="ghost" onClick={() => setDeleting(true)}>
                                <Trash2 />
                                Delete
                            </Button>
                        )}
                        <Button variant="outline" onClick={() => onOpen(undefined)}>
                            Cancel
                        </Button>
                        <Button onClick={submit} disabled={save.isPending || (touched && hasProblems)}>
                            {save.isPending && <Spinner />}
                            Save
                        </Button>
                    </div>
                )}
            </div>

            {!access.manage && <ReadOnlyBar>Editing macros needs Manage support.</ReadOnlyBar>}
            {access.manage && lockedByRule && (
                <ReadOnlyBar>
                    An automatic rule sends this macro ({sendingRules.map((rule) => rule.name).join(", ")}), so changing it needs Manage
                    support rules or Administrator.
                </ReadOnlyBar>
            )}

            {macro?.stale && (
                <Notice
                    tone="warn"
                    icon={<Clock />}
                    title={staleDays === null ? "Nobody has reviewed this macro yet" : `Nobody has reviewed this macro for ${staleDays} days`}
                    action={
                        editable ? (
                            <Button variant="outline" size="sm" disabled={review.isPending} onClick={markReviewed}>
                                Mark reviewed
                            </Button>
                        ) : undefined
                    }
                >
                    Check it still says what the Knowledgebase says, then mark it reviewed.
                    {mentions.length > 0 && ` It still mentions ${mentions.join(", ").replace(/, ([^,]*)$/, " and $1")}.`}
                </Notice>
            )}

            {macro && article?.last_commit_at && articleChanged(macro, article) && (
                <Notice
                    tone="info"
                    icon={<BookOpen />}
                    title={`${article.title} changed ${daysText(article.last_commit_at)}, after this macro's last review`}
                    action={
                        <Button variant="ghost" size="sm" asChild>
                            <a href={macro.kb_url ?? undefined} target="_blank" rel="noreferrer">
                                Open article
                                <ExternalLink />
                            </a>
                        </Button>
                    }
                >
                    When an article and a macro disagree, the article wins. Frost reads the article.
                </Notice>
            )}

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
                <div className="flex min-w-0 flex-col gap-3">
                    {macro && !access.manage ? (
                        <>
                            <MacroReadView macro={macro} owner={ownerName(macro, access)} />
                            {images}
                        </>
                    ) : (
                    <>
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_150px]">
                        <FormField label="Name" htmlFor="macro-name" error={show("name")}>
                            <Input
                                id="macro-name"
                                value={form.name}
                                disabled={!editable}
                                onChange={(event) => set("name", event.target.value)}
                                aria-invalid={!!show("name") || undefined}
                            />
                        </FormField>
                        <FormField label="Category">
                            <Select value={form.category} onValueChange={(value) => set("category", value)} disabled={!editable}>
                                <SelectTrigger aria-label="Category" className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={NONE}>Any</SelectItem>
                                    {CATEGORIES.map((value) => (
                                        <SelectItem key={value} value={value}>
                                            {categoryLabel(value)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </FormField>
                        <FormField label="Owner">
                            <Select value={form.owner} onValueChange={(value) => set("owner", value)} disabled={!editable}>
                                <SelectTrigger aria-label="Owner" className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={NONE}>Nobody</SelectItem>
                                    {access.userId !== null && <SelectItem value={String(access.userId)}>{access.username ?? "You"}</SelectItem>}
                                    {macro && macro.owner_id !== null && macro.owner_id !== access.userId && (
                                        <SelectItem value={String(macro.owner_id)}>{ownerName(macro, access)}</SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                        </FormField>
                    </div>

                    <FormField
                        label="Reply"
                        error={show("body") ?? (checkTemplate(form.body) || undefined)}
                        hint="Players with no known OS get all three versions of the {{os}} block."
                    >
                        <ReplyEditor
                            value={form.body}
                            onChange={(body) => set("body", body)}
                            disabled={!editable}
                            marks={mentions}
                            invalid={!!show("body")}
                        />
                    </FormField>

                    {images}

                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <FormField label="Status on send" error={show("status")}>
                            <Select value={form.status} onValueChange={(value) => set("status", value)} disabled={!editable}>
                                <SelectTrigger aria-label="Status on send" className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={NONE}>No change</SelectItem>
                                    <SelectItem value="pending">Pending</SelectItem>
                                    <SelectItem value="on_hold">On hold</SelectItem>
                                    <SelectItem value="resolved">Resolved</SelectItem>
                                </SelectContent>
                            </Select>
                        </FormField>
                        <FormField label="Resolution" hint={form.resolution !== NONE ? RESOLUTION_HINTS[form.resolution as Resolution] : undefined}>
                            <Select value={form.resolution} onValueChange={pickResolution} disabled={!editable}>
                                <SelectTrigger aria-label="Resolution" className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={NONE}>None</SelectItem>
                                    {SET_RESOLUTIONS.map((value) => (
                                        <SelectItem key={value} value={value}>
                                            {resolutionLabel(value)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </FormField>
                        <FormField label="Tags" htmlFor="macro-tags" error={show("tags")}>
                            <TagInput id="macro-tags" value={form.tags} onChange={(tags) => set("tags", tags)} disabled={!editable} />
                        </FormField>
                        <FormField label="Requests">
                            <RequestBox value={form.requests} onChange={(requests) => set("requests", requests)} disabled={!editable} />
                        </FormField>
                    </div>

                    {form.resolution === "third_party_mod" && (
                        <FormField
                            label="Mod name"
                            htmlFor="macro-detail"
                            error={show("detail")}
                            hint="Saved with the resolution, so stats can count each mod."
                            className="sm:max-w-80"
                        >
                            <Input
                                id="macro-detail"
                                value={form.detail}
                                disabled={!editable}
                                onChange={(event) => set("detail", event.target.value)}
                                aria-invalid={!!show("detail") || undefined}
                            />
                        </FormField>
                    )}

                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                        <label className="flex flex-1 items-center gap-2.5">
                            <Switch checked={form.triage} onCheckedChange={(on) => set("triage", on)} disabled={!editable} />
                            <span className="flex flex-col">
                                <span className="text-[13px] leading-[18px] font-medium">Triage macro</span>
                                <span className="text-xs text-muted-foreground">Sending it doesn't claim the ticket.</span>
                            </span>
                        </label>
                        <FormField label="Knowledgebase article" htmlFor="macro-kb" error={show("kbUrl")} className="sm:flex-[1.4]">
                            <div className="relative">
                                <BookOpen className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    id="macro-kb"
                                    value={form.kbUrl.replace(/^https:\/\//, "")}
                                    disabled={!editable}
                                    placeholder="polyfrost.org/kb/..."
                                    onChange={(event) => {
                                        const text = event.target.value.trim();
                                        set("kbUrl", text && !/^https?:\/\//.test(text) ? `https://${text}` : text);
                                    }}
                                    className="pl-8"
                                    aria-invalid={!!show("kbUrl") || undefined}
                                />
                            </div>
                        </FormField>
                    </div>

                    <ErrorNote error={save.error} />
                    {touched && hasProblems && <p className="text-sm text-destructive">Fix the fields marked above, then save again.</p>}
                    </>
                    )}
                </div>

                <div className="flex min-w-0 flex-col gap-3">
                    <PreviewCard form={form} />
                    {macro && (
                        <Panel>
                            <SectionHead icon={<BarChart3 />} title="Use" />
                            <div className="mt-2.5 flex flex-col gap-2">
                                <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 text-[13px] leading-5">
                                    <span className="text-muted-foreground">Sent</span>
                                    <span>{macro.uses === 1 ? "Once in 30 days" : `${macro.uses.toLocaleString()} times in 30 days`}</span>
                                    <span className="text-muted-foreground">Suggested by</span>
                                    <span>{use ? (use.rules.length === 1 ? "1 rule" : `${use.rules.length} rules`) : "No rule"}</span>
                                </div>
                                {use && (
                                    <HBars
                                        columns="150px minmax(0,1fr) 76px"
                                        max={Math.max(...use.rules.map((rule) => rule.hits), 1)}
                                        rows={use.rules.map((rule) => ({
                                            key: rule.id,
                                            label: rule.name,
                                            value: rule.accepted,
                                            text: `${rule.accepted.toLocaleString()} of ${rule.hits.toLocaleString()}`,
                                        }))}
                                    />
                                )}
                            </div>
                        </Panel>
                    )}
                    {macro && (
                        <Panel>
                            <SectionHead icon={<CheckCheck />} title="Review" />
                            <p className="mt-1.5 text-xs text-muted-foreground">
                                {macro.reviewed_at
                                    ? `Last reviewed${macro.reviewed_by_name ? ` by ${macro.reviewed_by_name}` : ""} on ${shortDate(macro.reviewed_at)}.`
                                    : "Never reviewed."}{" "}
                                The 90-day clock restarts when you mark it reviewed.
                            </p>
                            {editable && (
                                <Button variant="outline" size="sm" className="mt-2.5" disabled={review.isPending} onClick={markReviewed}>
                                    <Check />
                                    Mark reviewed
                                </Button>
                            )}
                        </Panel>
                    )}
                </div>
            </div>

            {macro && (
                <DeleteMacroDialog macro={macro} use={use} open={deleting} onOpenChange={setDeleting} onDeleted={() => onOpen(undefined)} />
            )}
        </>
    );
}

function MacroReadView({ macro, owner }: { macro: MacroRow; owner: string }) {
    const reviewed = macro.reviewed_at ? daysAgoText(macro.reviewed_at) : "Never";
    return (
        <>
            <FormField label="Reply">
                <div className="rounded-lg border border-input px-3 py-2 text-[13px] leading-[19px] whitespace-pre-wrap dark:bg-input/30">{macro.body}</div>
            </FormField>
            <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 text-[13px] leading-5">
                <span className="text-muted-foreground">Category</span>
                <span>{macro.category ? categoryLabel(macro.category) : "Any"}</span>
                <span className="text-muted-foreground">Owner</span>
                <span>{owner}</span>
                <span className="text-muted-foreground">Reviewed</span>
                <span>{reviewed}</span>
            </div>
        </>
    );
}

function daysText(iso: string): string {
    const days = Math.floor(Math.max(0, Date.now() - new Date(iso).getTime()) / 86_400_000);
    if (days === 0) return "today";
    return days === 1 ? "yesterday" : `${days} days ago`;
}

function RequestBox({ value, onChange, disabled }: { value: RequestKind[]; onChange: (next: RequestKind[]) => void; disabled: boolean }) {
    const left = REQUEST_KINDS.filter((kind) => !value.includes(kind));
    return (
        <div className="flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg border border-input px-2 py-1.5 dark:bg-input/30">
            {value.map((kind) => (
                <span key={kind} className="inline-flex h-[22px] items-center gap-1 rounded-md bg-muted pr-1.5 pl-2 font-mono text-xs" title={REQUEST_LABELS[kind]}>
                    {kind}
                    {!disabled && (
                        <button
                            type="button"
                            aria-label={`Remove ${REQUEST_LABELS[kind]}`}
                            className="rounded-sm text-muted-foreground hover:text-foreground"
                            onClick={() => onChange(value.filter((item) => item !== kind))}
                        >
                            <X className="size-3" />
                        </button>
                    )}
                </span>
            ))}
            {!disabled && left.length > 0 && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button type="button" className="inline-flex h-[22px] items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                            {value.length === 0 && <Plus className="size-3" />}
                            Add…
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                        {left.map((kind) => (
                            <DropdownMenuItem key={kind} onSelect={() => onChange([...value, kind])}>
                                {REQUEST_LABELS[kind]}
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </div>
    );
}

function MarkdownLite({ text }: { text: string }) {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return (
        <>
            {parts.map((part, index) =>
                part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
                    <strong key={index} className="font-semibold">
                        {part.slice(2, -2)}
                    </strong>
                ) : (
                    <Fragment key={index}>{part}</Fragment>
                ),
            )}
        </>
    );
}

function onSendLine(form: Form): string {
    const parts: string[] = [];
    if (form.requests.length) {
        parts.push(
            `adds ${form.requests.length === 1 ? "a " : ""}${form.requests.map((kind) => (kind === "latest_log" ? "latest.log" : REQUEST_LABELS[kind].toLowerCase())).join(", ")} request${form.requests.length === 1 ? "" : "s"}`,
        );
    }
    if (form.resolution !== NONE) {
        parts.push(`resolves as ${form.resolution}${form.resolution === "third_party_mod" && form.detail.trim() ? ` · ${form.detail.trim()}` : ""}`);
    } else if (form.status === "pending") parts.push("sets Pending");
    else if (form.status === "on_hold") parts.push("sets On hold");
    if (form.tags.length) parts.push(`tags ${form.tags.join(", ")}`);
    const head = parts.length ? `On send: ${parts.join(", ")}.` : "On send: text only.";
    return form.triage ? `${head} Doesn't claim.` : head;
}

function osOf(text: string | undefined): Os | null {
    const value = (text ?? "").toLowerCase();
    if (value.includes("windows")) return "windows";
    if (value.includes("mac")) return "macos";
    if (value.includes("linux")) return "linux";
    return null;
}

function PreviewCard({ form }: { form: Form }) {
    const [picked, setPicked] = useState<number | null>(null);
    const [draft, setDraft] = useState("");
    const [open, setOpen] = useState(false);
    const list = useSupportQuery<ListPage<TicketSummary>>(
        ["tickets", "preview", picked],
        `/admin/support/tickets${query({ q: picked ? `#${picked}` : undefined, limit: 1 })}`,
        { staleTime: 60_000 },
    );
    const summary = picked ? list.data?.items.find((item) => item.number === picked) : list.data?.items[0];
    const detail = useSupportQuery<TicketDetail>(["ticket", summary?.id, "preview"], summary ? `/admin/support/tickets/${summary.id}${query({ mark_read: false })}` : null, {
        staleTime: 60_000,
    });
    const os = detail.data?.client_info?.os;
    const oneclient = (detail.data?.client_info?.launcher ?? "").toLowerCase() === "oneclient";
    const text = renderSample(form.body, {
        player: summary?.contact_name ?? "{{player}}",
        ticket: summary ? `#${summary.number}` : "{{ticket}}",
        setup: { os: osOf(os), oneclient },
    });
    const label = summary ? [`#${summary.number}`, summary.contact_name, os].filter(Boolean).join(" · ") : "Pick a ticket";
    return (
        <Panel>
            <SectionHead
                icon={<Eye />}
                title="Preview"
                right={
                    <Popover open={open} onOpenChange={setOpen}>
                        <PopoverTrigger asChild>
                            <button type="button" className="text-xs text-muted-foreground hover:text-foreground" aria-label="Preview on another ticket">
                                {label}
                            </button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-64">
                            <form
                                className="flex items-center gap-2"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    const value = Number(draft.replace(/^#/, "").trim());
                                    if (Number.isInteger(value) && value > 0) {
                                        setPicked(value);
                                        setOpen(false);
                                    }
                                }}
                            >
                                <Input
                                    value={draft}
                                    onChange={(event) => setDraft(event.target.value)}
                                    placeholder="Ticket #"
                                    inputMode="numeric"
                                    aria-label="Preview on ticket number"
                                    className="h-7"
                                />
                                <Button type="submit" size="sm" variant="outline" disabled={!draft.trim()}>
                                    Preview
                                </Button>
                            </form>
                        </PopoverContent>
                    </Popover>
                }
            />
            {picked && list.data && !summary && <p className="mt-2 text-xs text-destructive">No ticket #{picked} that you can see.</p>}
            <div className="mt-2.5 rounded-2xl bg-muted px-3 py-2 text-[13px] leading-[19px] break-words whitespace-pre-wrap">
                {form.body.trim() ? <MarkdownLite text={text} /> : <span className="text-muted-foreground">Nothing written yet.</span>}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{onSendLine(form)}</p>
        </Panel>
    );
}
