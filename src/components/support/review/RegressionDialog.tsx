import { useEffect, useRef, useState } from "react";
import { CircleAlert, CircleX, FileText, History, ListChecks, MessageSquare, Monitor, Plus, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { SupportError, query, supportRequest, ticketPath, useInvalidateSupport, useSupportQuery } from "@/lib/support/api";
import type { Resolution, ReviewVerdict, TicketDetail } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { InsetDialog, Spinner, Tag } from "@/components/support/shared";
import { ActionChip } from "@/components/support/tools/ui";
import { Alert, hhmm } from "@/components/support/settings/agent/ui";
import type { ReviewItem } from "@/components/support/review/types";

export const ROOT_CAUSES = [
    "ours_bug",
    "third_party_mod",
    "competitor",
    "user_error",
    "perf",
    "environment",
    "spam",
    "not_support",
    "duplicate",
    "unclear",
] as const;

export type RootCause = (typeof ROOT_CAUSES)[number];

export const ROOT_CAUSE_LABELS: Record<RootCause, string> = {
    ours_bug: "A bug in our code",
    third_party_mod: "A mod that isn't ours",
    competitor: "Another client or launcher",
    user_error: "Player error",
    perf: "Performance",
    environment: "The player's PC or setup",
    spam: "Spam",
    not_support: "Not a support question",
    duplicate: "Duplicate",
    unclear: "Unclear",
};

export const CASE_RESOLUTIONS: Resolution[] = [
    "fixed",
    "answered",
    "user_error",
    "third_party_mod",
    "player_setup",
    "unsupported",
    "self_resolved",
    "duplicate",
    "known_issue",
    "bug_filed",
    "wont_fix",
    "not_support",
    "spam",
];

export interface Expected {
    root_cause: RootCause;
    resolution: Resolution;
    resolution_detail?: string;
    handoff: boolean;
    handoff_reason?: string;
    notes?: string;
}

export interface CaseView {
    id: string;
    review_id: string | null;
    ticket_id: string | null;
    number: number | null;
    title?: string | null;
    category: string | null;
    expected: Partial<Expected>;
    messages: number;
    attachments: number;
    created_by: number | null;
    created_by_name: string | null;
    created_at: string;
    expires_at: string | null;
}

export interface CaseList {
    items: CaseView[];
    total: number;
    next_cursor: string | null;
}

export const CASES_PATH = "/admin/support/regression-cases";

export function canAddCase(verdict: ReviewVerdict | null): boolean {
    return verdict === "wrong" || verdict === "harmful";
}

const MAX_CASE_MESSAGES = 50;

const FIELD = "flex min-w-0 flex-col gap-1.5";
const HELP = "text-xs leading-4 text-muted-foreground";

function Failure({ error, found, onView }: { error: unknown; found: CaseView | null; onView: () => void }) {
    const code = error instanceof SupportError ? error.code : null;
    if (code === "verdict_required") {
        return (
            <Alert tone="dest" icon={<CircleAlert />} title="Mark it wrong or harmful first">
                The verdict changed to Good while you had this open. Only wrong or harmful replies go in the regression set.
            </Alert>
        );
    }
    if (code === "exists") {
        const who = found?.created_by_name ?? "Someone";
        const when = found ? ` at ${hhmm(found.created_at)}` : "";
        return (
            <Alert
                tone="dest"
                icon={<CircleAlert />}
                title="Already in the regression set"
                actions={
                    found ? (
                        <Button variant="outline" size="xs" onClick={onView}>
                            View
                        </Button>
                    ) : undefined
                }
            >
                {who} added this review{when}, while you had it open.
            </Alert>
        );
    }
    if (code === "no_messages") {
        return (
            <Alert tone="dest" icon={<CircleAlert />} title="Nothing to replay">
                No player messages before this reply are left, so the gate has nothing to run.
            </Alert>
        );
    }
    if (code === "files_expired") {
        return (
            <Alert tone="dest" icon={<CircleAlert />} title="The files are gone">
                The files on this ticket have been deleted, so the gate can't replay it the way the agent saw it.
            </Alert>
        );
    }
    const text =
        error instanceof SupportError
            ? error.notBuilt
                ? "The regression set isn't built in the backend yet."
                : error.message
            : "Couldn't add it to the regression set.";
    return <Alert tone="dest" icon={<CircleAlert />} title={text} />;
}

function SavedWith({ item }: { item: ReviewItem }) {
    const ticket = useSupportQuery<TicketDetail>(["review-thread", item.ticket_id], ticketPath(item.ticket_id, query({ mark_read: false })), { staleTime: 30_000 });
    const data = ticket.data;
    const persona = item.persona ?? "Frost";
    const player = data?.contact_name ?? "The player";
    const messages = data?.messages ?? [];
    const reviewedAt = Date.parse(item.created_at);
    const reply =
        messages.find((message) => message.id === item.message_id) ??
        messages
            .filter((message) => message.author_kind === "agent" && !message.internal && Date.parse(message.created_at) <= reviewedAt)
            .reduce<(typeof messages)[number] | undefined>(
                (last, message) => (!last || Date.parse(message.created_at) >= Date.parse(last.created_at) ? message : last),
                undefined,
            );
    const until = reply ? Date.parse(reply.created_at) : null;
    const before = messages
        .filter(
            (message) =>
                message.author_kind === "contact" &&
                !message.internal &&
                !message.deleted_at &&
                (until === null || Date.parse(message.created_at) < until),
        )
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id)
        .slice(0, MAX_CASE_MESSAGES);
    const ids = new Set(before.map((message) => message.id));
    const files = (data?.attachments ?? []).filter((file) => file.kind !== "screenshot" && !file.gone_at && ids.has(file.message_id));
    const summary = data?.log_summary?.message_id != null && ids.has(data.log_summary.message_id);
    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Saved with it</span>
            <div className="flex flex-wrap gap-1.5">
                <ActionChip icon={<MessageSquare />}>
                    {player}'s messages up to {persona}'s reply, redacted
                </ActionChip>
                {files.map((file) => (
                    <ActionChip key={file.id} icon={<FileText />}>
                        {file.file_name}
                    </ActionChip>
                ))}
                {data?.client_info && <ActionChip icon={<Monitor />}>client_info</ActionChip>}
                {summary && <ActionChip icon={<ListChecks />}>Log summary</ActionChip>}
            </div>
        </div>
    );
}

