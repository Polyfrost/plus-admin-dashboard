import { useState, type ReactNode } from "react";
import { Check, CircleAlert, CircleCheck, Clock, Lightbulb, Pencil, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
    approveWorkaround,
    clearWorkaround,
    saveWorkaround,
    sendWorkaround,
    useIssueMutation,
    useSendPreview,
    type IssueDetail,
    type KnownWorkaround,
    type WorkaroundSent,
} from "@/lib/issues-api";
import { useSupportAccess } from "@/lib/support/access";
import { SupportError, isSupportError } from "@/lib/support/api";
import { shortDay } from "@/components/support/ticket/sidebar/ui";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ErrorNote, Spinner, Tag } from "@/components/support/shared";
import { Block, Hint } from "@/components/support/ticket/sidebar/common";
import { AdaptiveDialog } from "@/components/support/tools/mobile";
import { plural } from "@/components/issues/drawer/text";

const MAX = 300;

function stamp(iso: string | null | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    const day = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    return `${day}, ${time}`;
}

function Quote({ text, tone }: { text: string; tone?: "green" | "amber" }) {
    return (
        <p
            className={cn(
                "border-l-2 py-0.5 pl-3 text-[13px] leading-[18px] break-words whitespace-pre-wrap",
                tone === "green" ? "border-emerald-500" : tone === "amber" ? "border-amber-500" : "border-border",
            )}
        >
            {text}
        </p>
    );
}

function Label({ children }: { children: ReactNode }) {
    return <span className="text-xs text-muted-foreground">{children}</span>;
}

function Waiting() {
    return (
        <Tag tone="amber" icon={<Clock />} className="self-start">
            Waiting for support to approve
        </Tag>
    );
}

function Approved({ workaround }: { workaround: KnownWorkaround }) {
    const who = workaround.approved_by_name ?? "support";
    const when = workaround.approved_at ? `, ${shortDay(workaround.approved_at)}` : "";
    return (
        <Tag tone="green" icon={<CircleCheck />} className="self-start">
            Approved by {who}
            {when}
        </Tag>
    );
}

function PlayerLine({ text }: { text: string }) {
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Tag square tone="gray">
                    Auto
                </Tag>
                <span className="font-medium text-foreground">Polyfrost team</span>
                <Lightbulb className="size-3.5 text-violet-600 dark:text-violet-400" />
            </span>
            <p className="rounded-xl border bg-card px-3 py-2 text-[13px] leading-[18px] break-words">
                While the developers work on a fix, this may help: {text}
            </p>
        </div>
    );
}

function guardrailText(error: unknown): string | null {
    if (!(error instanceof SupportError) || error.status !== 422) return null;
    const message = typeof error.body.message === "string" ? error.body.message : null;
    return message ?? error.message;
}

function Editor({ initial, pending, error, onCancel, onSave }: { initial: string; pending: boolean; error: unknown; onCancel: () => void; onSave: (text: string) => void }) {
    const [text, setText] = useState(initial);
    const length = [...text.trim()].length;
    const over = length > MAX;
    const blocked = guardrailText(error);
    return (
        <div className="flex flex-col gap-2">
            <Textarea
                value={text}
                autoFocus
                onChange={(event) => setText(event.target.value)}
                aria-invalid={over || !!blocked}
                aria-label="Workaround"
                placeholder="Turn off Fast Render in Video settings until the fix is out."
                className="min-h-0 resize-none text-[13px] leading-[18px] md:text-[13px]"
            />
            <div className="flex items-start gap-2">
                {over ? (
                    <span className="text-xs text-destructive">Shorten it to {MAX} characters or fewer.</span>
                ) : (
                    !blocked && <span className="text-xs text-muted-foreground">Plain text. Links from the allowlist only.</span>
                )}
                <span className={cn("ml-auto text-xs whitespace-nowrap tabular-nums", over ? "font-medium text-destructive" : "text-muted-foreground")}>
                    {length} / {MAX}
                </span>
            </div>
            {blocked && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/45 px-3 py-2 text-destructive">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" />
                    <span className="flex flex-col gap-0.5">
                        <span className="text-[13px] font-medium">This can't be saved</span>
                        <span className="text-xs leading-4 text-destructive/90">{blocked}</span>
                    </span>
                </div>
            )}
            {!blocked && <ErrorNote error={error} />}
            <div className="flex justify-end gap-1.5">
                <Button size="sm" variant="outline" onClick={onCancel} disabled={pending}>
                    Cancel
                </Button>
                <Button size="sm" onClick={() => onSave(text.trim())} disabled={pending || over || length === 0}>
                    {pending && <Spinner />}
                    Save
                </Button>
            </div>
        </div>
    );
}

