import { useEffect, useState } from "react";
import { ChevronDown, Copy, Fingerprint, Lock, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
    addFingerprint,
    removeFingerprint,
    useCrashPicks,
    useIssueMutation,
    type CrashItem,
    type IssueDetail,
    type IssueFingerprint,
} from "@/lib/issues-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote, QueryState, Spinner, Tag, type TagTone } from "@/components/support/shared";
import { Block, Hint } from "@/components/support/ticket/sidebar/common";
import { AdaptiveDialog } from "@/components/support/tools/mobile";
import { SegTabs } from "@/components/support/tools/ui";
import { plural } from "@/components/issues/drawer/text";

const HASH = /^[0-9a-f]{64}$/;

const SOURCES: Record<string, { label: string; tone: TagTone; came: string }> = {
    tickets: { label: "From tickets", tone: "blue", came: "It came from linked tickets." },
    github_body: { label: "From the issue", tone: "violet", came: "It came from the crash report in the issue's description." },
    maintainer: { label: "Added by a maintainer", tone: "gray", came: "A maintainer added it." },
};

function sourceOf(source: string) {
    return SOURCES[source] ?? SOURCES.maintainer;
}

function sourceLabel(print: IssueFingerprint): string {
    const source = sourceOf(print.source);
    if (source === SOURCES.maintainer && print.added_by?.username) return `Added by ${print.added_by.username}`;
    return source.label;
}

