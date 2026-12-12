import { useState, type ReactNode } from "react";
import { Bell, Check, CircleAlert, CircleCheck, Download, FileArchive, LoaderCircle, Lock, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { errorText, query, supportRequest, useInvalidateSupport, useSupportQuery } from "@/lib/support/api";
import { atClock, bytes, clock } from "@/lib/support/format";
import type { DataExport, Page, TicketSummary } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { DiscordMark, ErrorNote, InsetDialog, Spinner, Tag } from "@/components/support/shared";
import { Notice } from "@/components/support/tools/ui";
import { useTicket } from "@/components/support/ticket/context";
import { Block } from "@/components/support/ticket/sidebar/common";
import { nameOf, useStaffNames } from "@/components/support/ticket/sidebar/escalation";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { RING, shortDay, useTrackSidebarDialog } from "@/components/support/ticket/sidebar/ui";
import { cn } from "@/lib/utils";

const MAX_REASON = 500;

type Shown = DataExport["status"];

function shownStatus(item: DataExport, now: number): Shown {
    if (item.status === "ready" && item.expires_at && new Date(item.expires_at).getTime() <= now) return "expired";
    return item.status;
}

function when(iso: string): string {
    const text = clock(iso);
    return new Date(iso).toDateString() === new Date().toDateString() ? `Today ${text}` : text;
}

function StatusTag({ status }: { status: Shown }) {
    if (status === "running") return <Tag tone="blue" icon={<LoaderCircle className="animate-spin" />}>Running</Tag>;
    if (status === "ready") return <Tag tone="green" icon={<CircleCheck />}>Ready</Tag>;
    if (status === "failed") return <Tag tone="red" icon={<CircleAlert />}>Failed</Tag>;
    return <Tag tone="outline">Expired</Tag>;
}

function useContactName(): string {
    const { ticket } = useTicket();
    return ticket.contact?.display_name ?? ticket.contact_name ?? "this player";
}

function useStart(contactId: string | null) {
    const session = useSession();
    const invalidate = useInvalidateSupport();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const start = async (reason: string): Promise<{ ok: boolean; error?: unknown }> => {
        if (!contactId) return { ok: false };
        setBusy(true);
        setError(null);
        try {
            await supportRequest(session, "POST", `/admin/support/contacts/${contactId}/export`, { reason });
            await invalidate("exports", contactId);
            return { ok: true };
        } catch (caught) {
            setError(caught);
            return { ok: false, error: caught };
        } finally {
            setBusy(false);
        }
    };
    return { start, busy, error, setError };
}

export function DataExports() {
    const { ticket, access } = useTicket();
    const session = useSession();
    const invalidate = useInvalidateSupport();
    const contactId = ticket.contact?.id ?? null;
    const shown = access.admin && !!contactId;
    const names = useStaffNames(ticket, shown);
    const [open, setOpen] = useState(false);
    const [fetching, setFetching] = useState<string | null>(null);
    const retry = useStart(contactId);
    useTrackSidebarDialog(open);

    const exports = useSupportQuery<{ items: DataExport[] }>(
        ["exports", contactId],
        shown ? `/admin/support/contacts/${contactId}/exports` : null,
        { refetchInterval: (state) => (state.state.data?.items.some((item) => item.status === "running") ? 3000 : false) },
    );
    if (!shown) return null;

    const items = exports.data?.items ?? [];
    const now = Date.now();

    const download = async (item: DataExport) => {
        setFetching(item.id);
        try {
            const fresh = await supportRequest<DataExport>(session, "GET", `/admin/support/exports/${item.id}`);
            if (!fresh?.url) throw new Error("This export has no file to download anymore.");
            window.location.assign(fresh.url);
            void invalidate("exports", contactId);
        } catch (error) {
            toast.error(errorText(error));
        } finally {
            setFetching(null);
        }
    };

    const again = async (item: DataExport) => {
        const result = await retry.start(item.reason);
        if (result.ok) toast.success("Export started. You get a push when it's ready.");
        else if (result.error) toast.error(errorText(result.error));
    };

    const adminOnly = (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Lock className="size-3 shrink-0" />
            Only admins see this section.
        </span>
    );

    let body: ReactNode;
    if (exports.isPending) {
        body = (
            <div role="status" className="flex flex-col">
                {[0, 1].map((index) => (
                    <div key={index} className="flex flex-col gap-1.5 border-t py-2">
                        <Skeleton className="h-3 w-[70%]" />
                        <Skeleton className="h-2.5 w-[45%]" />
                    </div>
                ))}
            </div>
        );
    } else if (exports.error) {
        body = (
            <Notice
                tone="dest"
                icon={<CircleAlert />}
                title="Couldn't load exports"
                action={
                    <Button size="xs" variant="outline" onClick={() => void exports.refetch()}>
                        Try again
                    </Button>
                }
            >
                Check your connection and try again.
            </Notice>
        );
    } else if (items.length === 0) {
        body = (
            <>
                <div className="flex flex-col gap-0.5 border-t py-2.5">
                    <span className="text-sm">No exports yet</span>
                    <span className="text-xs text-muted-foreground">Export data builds one zip for a privacy request.</span>
                </div>
                {adminOnly}
            </>
        );
    } else {
        body = (
            <>
                <div className="flex flex-col">
                    {items.map((item) => {
                        const status = shownStatus(item, now);
                        const size = item.size_bytes !== null ? bytes(item.size_bytes) : null;
                        const by = item.requested_by_name ?? nameOf(names, item.requested_by, "an admin");
                        const title =
                            (status === "ready" || status === "expired") && size
                                ? `${when(item.created_at)} · ${size} · by ${by}`
                                : `${when(item.created_at)} · by ${by}`;
                        return (
                            <div key={item.id} className="flex flex-col gap-1 border-t py-2.5">
                                <div className="flex min-w-0 items-center gap-2">
                                    <FileArchive className="size-3.5 shrink-0 text-muted-foreground" />
                                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
                                    <StatusTag status={status} />
                                </div>
                                {status !== "running" && item.reason && <span className="line-clamp-2 text-xs text-muted-foreground">Reason: {item.reason}</span>}
                                <span className="text-xs text-muted-foreground">
                                    {status === "running"
                                        ? item.reason
                                        : status === "ready"
                                          ? `The download link works for one hour. The file is deleted ${shortDay(item.expires_at)}, 7 days after it was ready.`
                                          : status === "failed"
                                            ? `${item.failure_reason?.trim() || "The export failed."} Nothing was kept.`
                                            : `The file was deleted ${shortDay(item.expires_at)}, 7 days after it was ready.`}
                                </span>
                                {status === "ready" && (
                                    <div className="mt-1 flex items-center gap-2">
                                        <Button size="xs" variant="outline" disabled={fetching !== null} onClick={() => void download(item)}>
                                            {fetching === item.id ? <Spinner /> : <Download />}
                                            Download
                                        </Button>
                                        {item.downloaded_at && (
                                            <span className="text-xs text-muted-foreground">
                                                Downloaded{item.downloaded_by?.username ? ` by ${item.downloaded_by.username}` : ""} {atClock(item.downloaded_at)}
                                            </span>
                                        )}
                                    </div>
                                )}
                                {status === "failed" && (
                                    <div className="mt-1 flex items-center gap-2">
                                        <Button size="xs" variant="outline" disabled={retry.busy} onClick={() => void again(item)}>
                                            {retry.busy ? <Spinner /> : <RefreshCw />}
                                            Try again
                                        </Button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
                {adminOnly}
            </>
        );
    }

    return (
        <Block
            title="Data exports"
            actions={
                <Button size="xs" variant="outline" className={cn(open && RING)} onClick={() => setOpen(true)}>
                    <FileArchive />
                    Export data
                </Button>
            }
        >
            {body}
            <ExportDialog open={open} onOpenChange={setOpen} contactId={contactId} />
        </Block>
    );
}

function Included({ children, discord }: { children: ReactNode; discord?: boolean }) {
    return (
        <li className="flex items-start gap-2 text-[13px] leading-[18px]">
            {discord ? (
                <DiscordMark className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            ) : (
                <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            <span>{children}</span>
        </li>
    );
}

function ExportDialog({ open, onOpenChange, contactId }: { open: boolean; onOpenChange: (open: boolean) => void; contactId: string | null }) {
    const { ticket } = useTicket();
    const name = useContactName();
    const [reason, setReason] = useState("");
    const { start, busy, error, setError } = useStart(contactId);
    const trimmed = reason.trim();
    const recent = useSupportQuery<Page<TicketSummary>>(
        ["tickets", { q: name, contact: ticket.contact_id }],
        open && ticket.contact ? `/admin/support/tickets${query({ q: name })}` : null,
        { staleTime: 60_000 },
    );
    const count = recent.data && !recent.data.next ? recent.data.items.filter((item) => item.contact_id === ticket.contact_id).length : null;

    const close = (next: boolean) => {
        if (!next) {
            setReason("");
            setError(null);
        }
        onOpenChange(next);
    };

    const submit = async () => {
        if (!trimmed) return;
        if ((await start(trimmed)).ok) {
            toast.success("Export started. You get a push when it's ready.");
            close(false);
        }
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={close}
            width={440}
            title={`Export ${name}'s data`}
            description={`One zip with everything support keeps on ${name}, for a privacy request. You send it to ${name} yourself.`}
            footer={
                <>
                    <Button variant="outline" onClick={() => close(false)}>
                        Cancel
                    </Button>
                    <Button onClick={() => void submit()} disabled={!trimmed || busy}>
                        {busy ? <Spinner /> : <FileArchive />}
                        Start export
                    </Button>
                </>
            }
        >
            <FormField label="Reason" htmlFor="export-reason" help="Required. It's kept in the audit log with the export.">
                <Textarea
                    id="export-reason"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    maxLength={MAX_REASON}
                    className="min-h-[56px]"
                />
            </FormField>
            <div className="flex flex-col gap-1.5">
                <span className="text-sm leading-5 font-medium">What goes in the zip</span>
                <ul className="flex flex-col gap-1.5">
                    <Included>
                        {count !== null ? `${name}'s ${count} ${count === 1 ? "ticket" : "tickets"}` : `${name}'s tickets`}, with status, category, resolution, dates and game info
                    </Included>
                    <Included>Every message as {name} and staff saw it, with edits and deletes</Included>
                    <Included>Internal notes and whispers, with staff names shown as "Polyfrost team"</Included>
                    <Included>Ratings, log requests, test builds sent and {name}'s answers</Included>
                    <Included>The stored copies of {name}'s attachments</Included>
                    <Included discord>Files kept on Discord, listed by name only. {name} already has them.</Included>
                </ul>
            </div>
            <p className="text-xs text-muted-foreground">Left out: other players' data, what Frost cost to run, the admin audit log and the read log.</p>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Bell className="mt-0.5 size-3 shrink-0" />
                It runs in the background. You get a push when it's ready.
            </p>
            <ErrorNote error={error} />
        </InsetDialog>
    );
}
