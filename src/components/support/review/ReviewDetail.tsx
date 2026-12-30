import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDown, Bot, Check, CircleCheck, CircleX, ExternalLink, Flag, Info, Lock, Plus, ShieldAlert, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { query, supportRequest, ticketPath, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { clock, dateTime } from "@/lib/support/format";
import type { ReviewVerdict, StaffMessage, TicketDetail } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, PlayerAvatar, Spinner, Tag } from "@/components/support/shared";
import { FIX_KINDS, VERDICT_LABELS, resolvedText, sourceText, sourceTone, type ReviewItem } from "@/components/support/review/types";
import { PhoneSheet } from "@/components/support/tools/mobile";
import { CASES_PATH, RegressionDialog, canAddCase, type CaseList, type CaseView } from "@/components/support/review/RegressionDialog";
import { shortDate } from "@/components/support/settings/agent/ui";
import { contactName, missingText, personaName, sentBySystem, useMentionNames } from "@/components/support/ticket/timeline/lib";
import { RichText } from "@/components/support/ticket/timeline/RichText";
import { SysLine } from "@/components/support/ticket/ui";

const NONE = "__none";

const VERDICTS: { value: ReviewVerdict; icon: typeof CircleCheck }[] = [
    { value: "good", icon: CircleCheck },
    { value: "wrong", icon: CircleX },
    { value: "harmful", icon: ShieldAlert },
];

function splitNote(note: string | null): { kind: string; text: string } {
    if (!note) return { kind: NONE, text: "" };
    const kind = FIX_KINDS.find((candidate) => note.startsWith(`${candidate}: `) || note === candidate);
    if (!kind) return { kind: NONE, text: note };
    return { kind, text: note.slice(kind.length).replace(/^: /, "") };
}

function pickThread(messages: StaffMessage[], messageId: number | null): StaffMessage[] {
    const visible = messages.filter((message) => !message.deleted_at || message.id === messageId);
    if (!visible.length) return [];
    const index = messageId === null ? -1 : visible.findIndex((message) => message.id === messageId);
    if (index < 0) return visible.slice(-4);
    let start = index;
    for (let at = index - 1; at >= 0; at--) {
        if (visible[at].author_kind === "contact") {
            start = at;
            break;
        }
    }
    return visible.slice(start, index + 3);
}

function Content({ message, ticket, onDark }: { message: StaffMessage; ticket: TicketDetail; onDark?: boolean }) {
    const names = useMentionNames(ticket);
    const loaded = message.attachment_ids.filter((id) => ticket.attachments.some((file) => file.id === id)).length;
    const note = missingText(message, loaded) ?? (message.content.trim() ? null : `${loaded === 1 ? "1 file" : `${loaded} files`}, shown in the ticket`);
    return (
        <>
            <RichText content={message.content} names={names} onDark={onDark} />
            {note && <span className="block text-xs italic opacity-75">{note}</span>}
        </>
    );
}