function shortDay(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function RemovedRow({ print }: { print: IssueFingerprint }) {
    const who = print.removed_by?.username;
    const when = shortDay(print.removed_at);
    const by = [who ? `removed by ${who}` : "removed", when].filter(Boolean).join(", ");
    return (
        <div className="flex min-w-0 flex-col gap-1 border-b px-3 py-2.5 text-muted-foreground last:border-b-0">
            <div className="flex min-w-0 items-center gap-2">
                <Hash value={print.fingerprint} className="line-through" />
                <span className="min-w-0 truncate text-[13px] font-medium">{print.exception ?? "Unknown exception"}</span>
                <Tag square tone="gray">
                    Removed
                </Tag>
            </div>
            <span className="text-xs leading-4">Not this bug · {by}. New tickets and edits to the issue won't add it back.</span>
        </div>
    );
}

function Hash({ value, className }: { value: string; className?: string }) {
    return (
        <span title={value} className={cn("shrink-0 rounded-[5px] bg-muted px-1.5 py-px font-mono text-xs leading-4", className)}>
            {value.slice(0, 8)}
        </span>
    );
}

function Frames({ frames }: { frames: string[] }) {
    if (!frames.length) return null;
    return (
        <div className="flex min-w-0 flex-col rounded-md bg-muted/60 px-2 py-1 font-mono text-[11px] leading-[17px]">
            {frames.slice(0, 3).map((frame, index) => (
                <span key={`${frame}-${index}`} className="truncate" title={frame}>
                    at {frame}
                </span>
            ))}
        </div>
    );
}

function MatchNote({ print }: { print: IssueFingerprint }) {
    const others = print.also_on;
    if (!others.length) return null;
    const text = print.matches_here
        ? `Also on ${others.join(", ")}. This issue has more linked tickets, so new tickets match here.`
        : print.matched_issue
          ? `Also on ${others.join(", ")}. ${print.matched_issue} has more linked tickets, so new tickets match there.`
          : `Also on ${others.join(", ")}.`;
    return (
        <span className="flex items-start gap-1.5 text-xs leading-4 text-amber-700 dark:text-amber-400">
            <Copy className="mt-px size-3 shrink-0" />
            <span>{text}</span>
        </span>
    );
}

function ConfirmRemove({ print, pending, onCancel, onRemove }: { print: IssueFingerprint; pending: boolean; onCancel: () => void; onRemove: () => void }) {
    return (
        <div className="flex flex-col gap-1.5 rounded-lg border border-destructive/45 bg-destructive/[0.06] px-2.5 py-2">
            <span className="text-[13px] font-medium">Not this bug?</span>
            <span className="text-xs leading-4 text-muted-foreground">
                {sourceOf(print.source).came} Once removed, it stays removed: new tickets and edits to the description won't add it back.
            </span>
            <div className="flex justify-end gap-1.5">
                <Button size="xs" variant="outline" onClick={onCancel} disabled={pending}>
                    Cancel
                </Button>
                <Button size="xs" variant="destructive" onClick={onRemove} disabled={pending}>
                    {pending ? <Spinner /> : <X />}
                    Remove
                </Button>
            </div>
        </div>
    );
}

function FullRow({
    print,
    confirming,
    pending,
    onAsk,
    onCancel,
    onRemove,
}: {
    print: IssueFingerprint;
    confirming: boolean;
    pending: boolean;
    onAsk: () => void;
    onCancel: () => void;
    onRemove: () => void;
}) {
    const source = sourceOf(print.source);
    return (
        <div className="flex min-w-0 flex-col gap-1.5 border-b px-3 py-2.5 last:border-b-0">
            <div className="flex min-w-0 items-center gap-2">
                <Hash value={print.fingerprint} />
                <span className="min-w-0 truncate text-[13px] font-medium">{print.exception ?? "Unknown exception"}</span>
                <Button size="xs" variant={confirming ? "outline" : "ghost"} className="ml-auto shrink-0" onClick={onAsk} disabled={pending}>
                    <X />
                    Not this bug
                </Button>
            </div>
            <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                <Tag square tone={source.tone}>
                    {sourceLabel(print)}
                </Tag>
                <span className="tabular-nums">{print.tickets === 1 ? "1 ticket has it" : `${print.tickets.toLocaleString()} tickets have it`}</span>
            </div>
            {confirming ? <ConfirmRemove print={print} pending={pending} onCancel={onCancel} onRemove={onRemove} /> : <Frames frames={print.frames} />}
            <MatchNote print={print} />
        </div>
    );
}

function ShortRow({ print }: { print: IssueFingerprint }) {
    const [open, setOpen] = useState(false);
    const source = sourceOf(print.source);
    const details = print.frames.length > 0 || print.also_on.length > 0;
    return (
        <div className="flex min-w-0 flex-col gap-1.5 border-b px-3 py-2 last:border-b-0">
            <button
                type="button"
                aria-expanded={details ? open : undefined}
                disabled={!details}
                onClick={() => setOpen((value) => !value)}
                className="flex min-w-0 items-center gap-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
            >
                <Hash value={print.fingerprint} />
                <span className="min-w-0 truncate text-[13px] font-medium">{print.exception ?? "Unknown exception"}</span>
                <span className="ml-auto flex shrink-0 items-center gap-2">
                    <Tag square tone={source.tone}>
                        {sourceLabel(print)}
                    </Tag>
                    <span className="text-xs text-muted-foreground tabular-nums">{plural(print.tickets, "ticket")}</span>
                    {details && <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", open && "rotate-180")} />}
                </span>
            </button>
            {open && (
                <>
                    <Frames frames={print.frames} />
                    <MatchNote print={print} />
                </>
            )}
        </div>
    );
}

function crashSub(crash: CrashItem): string {
    const count = plural(crash.tickets_30d, "ticket");
    if (!crash.issue) return `${count} · no issue yet`;
    const ref = crash.issue.number !== null ? `${crash.issue.repo}#${crash.issue.number}` : crash.issue.repo;
    return `${count} · on ${ref}${crash.issue.state === "closed" ? ", closed" : ""}`;
}

function AddDialog({ issue, open, onOpenChange }: { issue: IssueDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
    const [tab, setTab] = useState<"pick" | "paste">("pick");
    const [picked, setPicked] = useState<string | null>(null);
    const [pasted, setPasted] = useState("");
    const crashes = useCrashPicks(issue.id, open);
    const add = useIssueMutation((session, fingerprint: string) => addFingerprint(session, issue.id, fingerprint));
    const have = new Set((issue.fingerprints ?? []).filter((print) => !print.removed).map((print) => print.fingerprint));
    const picks = (crashes.data?.pages ?? []).flatMap((page) => page.items).filter((crash) => !have.has(crash.fingerprint.toLowerCase()));
    const typed = pasted.trim().toLowerCase();
    const badPaste = typed.length > 0 && !HASH.test(typed);
    const chosen = tab === "pick" ? picked : HASH.test(typed) ? typed : null;
    const projectName = issue.project?.name;

    useEffect(() => {
        if (!open) return;
        setTab("pick");
        setPicked(null);
        setPasted("");
        add.reset();
    }, [open]);

    const submit = () => {
        if (!chosen) return;
        add.mutate(chosen, {
            onSuccess: () => {
                toast.success("Crash fingerprint added. New tickets with it match this issue.");
                onOpenChange(false);
            },
        });
    };

    return (
        <AdaptiveDialog
            open={open}
            onOpenChange={onOpenChange}
            width={480}
            autoFocus={false}
            title="Add a crash fingerprint"
            description={`To ${issue.repo}#${issue.number}`}
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={submit} disabled={!chosen || add.isPending}>
                        {add.isPending ? <Spinner /> : <Plus />}
                        Add
                    </Button>
                </>
            }
        >
            <SegTabs
                label="How to add it"
                value={tab}
                onChange={setTab}
                items={[
                    { id: "pick", label: "Pick from Crashes" },
                    { id: "paste", label: "Paste" },
                ]}
            />
            {tab === "pick" ? (
                <QueryState query={crashes} what="Crashes" rows={3}>
                    {picks.length === 0 && !crashes.hasNextPage ? (
                        <p className="rounded-[10px] border border-dashed px-3.5 py-3 text-[13px] text-muted-foreground">
                            {projectName ? `${projectName} has no other crashes to add.` : "No other crashes to add."}
                        </p>
                    ) : (
                        <div role="radiogroup" aria-label="Crashes" className="flex max-h-[300px] flex-col gap-1.5 overflow-y-auto">
                            {picks.map((crash) => {
                                const on = picked === crash.fingerprint;
                                const frame = crash.top_frame ?? crash.frames[0];
                                return (
                                    <button
                                        key={crash.fingerprint}
                                        type="button"
                                        role="radio"
                                        aria-checked={on}
                                        onClick={() => setPicked(crash.fingerprint)}
                                        className={cn(
                                            "flex w-full items-start gap-2.5 rounded-[10px] border px-3 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                                            on && "border-primary bg-primary/[0.07]",
                                        )}
                                    >
                                        <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input", on && "border-primary")}>
                                            {on && <span className="size-2 rounded-full bg-primary" />}
                                        </span>
                                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                            <span className="flex min-w-0 items-center gap-1.5">
                                                <Hash value={crash.fingerprint} />
                                                <span className="min-w-0 truncate text-[13px] font-medium">
                                                    {crash.exception}
                                                    {frame ? ` at ${frame}` : ""}
                                                </span>
                                            </span>
                                            <span className="text-xs text-muted-foreground">{crashSub(crash)}</span>
                                        </span>
                                    </button>
                                );
                            })}
                            {crashes.hasNextPage && (
                                <Button size="sm" variant="ghost" className="shrink-0" disabled={crashes.isFetchingNextPage} onClick={() => void crashes.fetchNextPage()}>
                                    {crashes.isFetchingNextPage && <Spinner />}
                                    {crashes.isFetchingNextPage ? "Loading more…" : "Show more crashes"}
                                </Button>
                            )}
                        </div>
                    )}
                </QueryState>
            ) : (
                <div className="flex flex-col gap-1.5">
                    <Input
                        value={pasted}
                        onChange={(event) => setPasted(event.target.value)}
                        placeholder="64-character fingerprint"
                        aria-label="Fingerprint"
                        aria-invalid={badPaste}
                        className="font-mono text-xs"
                        autoFocus
                    />
                    {badPaste && <p className="text-xs text-destructive">A fingerprint is 64 characters, 0 to 9 and a to f.</p>}
                </div>
            )}
            <Hint>{`${projectName ? `${projectName}'s crashes` : "Crashes"}, most tickets first. Paste takes a full fingerprint from a log summary.`}</Hint>
            <ErrorNote error={add.error} />
        </AdaptiveDialog>
    );
}

export function FingerprintsBlock({ issue, canManage }: { issue: IssueDetail; canManage: boolean }) {
    const [confirming, setConfirming] = useState<string | null>(null);
    const [adding, setAdding] = useState(false);
    const remove = useIssueMutation((session, fingerprint: string) => removeFingerprint(session, issue.id, fingerprint));
    if (issue.fingerprints === undefined) return null;
    const prints = canManage ? issue.fingerprints : issue.fingerprints.filter((print) => !print.removed);
    const title = (
        <span className="flex items-center gap-1.5">
            <Fingerprint className="size-3.5" />
            Crash fingerprints
        </span>
    );
    const owner = issue.project ? `${issue.project.name}'s maintainers add and remove these` : "Maintainers add and remove these";

    return (
        <Block
            title={title}
            actions={
                canManage && (
                    <Button size="xs" variant="outline" onClick={() => setAdding(true)}>
                        <Plus />
                        Add
                    </Button>
                )
            }
        >
            {canManage ? (
                <Hint>A new ticket with one of these crashes gets this issue as its matching issue.</Hint>
            ) : (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Lock className="size-3 shrink-0" />
                    {owner}
                </p>
            )}
            {prints.length === 0 ? (
                <Hint>No crash fingerprints yet.</Hint>
            ) : (
                <div className="flex min-w-0 flex-col rounded-[10px] border">
                    {prints.map((print) =>
                        print.removed ? (
                            <RemovedRow key={print.fingerprint} print={print} />
                        ) : canManage ? (
                            <FullRow
                                key={print.fingerprint}
                                print={print}
                                confirming={confirming === print.fingerprint}
                                pending={remove.isPending && remove.variables === print.fingerprint}
                                onAsk={() => setConfirming(print.fingerprint)}
                                onCancel={() => setConfirming(null)}
                                onRemove={() =>
                                    remove.mutate(print.fingerprint, {
                                        onSuccess: () => {
                                            setConfirming(null);
                                            toast.success("Removed. It won't come back from tickets or the description.");
                                        },
                                    })
                                }
                            />
                        ) : (
                            <ShortRow key={print.fingerprint} print={print} />
                        ),
                    )}
                </div>
            )}
            <ErrorNote error={remove.error} />
            {canManage && <AddDialog issue={issue} open={adding} onOpenChange={setAdding} />}
        </Block>
    );
}