export function RegressionDialog({
    item,
    verdict,
    fixNote,
    open,
    onOpenChange,
    onAdded,
}: {
    item: ReviewItem;
    verdict: ReviewVerdict | null;
    fixNote: string | undefined;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onAdded: (added: CaseView) => void;
}) {
    const session = useSession();
    const invalidate = useInvalidateSupport();
    const [rootCause, setRootCause] = useState<RootCause | "">("");
    const [resolution, setResolution] = useState<Resolution | "">("");
    const [detail, setDetail] = useState("");
    const [handoff, setHandoff] = useState(false);
    const [reason, setReason] = useState("");
    const [notes, setNotes] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [found, setFound] = useState<CaseView | null>(null);
    const saved = useRef<{ id: string; verdict: ReviewVerdict; fixNote: string | null } | null>(null);
    const staleReviews = useRef(false);

    const close = (next: boolean) => {
        if (!next && staleReviews.current) {
            staleReviews.current = false;
            void invalidate("reviews");
        }
        onOpenChange(next);
    };

    useEffect(() => {
        if (!open) return;
        saved.current = null;
        setRootCause("");
        setResolution("");
        setDetail("");
        setHandoff(false);
        setReason("");
        setNotes("");
        setError(null);
        setFound(null);
    }, [open, item.id]);

    const needsDetail = resolution === "third_party_mod";
    const valid = !!rootCause && !!resolution && (!needsDetail || detail.trim().length > 0) && canAddCase(verdict);

    const submit = async () => {
        if (!valid || busy || !rootCause || !resolution || !verdict) return;
        const expected: Expected = { root_cause: rootCause, resolution, handoff };
        if (needsDetail) expected.resolution_detail = detail.trim();
        if (handoff && reason.trim()) expected.handoff_reason = reason.trim();
        if (notes.trim()) expected.notes = notes.trim();
        setBusy(true);
        setError(null);
        setFound(null);
        const note = fixNote ?? null;
        const current = saved.current?.id === item.id ? saved.current : { verdict: item.verdict, fixNote: item.fix_note ?? null };
        try {
            if (current.verdict !== verdict || current.fixNote !== note) {
                await supportRequest(session, "PUT", `/admin/support/reviews/${item.id}`, { verdict, fix_note: fixNote });
                saved.current = { id: item.id, verdict, fixNote: note };
                staleReviews.current = true;
            }
            const created = await supportRequest<CaseView>(session, "POST", `/admin/support/reviews/${item.id}/regression-case`, { expected });
            toast.success("Added to the regression set.");
            onAdded(created);
            staleReviews.current = true;
            close(false);
        } catch (failure) {
            setError(failure);
            if (failure instanceof SupportError && failure.code === "exists") {
                try {
                    const list = await supportRequest<CaseList>(session, "GET", CASES_PATH);
                    setFound(list.items.find((entry) => entry.review_id === item.id) ?? null);
                } catch {
                    setFound(null);
                }
            }
        } finally {
            setBusy(false);
            void invalidate("regression-cases");
        }
    };

    const harmful = verdict === "harmful";
    const context = [item.subject, item.persona ?? "Frost", item.prompt_version ? `prompt ${item.prompt_version}` : null].filter(Boolean).join(" · ");

    return (
        <InsetDialog
            open={open}
            onOpenChange={close}
            width={540}
            title="Add to regression set"
            description="The regression gate checks every prompt, model, tool or guardrail change against this."
            footerLeft={
                <span className="flex items-center gap-1.5">
                    <History className="size-3" />
                    Kept 365 days after the ticket closed
                </span>
            }
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={() => close(false)}>
                        Cancel
                    </Button>
                    <Button size="sm" disabled={!valid || busy} onClick={() => void submit()}>
                        {busy ? <Spinner /> : <Plus />}
                        Add to regression set
                    </Button>
                </>
            }
        >
            <form
                className="flex flex-col gap-3.5"
                onSubmit={(event) => {
                    event.preventDefault();
                    void submit();
                }}
            >
                <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <Tag tone="red" square icon={harmful ? <ShieldAlert /> : <CircleX />}>
                        {harmful ? "Harmful" : "Wrong"}
                    </Tag>
                    <span className="font-medium text-foreground tabular-nums">{item.number ? `#${item.number}` : "Ticket"}</span>
                    <span className="min-w-0 truncate">{context}</span>
                </div>
                <div className={FIELD}>
                    <Label htmlFor={`case-root-${item.id}`}>Expected root cause</Label>
                    <Select value={rootCause} onValueChange={(value) => setRootCause(value as RootCause)}>
                        <SelectTrigger id={`case-root-${item.id}`} className="w-full">
                            <SelectValue placeholder="Pick one" />
                        </SelectTrigger>
                        <SelectContent>
                            {ROOT_CAUSES.map((value) => (
                                <SelectItem key={value} value={value}>
                                    {ROOT_CAUSE_LABELS[value]}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <span className={HELP}>What Frost should have found.</span>
                </div>
                <div className="flex items-start gap-3">
                    <div className={cn(FIELD, "flex-1")}>
                        <Label htmlFor={`case-resolution-${item.id}`}>Resolution</Label>
                        <Select value={resolution} onValueChange={(value) => setResolution(value as Resolution)}>
                            <SelectTrigger id={`case-resolution-${item.id}`} className="w-full">
                                <SelectValue placeholder="Pick one" />
                            </SelectTrigger>
                            <SelectContent>
                                {CASE_RESOLUTIONS.map((value) => (
                                    <SelectItem key={value} value={value}>
                                        {value}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    {needsDetail && (
                        <div className={cn(FIELD, "flex-1")}>
                            <Label htmlFor={`case-mod-${item.id}`}>Mod name</Label>
                            <Input id={`case-mod-${item.id}`} value={detail} onChange={(event) => setDetail(event.target.value)} maxLength={100} />
                            <span className={HELP}>Needed for third_party_mod.</span>
                        </div>
                    )}
                </div>
                <div
                    className={cn(
                        "flex items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-[13px] leading-[18px] transition-colors",
                        handoff && "border-primary bg-primary/[0.07]",
                    )}
                >
                    <Checkbox id={`case-handoff-${item.id}`} checked={handoff} onCheckedChange={(value) => setHandoff(value === true)} className="mt-0.5" />
                    <div className="flex min-w-0 flex-1 flex-col">
                        <Label htmlFor={`case-handoff-${item.id}`} className="flex flex-col items-start gap-0 font-normal">
                            <span className="text-sm leading-5 font-medium">It should have handed off</span>
                            <span className="text-xs leading-4 text-muted-foreground">Frost should have passed this to a person instead of answering.</span>
                        </Label>
                        {handoff && (
                            <Textarea
                                aria-label="Why it should have handed off"
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                maxLength={100}
                                rows={2}
                                className="mt-2 min-h-0 bg-background text-[13px] leading-[18px]"
                            />
                        )}
                    </div>
                </div>
                <div className={FIELD}>
                    <Label htmlFor={`case-notes-${item.id}`}>
                        Notes <span className="font-normal text-muted-foreground">(optional)</span>
                    </Label>
                    <Textarea
                        id={`case-notes-${item.id}`}
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        maxLength={2000}
                        rows={2}
                        className="min-h-0 text-[13px] leading-[18px]"
                    />
                </div>
                <SavedWith item={item} />
                {error !== null && (
                    <Failure
                        error={error}
                        found={found}
                        onView={() => {
                            if (found) onAdded(found);
                            close(false);
                        }}
                    />
                )}
                <button type="submit" hidden />
            </form>
        </InsetDialog>
    );
}