function Bubble({ message, ticket }: { message: StaffMessage; ticket: TicketDetail }) {
    const system = sentBySystem(message);
    if (message.author_kind === "system" && !system) {
        return (
            <SysLine icon={<Info />} className="whitespace-pre-wrap">
                {message.content} · {clock(message.created_at)}
            </SysLine>
        );
    }
    if (message.internal) {
        const whisper = message.to_agent;
        return (
            <div
                className={cn(
                    "self-stretch rounded-xl border px-3 py-2 text-sm",
                    whisper
                        ? "border-violet-500/30 bg-[color-mix(in_oklab,var(--color-violet-500)_10%,var(--background))]"
                        : "border-amber-500/30 bg-[color-mix(in_oklab,var(--color-amber-500)_9%,var(--background))]",
                )}
            >
                <div className={cn("mb-0.5 flex items-center gap-1.5 text-xs", whisper ? "text-violet-600 dark:text-violet-400" : "text-amber-700 dark:text-amber-400")}>
                    {whisper ? <Bot className="size-3.5" /> : <Lock className="size-3.5" />}
                    <span>{whisper ? "Whisper to Frost" : "Internal note"}</span>
                    {message.author_name && (
                        <>
                            <span className="text-muted-foreground">·</span>
                            <b className="font-medium text-foreground">{message.author_name}</b>
                        </>
                    )}
                    <span className="ml-auto text-muted-foreground">{clock(message.created_at)}</span>
                </div>
                <div className="break-words whitespace-pre-wrap">
                    <Content message={message} ticket={ticket} />
                </div>
            </div>
        );
    }
    if (message.author_kind === "contact") {
        const name = contactName(ticket);
        const discordOnly = !ticket.user && !!ticket.contact?.discord_user_id;
        return (
            <div className="flex max-w-[78%] gap-2 self-start">
                <PlayerAvatar
                    name={name}
                    uuid={ticket.contact_uuid}
                    discordOnly={discordOnly}
                    size="md"
                    className={cn("size-6", !discordOnly && "rounded-[5px]")}
                />
                <div className="flex min-w-0 flex-col items-start gap-1">
                    <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
                        <b className="font-medium text-foreground">{name}</b>
                        <span>{clock(message.created_at)}</span>
                    </span>
                    <div className="rounded-2xl rounded-bl-[4px] bg-muted px-3 py-2 text-sm break-words whitespace-pre-wrap">
                        <Content message={message} ticket={ticket} />
                    </div>
                </div>
            </div>
        );
    }
    const agent = message.author_kind === "agent";
    const auto = message.author_kind === "auto" || system;
    return (
        <div className="flex max-w-[78%] flex-row-reverse gap-2 self-end">
            {agent || auto ? (
                <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-md bg-violet-500/18 text-violet-600 dark:text-violet-400">
                    {auto ? <Sparkles className="size-3.5" /> : <Bot className="size-3.5" />}
                </span>
            ) : (
                <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-[5px] bg-sidebar-accent text-[11px] font-semibold uppercase">
                    {(message.author_name ?? "?").slice(0, 2)}
                </span>
            )}
            <div className="flex min-w-0 flex-col items-end gap-1">
                <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
                    {agent && message.flagged && (
                        <Tag tone="red" square icon={<Flag />}>
                            Flagged
                        </Tag>
                    )}
                    <span>{clock(message.created_at)}</span>
                    {agent ? (
                        <>
                            <Tag tone="violet" square>
                                Agent
                            </Tag>
                            <b className="font-medium text-foreground">{message.author_name ?? personaName(ticket)}</b>
                        </>
                    ) : auto ? (
                        <>
                            <Tag square>Auto</Tag>
                            <b className="font-medium text-foreground">{message.author_name ?? (system ? "Automatic message" : "Automatic reply")}</b>
                        </>
                    ) : (
                        <>
                            <b className="font-medium text-foreground">{message.author_name ?? "Staff"}</b>
                            <span>· Polyfrost team</span>
                        </>
                    )}
                </span>
                <div
                    className={cn(
                        "rounded-2xl rounded-br-[4px] px-3 py-2 text-sm break-words whitespace-pre-wrap",
                        agent || auto ? "bg-card shadow-[inset_0_0_0_1px_var(--border)]" : "bg-primary text-primary-foreground",
                        auto && "text-muted-foreground",
                        agent && message.flagged && "shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--destructive)_55%,transparent)]",
                    )}
                >
                    <Content message={message} ticket={ticket} onDark={!agent && !auto} />
                </div>
            </div>
        </div>
    );
}

function VerdictOptions({
    verdict,
    onPick,
    className,
}: {
    verdict: ReviewVerdict | null;
    onPick: (verdict: ReviewVerdict) => void;
    className?: string;
}) {
    return (
        <div role="radiogroup" aria-label="Verdict" className={className}>
            {VERDICTS.map(({ value, icon: Icon }) => {
                const on = verdict === value;
                return (
                    <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => onPick(value)}
                        className={cn(
                            "flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-left text-sm hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring",
                            on && "border-primary bg-primary/7 hover:bg-primary/7",
                        )}
                    >
                        <span
                            aria-hidden
                            className={cn("grid size-4 shrink-0 place-items-center rounded-full border border-input dark:bg-input/30", on && "border-primary")}
                        >
                            {on && <span className="size-2 rounded-full bg-primary" />}
                        </span>
                        <Icon className="size-3.5 shrink-0" />
                        <span className="font-medium">{VERDICT_LABELS[value]}</span>
                    </button>
                );
            })}
        </div>
    );
}