function sentLine(workaround: KnownWorkaround, result: WorkaroundSent | null): string {
    const when = stamp(workaround.sent_at);
    const by = workaround.sent_by_name ? ` by ${workaround.sent_by_name}` : "";
    if (!result) return `Sent to linked tickets ${when}${by}.`;
    const incidents = result.results.filter((row) => row.status === "skipped" && row.reason === "incident").length;
    const parts = [`Sent to ${plural(result.sent, "ticket")} ${when}${by}.`];
    if (incidents) parts.push(`${incidents} incident ${incidents === 1 ? "ticket" : "tickets"} skipped.`);
    const others = result.skipped - incidents;
    if (others > 0) parts.push(`${others} more skipped.`);
    if (result.failed) parts.push(`${result.failed} failed.`);
    return parts.join(" ");
}

const SKIP_REASONS: Record<string, string> = {
    incident: "in an incident",
    already_sent: "already got it",
    not_delivered: "couldn't reach the player",
    closed: "closed meanwhile",
    gone: "ticket is gone",
};

function skippedLine(result: WorkaroundSent | null): string | null {
    const rows = result?.results.filter((row) => row.status === "skipped") ?? [];
    if (!rows.length) return null;
    const named = rows.map((row) => (row.reason ? `#${row.number} (${SKIP_REASONS[row.reason] ?? row.reason.replace(/_/g, " ")})` : `#${row.number}`));
    return `Skipped ${named.join(", ")}.`;
}

function sendToast(sent: WorkaroundSent) {
    const parts = [`Sent to ${plural(sent.sent, "ticket")}.`];
    if (sent.skipped > 0) parts.push(`${sent.skipped} skipped.`);
    if (sent.failed > 0) parts.push(`${sent.failed} failed.`);
    if (sent.skipped > 0 || sent.failed > 0) toast.warning(parts.join(" "));
    else toast.success(parts[0]);
}