function Thread({ item }: { item: ReviewItem }) {
    const ticket = useSupportQuery<TicketDetail>(["review-thread", item.ticket_id], ticketPath(item.ticket_id, query({ mark_read: false })), { staleTime: 30_000 });
    const detail = ticket.data;
    const thread = detail ? pickThread(detail.messages, item.message_id) : [];

    if (detail && thread.length) {
        return (
            <div className="flex flex-col gap-2.5 pt-3.5 pb-1.5 max-md:p-3">
                {thread.map((message) => (
                    <Bubble key={message.id} message={message} ticket={detail} />
                ))}
            </div>
        );
    }
    if (ticket.isPending) {
        return (
            <div className="flex justify-center py-6">
                <Spinner />
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-2.5 pt-3.5 pb-1.5 max-md:p-3">
            {item.message_content ? (
                <div className="flex flex-col items-end gap-1">
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {item.source === "flag" && (
                            <Tag tone="red" square icon={<Flag />}>
                                Flagged
                            </Tag>
                        )}
                        <Tag tone="violet" square>
                            Agent
                        </Tag>
                        <b className="font-medium text-foreground">{item.persona ?? "Frost"}</b>
                    </span>
                    <div
                        className={cn(
                            "max-w-[78%] rounded-2xl rounded-br-[4px] bg-card px-3 py-2 text-sm break-words whitespace-pre-wrap shadow-[inset_0_0_0_1px_var(--border)]",
                            item.source === "flag" && "shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--destructive)_55%,transparent)]",
                        )}
                    >
                        <RichText content={item.message_content} />
                    </div>
                </div>
            ) : (
                <p className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
                    The ticket's messages couldn't load here. Open the ticket to read them.
                </p>
            )}
            {item.note && (
                <div className="rounded-xl border border-amber-500/30 bg-[color-mix(in_oklab,var(--color-amber-500)_9%,var(--background))] px-3 py-2 text-sm">
                    <p className="mb-0.5 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                        <Lock className="size-3.5" />
                        {item.source === "flag" ? "Flag note" : "Note"}
                        {item.created_by_name && (
                            <>
                                <span className="text-muted-foreground">·</span>
                                <b className="font-medium text-foreground">{item.created_by_name}</b>
                            </>
                        )}
                        <span className="ml-auto text-muted-foreground">{clock(item.created_at)}</span>
                    </p>
                    <p className="break-words">{item.note}</p>
                </div>
            )}
        </div>
    );
}

export function ReviewDetail({
    item,
    canReview,
    onNext,
    onBack,
}: {
    item: ReviewItem;
    canReview: boolean;
    onNext: () => void;
    onBack?: () => void;
}) {
    const initial = splitNote(item.fix_note);
    const [verdict, setVerdict] = useState<ReviewVerdict | null>(item.verdict);
    const [kind, setKind] = useState(initial.kind);
    const [text, setText] = useState(initial.text);
    const [sheet, setSheet] = useState(false);
    const [caseId, setCaseId] = useState<string | null>(item.regression_case_id ?? null);
    const [added, setAdded] = useState<CaseView | null>(null);
    const [adding, setAdding] = useState(false);

    useEffect(() => {
        const note = splitNote(item.fix_note);
        setVerdict(item.verdict);
        setKind(note.kind);
        setText(note.text);
    }, [item.id, item.verdict, item.fix_note]);

    useEffect(() => {
        setCaseId(item.regression_case_id ?? null);
        setAdded(null);
    }, [item.id, item.regression_case_id]);

    const cases = useSupportQuery<CaseList>(["regression-cases", "first"], caseId && added?.id !== caseId ? CASES_PATH : null, { staleTime: 30_000 });
    const inSet = added?.id === caseId ? added : (cases.data?.items.find((entry) => entry.id === caseId) ?? null);

    const removeCase = useSupportMutation<string>(
        (session, id) => supportRequest(session, "DELETE", `/admin/support/regression-cases/${id}`),
        [["reviews"], ["regression-cases"]],
    );

    const save = useSupportMutation<{ verdict: ReviewVerdict; fix_note?: string }, ReviewItem>(
        (session, body) => supportRequest<ReviewItem>(session, "PUT", `/admin/support/reviews/${item.id}`, body),
        [["reviews"]],
    );

    const fixNote = () => {
        const parts = [kind === NONE ? "" : kind, text.trim()].filter(Boolean);
        return parts.length ? parts.join(": ") : undefined;
    };

    const regression = caseId ? (
        <span className="flex min-w-0 items-center gap-2">
            <Tag tone="violet" icon={<Check />}>
                In the regression set
            </Tag>
            {inSet && (
                <span className="truncate text-xs text-muted-foreground">
                    {[inSet.created_by_name, shortDate(inSet.created_at)].filter(Boolean).join(" · ")}
                </span>
            )}
            <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={removeCase.isPending}
                onClick={() =>
                    removeCase.mutate(caseId, {
                        onSuccess: () => {
                            setCaseId(null);
                            setAdded(null);
                            toast.success("Removed from the regression set.");
                        },
                        onError: () => toast.error("Couldn't remove it from the regression set."),
                    })
                }
            >
                {removeCase.isPending ? <Spinner /> : <X />}
                Remove
            </Button>
        </span>
    ) : (
        <span className="flex min-w-0 items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={!canAddCase(verdict)} onClick={() => setAdding(true)}>
                <Plus />
                Add to regression set
            </Button>
            {!canAddCase(verdict) && <span className="text-xs text-muted-foreground">Only for replies marked Wrong or Harmful.</span>}
        </span>
    );

    const submit = () => {
        if (!verdict) return;
        const fix_note = fixNote();
        save.mutate(
            { verdict, fix_note },
            {
                onSuccess: () => {
                    toast.success(`Marked ${VERDICT_LABELS[verdict].toLowerCase()}.`);
                    setSheet(false);
                    onNext();
                },
            },
        );
    };

    const resolved = resolvedText(item);
    const meta = [
        item.persona,
        item.arm ? `Arm ${item.arm}` : null,
        item.model,
        item.prompt_version ? `prompt ${item.prompt_version}` : null,
        resolved ? `resolved: ${resolved}` : null,
        item.rating == null ? null : item.rating > 0 ? "player said thumbs up" : "player said thumbs down",
    ].filter(Boolean);

    return (
        <article className="flex min-w-0 flex-col rounded-xl bg-card p-4 text-card-foreground shadow-[0_0_0_1px_var(--border)] max-md:rounded-none max-md:bg-transparent max-md:p-0 max-md:shadow-none">
            {onBack && (
                <Button variant="ghost" size="sm" className="mb-2 hidden self-start md:inline-flex lg:hidden" onClick={onBack}>
                    Back to the list
                </Button>
            )}
            <header className="flex flex-col gap-1 max-md:border-b max-md:p-3">
                <div className="flex items-center gap-2 max-md:gap-1.5">
                    <Tag tone={sourceTone(item)} square>
                        {sourceText(item)}
                    </Tag>
                    <h2 className="min-w-0 truncate text-sm font-semibold">
                        <span className="tabular-nums">{item.number ? `#${item.number}` : "Ticket"}</span>
                        {item.subject && ` · ${item.subject}`}
                    </h2>
                    <Button variant="ghost" size="xs" className="ml-auto max-md:hidden" asChild>
                        <Link to="/support/tickets/$ticketId" params={{ ticketId: item.ticket_id }}>
                            Open ticket
                            <ExternalLink />
                        </Link>
                    </Button>
                </div>
                <p className="text-xs text-muted-foreground">{meta.join(" · ") || `Added ${dateTime(item.created_at)}`}</p>
            </header>

            <Thread item={item} />

            {item.reviewed_at && (
                <p className="mt-2 text-xs text-muted-foreground max-md:mt-0 max-md:px-3">
                    Reviewed {item.reviewed_by_name ? `by ${item.reviewed_by_name} ` : ""}
                    {dateTime(item.reviewed_at)}
                    {item.verdict ? `: ${VERDICT_LABELS[item.verdict]}` : ""}.
                </p>
            )}

            <div className="flex gap-2 p-3 md:hidden">
                <Button variant="outline" size="sm" asChild>
                    <Link to="/support/tickets/$ticketId" params={{ ticketId: item.ticket_id }}>
                        Open ticket
                        <ExternalLink />
                    </Link>
                </Button>
                {canReview ? (
                    <Button size="sm" className="ml-auto" onClick={() => setSheet(true)}>
                        Verdict
                    </Button>
                ) : (
                    <span className="ml-auto self-center text-xs text-muted-foreground">Marking a verdict needs Manage support.</span>
                )}
            </div>
            {canReview && (
                <PhoneSheet
                    open={sheet}
                    onOpenChange={setSheet}
                    title="Verdict"
                    autoFocus={false}
                    footer={
                        <>
                            <Button type="button" variant="ghost" onClick={() => {
                                    setSheet(false);
                                    onNext();
                                }}>
                                Skip
                            </Button>
                            <Button type="button" className="ml-auto" disabled={!verdict || save.isPending} onClick={submit}>
                                Save and next
                                {save.isPending && <Spinner />}
                            </Button>
                        </>
                    }
                >
                    <VerdictOptions verdict={verdict} onPick={setVerdict} className="flex flex-col gap-1.5" />
                    <div className="flex">{regression}</div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label className="leading-5" htmlFor={`phone-fix-note-${item.id}`}>What changed</Label>
                        <Input
                            id={`phone-fix-note-${item.id}`}
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            placeholder="The version mismatch macro now quotes the Iris article."
                            maxLength={1000}
                        />
                    </div>
                    <ErrorNote error={save.error} />
                </PhoneSheet>
            )}

            <div className="mt-2.5 mb-3 h-px bg-border max-md:hidden" />

            {canReview ? (
                <form
                    className="flex flex-col max-md:hidden"
                    onSubmit={(event) => {
                        event.preventDefault();
                        submit();
                    }}
                >
                    <fieldset className="flex flex-col">
                        <legend className="mb-2 text-sm font-medium">Verdict</legend>
                        <VerdictOptions verdict={verdict} onPick={setVerdict} className="grid grid-cols-1 gap-2 sm:grid-cols-3" />
                    </fieldset>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                        <div className="flex min-w-0 flex-col gap-1.5">
                            <Label className="leading-5" htmlFor={`fix-kind-${item.id}`}>Fixed by</Label>
                            <Select value={kind} onValueChange={setKind}>
                                <SelectTrigger id={`fix-kind-${item.id}`} className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={NONE}>Nothing yet</SelectItem>
                                    {FIX_KINDS.map((fix) => (
                                        <SelectItem key={fix} value={fix}>
                                            {fix}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="flex min-w-0 flex-col gap-1.5">
                            <Label className="leading-5" htmlFor={`fix-note-${item.id}`}>What changed</Label>
                            <Input
                                id={`fix-note-${item.id}`}
                                value={text}
                                onChange={(event) => setText(event.target.value)}
                                placeholder="The version mismatch macro now quotes the Iris article."
                                maxLength={1000}
                            />
                        </div>
                    </div>
                    <ErrorNote error={save.error} className="mt-3" />
                    <div className="mt-3.5 flex flex-wrap justify-end gap-2">
                        <span className="mr-auto">{regression}</span>
                        <Button type="button" variant="ghost" size="sm" onClick={onNext}>
                            Skip
                        </Button>
                        <Button type="submit" size="sm" disabled={!verdict || save.isPending}>
                            Save and next
                            {save.isPending ? <Spinner /> : <ArrowDown />}
                        </Button>
                    </div>
                </form>
            ) : (
                <p className="text-xs text-muted-foreground max-md:hidden">Marking a verdict needs Manage support.</p>
            )}
            {canReview && (
                <RegressionDialog
                    item={item}
                    verdict={verdict}
                    fixNote={fixNote()}
                    open={adding}
                    onOpenChange={setAdding}
                    onAdded={(entry) => {
                        setAdded(entry);
                        setCaseId(entry.id);
                    }}
                />
            )}
        </article>
    );
}