export function WorkaroundBlock({ issue, canManage }: { issue: IssueDetail; canManage: boolean }) {
    const support = useSupportAccess();
    const [editing, setEditing] = useState(false);
    const [clearing, setClearing] = useState(false);
    const [result, setResult] = useState<WorkaroundSent | null>(null);
    const save = useIssueMutation((session, text: string) => saveWorkaround(session, issue.id, text));
    const approve = useIssueMutation((session, revision: number) => approveWorkaround(session, issue.id, revision));
    const clear = useIssueMutation((session, _: void) => clearWorkaround(session, issue.id));
    const send = useIssueMutation((session, _: void) => sendWorkaround(session, issue.id));
    const workaround = issue.known_workaround;
    const canApprove = support.manage;
    const canSend = support.manage && !!workaround?.approved_text && !workaround.sent_this_version;
    const reach = useSendPreview(issue.id, canSend && !editing ? { kind: "question" } : null);

    if (workaround === undefined) return null;

    const canClear = canManage || support.manage;
    const mine = !!workaround?.written_by && workaround.written_by === support.userId;
    const writer = workaround?.written_by_name ?? "A maintainer";
    const title = (
        <span className="flex items-center gap-1.5">
            <Lightbulb className="size-3.5" />
            Known workaround
        </span>
    );

    const approveDraft = (revision: number, done: string) =>
        approve.mutate(revision, {
            onSuccess: () => {
                setResult(null);
                toast.success(done);
            },
        });
    const startEdit = () => {
        save.reset();
        setEditing(true);
    };
    const onSave = (text: string) =>
        save.mutate(text, {
            onSuccess: () => {
                setEditing(false);
                toast.success("Saved. Someone in support approves it before players get it.");
            },
        });
    const editTools = (
        <div className="flex flex-wrap gap-1.5">
            {canManage && (
                <Button size="sm" variant="outline" onClick={startEdit}>
                    <Pencil />
                    Edit
                </Button>
            )}
            {canClear && (
                <Button size="sm" variant="ghost" onClick={() => setClearing(true)}>
                    Clear
                </Button>
            )}
        </div>
    );

    const reached = reach.data ? reach.data.tickets.length : null;
    const failedRows = result && !workaround?.sent_this_version ? result.results.filter((row) => row.status === "failed") : [];
    const skipped = skippedLine(result);
    const skippedNote = skipped && (
        <p className="flex items-start gap-2 text-[13px] leading-[18px] text-amber-700 dark:text-amber-400">
            <CircleAlert className="mt-px size-3.5 shrink-0" />
            <span>{skipped}</span>
        </p>
    );
    const sendBlock = (
        <>
            <div className="flex flex-col gap-1.5">
                <Button
                    size="sm"
                    disabled={send.isPending || reached === 0}
                    onClick={() =>
                        send.mutate(undefined, {
                            onSuccess: (sent) => {
                                setResult(sent);
                                sendToast(sent);
                            },
                        })
                    }
                >
                    {send.isPending ? <Spinner /> : <Send />}
                    {failedRows.length > 0 ? "Send again" : "Send to linked tickets"}
                </Button>
                {failedRows.length > 0 && (
                    <p role="alert" className="flex items-start gap-2 text-[13px] leading-[18px] text-destructive">
                        <CircleAlert className="mt-px size-3.5 shrink-0" />
                        <span>
                            Couldn't send to {failedRows.map((row) => `#${row.number}`).join(", ")}. Send again to retry. Tickets that already got it are skipped.
                        </span>
                    </p>
                )}
                {skippedNote}
                <Hint className="leading-4">
                    {reached === null
                        ? "Every linked ticket that isn't closed gets it. Incident tickets are skipped."
                        : reached === 0
                          ? "No linked tickets are open, so there's nobody to send it to."
                          : `${plural(reached, "ticket")} that ${reached === 1 ? "isn't" : "aren't"} closed. Incident tickets are skipped.`}
                </Hint>
            </div>
            <ErrorNote error={send.error} />
        </>
    );

    let body: ReactNode;
    if (editing) {
        body = (
            <Editor
                initial={workaround?.draft_text ?? workaround?.approved_text ?? ""}
                pending={save.isPending}
                error={save.error}
                onCancel={() => setEditing(false)}
                onSave={onSave}
            />
        );
    } else if (!workaround || (!workaround.approved_text && !workaround.draft_text)) {
        body = canManage ? (
            <>
                <div className="flex flex-col items-center gap-2.5 rounded-[10px] border border-dashed px-3.5 py-4 text-center">
                    <span className="grid size-8 place-items-center rounded-lg bg-muted">
                        <Lightbulb className="size-4" />
                    </span>
                    <span className="flex flex-col gap-0.5">
                        <span className="text-sm font-medium">No workaround yet</span>
                        <span className="text-[13px] text-muted-foreground">A short tip players can try while the fix is coming.</span>
                    </span>
                    <Button size="sm" variant="outline" onClick={startEdit}>
                        <Pencil />
                        Write
                    </Button>
                </div>
                <Hint>Someone in support approves it before any player sees it.</Hint>
            </>
        ) : (
            <Hint>No workaround yet.</Hint>
        );
    } else if (!workaround.approved_text && workaround.draft_text) {
        const approver = canApprove && !mine;
        body = (
            <>
                <Waiting />
                <Quote text={workaround.draft_text} />
                <Hint className="leading-4">
                    {mine
                        ? `You wrote this ${stamp(workaround.written_at)}. Someone in support who didn't write it has to approve it. Until then players don't get it.`
                        : approver
                          ? `${writer} wrote this ${stamp(workaround.written_at)}. Once you approve it, Frost puts it in bug-filed replies and you can send it to linked tickets.`
                          : `${writer} wrote this ${stamp(workaround.written_at)}. Someone in support who didn't write it has to approve it. Until then players don't get it.`}
                </Hint>
                {approver ? (
                    <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" disabled={approve.isPending} onClick={() => approveDraft(workaround.revision, "Approved. Frost adds it to bug-filed replies.")}>
                            {approve.isPending ? <Spinner /> : <Check />}
                            Approve
                        </Button>
                        {canManage && (
                            <Button size="sm" variant="outline" onClick={startEdit}>
                                <Pencil />
                                Edit
                            </Button>
                        )}
                        {canClear && (
                            <Button size="sm" variant="ghost" onClick={() => setClearing(true)}>
                                Clear
                            </Button>
                        )}
                    </div>
                ) : (
                    editTools
                )}
            </>
        );
    } else if (workaround.approved_text && workaround.draft_text) {
        const approver = canApprove && !mine;
        body = (
            <>
                <Label>Players get</Label>
                <Quote text={workaround.approved_text} tone="green" />
                <Hint>Approved by {workaround.approved_by_name ?? "support"}{workaround.approved_at ? `, ${shortDay(workaround.approved_at)}` : ""}</Hint>
                {canSend && sendBlock}
                <Label>{mine ? "Your edit" : `${writer}'s edit`}</Label>
                <Quote text={workaround.draft_text} tone="amber" />
                <Waiting />
                <Hint className="leading-4">Players keep the approved text until someone in support approves the edit.</Hint>
                {approver ? (
                    <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" disabled={approve.isPending} onClick={() => approveDraft(workaround.revision, "Edit approved. Players get the new text.")}>
                            {approve.isPending ? <Spinner /> : <Check />}
                            Approve
                        </Button>
                        {canManage && (
                            <Button size="sm" variant="outline" onClick={startEdit}>
                                <Pencil />
                                Edit
                            </Button>
                        )}
                        {canClear && (
                            <Button size="sm" variant="ghost" onClick={() => setClearing(true)}>
                                Clear
                            </Button>
                        )}
                    </div>
                ) : (
                    (canManage || canClear) && editTools
                )}
            </>
        );
    } else {
        const text = workaround.approved_text!;
        body = support.manage ? (
            workaround.sent_this_version ? (
                <>
                    <Approved workaround={workaround} />
                    <Quote text={text} />
                    <p className="flex items-start gap-2 text-[13px] leading-[18px]">
                        <CircleCheck className="mt-px size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>{sentLine(workaround, result)}</span>
                    </p>
                    {skippedNote}
                    <div className="flex flex-col gap-1.5">
                        <Button size="sm" variant="outline" disabled>
                            <Check />
                            Sent to linked tickets
                        </Button>
                        <Hint className="leading-4">Each approved version goes out once. An approved edit can go out again.</Hint>
                    </div>
                    {(canManage || canClear) && editTools}
                </>
            ) : (
                <>
                    <Approved workaround={workaround} />
                    <Label>Players get</Label>
                    <PlayerLine text={text} />
                    <Hint>Frost also adds it to bug-filed replies.</Hint>
                    {sendBlock}
                    {(canManage || canClear) && editTools}
                </>
            )
        ) : (
            <>
                <Approved workaround={workaround} />
                <Quote text={text} />
                <Hint>Frost also adds it to bug-filed replies.</Hint>
                {(canManage || canClear) && editTools}
            </>
        );
    }

    return (
        <Block title={title}>
            {body}
            {isSupportError(approve.error, "draft_changed") ? (
                <Hint className="leading-4 text-destructive">The text changed while you were reading it. Check the new version above, then approve again.</Hint>
            ) : (
                <ErrorNote error={approve.error} />
            )}
            <AdaptiveDialog
                open={clearing}
                onOpenChange={(open) => {
                    setClearing(open);
                    if (open) clear.reset();
                }}
                width={320}
                autoFocus={false}
                title="Clear the workaround?"
                description="Players stop getting it, and Frost stops adding it to bug-filed replies. Lines already sent stay in their tickets."
                footer={
                    <>
                        <Button variant="outline" onClick={() => setClearing(false)}>
                            Cancel
                        </Button>
                        <Button
                            variant="destructive"
                            disabled={clear.isPending}
                            onClick={() =>
                                clear.mutate(undefined, {
                                    onSuccess: () => {
                                        setClearing(false);
                                        setEditing(false);
                                        toast.success("Workaround cleared.");
                                    },
                                })
                            }
                        >
                            {clear.isPending ? <Spinner /> : <Trash2 />}
                            Clear
                        </Button>
                    </>
                }
            >
                <ErrorNote error={clear.error} />
            </AdaptiveDialog>
        </Block>
    );
}
