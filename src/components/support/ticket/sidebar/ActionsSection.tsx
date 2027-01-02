import { useEffect, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { AlarmClock, Ban, CircleHelp, Gift, GitMerge, Github, Rocket, Siren, Split, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supportRequest } from "@/lib/support/api";
import { dateTime } from "@/lib/support/format";
import { useGiftOptions } from "@/lib/support/gifts";
import { Button } from "@/components/ui/button";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { Block, projectName, putTicket, useAction, useCanWrite, useProjects } from "@/components/support/ticket/sidebar/common";
import { BlockDialog } from "@/components/support/ticket/sidebar/BlockDialog";
import { EscalateDialog } from "@/components/support/ticket/sidebar/EscalateDialog";
import { GiftDialog } from "@/components/support/ticket/sidebar/GiftDialog";
import { IncidentDialog, incidentList, useActiveIncidents } from "@/components/support/ticket/sidebar/IncidentDialog";
import { IssueDialog } from "@/components/support/ticket/sidebar/IssueDialog";
import { MergeDialog } from "@/components/support/ticket/sidebar/MergeDialog";
import { PrivacyDeleteDialog, privacySubject } from "@/components/support/ticket/sidebar/PrivacyDeleteDialog";
import { SnoozePopover } from "@/components/support/ticket/sidebar/SnoozeDialog";
import { WatchDialog } from "@/components/support/ticket/sidebar/ReleaseWatches";
import { RING, usePhoneSheet, useTrackSidebarDialog } from "@/components/support/ticket/sidebar/ui";
import { cn } from "@/lib/utils";
import { blockState } from "@/components/support/ticket/sidebar/PlayerSection";

type DialogName = "escalate" | "snooze" | "incident" | "merge" | "issue" | "block" | "watch" | "gift" | "privacy";

export function ActionsSection() {
    const { ticket, selection, access } = useTicket();
    const canWrite = useCanWrite();
    const action = useAction();
    const projects = useProjects();
    const incidents = useActiveIncidents(!!ticket.incident_id);
    const [dialog, setDialog] = useState<DialogName | null>(null);
    const phone = usePhoneSheet();
    useTrackSidebarDialog(dialog !== null);
    const fileAsked = useSearch({ strict: false, select: (search) => (search as { file?: string }).file === "issue" });
    const navigate = useNavigate();

    useEffect(() => {
        if (!fileAsked || phone) return;
        if (canWrite) setDialog("issue");
        void navigate({ to: ".", search: (previous) => ({ ...previous, file: undefined }), replace: true });
    }, [fileAsked, canWrite, phone, navigate]);

    const closed = ticket.status === "closed";
    const canGift = canWrite && !closed && !!ticket.user;
    const giftOptions = useGiftOptions(ticket.id, canGift);
    const gifts = canGift ? giftOptions.data : undefined;
    const noWatches = (ticket.release_watches ?? []).length === 0;
    const block = blockState(ticket.contact);
    const snoozed = (ticket.snoozed_until && new Date(ticket.snoozed_until).getTime() > Date.now()) || !!ticket.snooze_release;
    const incident = ticket.incident_id ? incidentList(incidents.data).find((item) => item.id === ticket.incident_id) : undefined;
    const canDeleteData = canWrite && access.admin && privacySubject(ticket) !== null;

    const opener = (name: DialogName) => ({
        open: dialog === name,
        onOpenChange: (open: boolean) => setDialog(open ? name : null),
    });

    const showStates = snoozed || !!ticket.incident_id;
    if (!canWrite && !showStates) return null;

    return (
        <Block title="Actions">
            {snoozed && (
                <div className="flex flex-col gap-1.5 rounded-md border px-3 py-2 text-xs">
                    <span className="flex items-center gap-1.5 font-medium">
                        <AlarmClock className="size-3.5" />
                        {ticket.snooze_release
                            ? `Snoozed until ${projectName(projects.data, ticket.snooze_release.project_id)}${
                                  ticket.snooze_release.mod_id ? ` ${ticket.snooze_release.mod_id}` : ""
                              } ${ticket.snooze_release.version} reaches this player`
                            : `Snoozed until ${dateTime(ticket.snoozed_until)}`}
                    </span>
                    {canWrite && (
                        <Button
                            size="xs"
                            variant="outline"
                            className="self-start"
                            disabled={action.busy !== null}
                            onClick={() => {
                                const reopen = ticket.status === "on_hold" && !ticket.incident_id;
                                void action
                                    .run("unsnooze", (session) =>
                                        putTicket(session, ticket.id, {
                                            snoozed_until: null,
                                            snooze_release: null,
                                            ...(reopen && { status: "open" as const }),
                                        }),
                                    )
                                    .then((result) => result.ok && toast.success(reopen ? "Ticket reopened." : "Snooze cleared."));
                            }}
                        >
                            {action.busy === "unsnooze" && <Spinner />}
                            Wake now
                        </Button>
                    )}
                </div>
            )}
            {ticket.incident_id && (
                <div className="flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs">
                    <Siren className="size-3.5 shrink-0" />
                    <span className="min-w-0 truncate">
                        In incident{" "}
                        <Link
                            to="/support/incidents/$incidentId"
                            params={{ incidentId: ticket.incident_id }}
                            className="font-medium text-primary hover:underline"
                        >
                            {incident?.title ?? "Open incident"}
                        </Link>
                    </span>
                </div>
            )}

            {canWrite && (
                <div className="flex flex-wrap gap-1.5">
                    {!ticket.escalated_at && (
                        <Button size="xs" variant="outline" className={cn(dialog === "escalate" && RING)} onClick={() => setDialog("escalate")} disabled={closed}>
                            <CircleHelp />
                            Needs dev
                        </Button>
                    )}
                    {!snoozed && (
                        <SnoozePopover {...opener("snooze")}>
                            <Button size="xs" variant="outline" className={cn(dialog === "snooze" && RING)} disabled={closed}>
                                <AlarmClock />
                                Snooze
                            </Button>
                        </SnoozePopover>
                    )}
                    {!ticket.incident_id && (
                        <Button size="xs" variant="outline" className={cn(dialog === "incident" && RING)} onClick={() => setDialog("incident")} disabled={closed}>
                            <Siren />
                            Add to incident
                        </Button>
                    )}
                    <Button
                        size="xs"
                        variant="outline"
                        className={cn(selection.active && RING)}
                        onClick={selection.start}
                        disabled={closed || selection.active}
                        title={closed ? "This ticket is closed." : undefined}
                    >
                        <Split />
                        Split
                    </Button>
                    <Button
                        size="xs"
                        variant="outline"
                        className={cn(dialog === "merge" && RING)}
                        onClick={() => setDialog("merge")}
                        disabled={closed}
                        title={closed ? "This ticket is closed." : undefined}
                    >
                        <GitMerge />
                        Merge into #…
                    </Button>
                    <Button size="xs" variant="outline" className={cn(dialog === "issue" && RING)} onClick={() => setDialog("issue")}>
                        <Github />
                        {phone ? "GitHub issue" : "Create GitHub issue"}
                    </Button>
                    {ticket.contact &&
                        (block ? (
                            <Button
                                size="xs"
                                variant="outline"
                                disabled={action.busy !== null}
                                onClick={() =>
                                    void action
                                        .run("unblock", (session) =>
                                            supportRequest(session, "DELETE", `/admin/support/contacts/${ticket.contact?.id}/block`),
                                        )
                                        .then((result) => result.ok && toast.success("Unblocked."))
                                }
                            >
                                {action.busy === "unblock" ? <Spinner /> : <Ban />}
                                Unblock
                            </Button>
                        ) : (
                            <Button size="xs" variant="outline" className={cn(dialog === "block" && RING)} onClick={() => setDialog("block")}>
                                <Ban />
                                Block contact
                            </Button>
                        ))}
                    {noWatches && (
                        <Button size="xs" variant="outline" className={cn(dialog === "watch" && RING)} onClick={() => setDialog("watch")}>
                            <Rocket />
                            Add release watch
                        </Button>
                    )}
                    {gifts && (
                        <Button
                            size="xs"
                            variant="outline"
                            className={cn(dialog === "gift" && RING)}
                            onClick={() => setDialog("gift")}
                            disabled={gifts.left === 0}
                            title={gifts.left === 0 ? `This player already got ${gifts.limit} gifts.` : undefined}
                        >
                            <Gift />
                            Gift cosmetics
                        </Button>
                    )}
                    {canDeleteData && (
                        <Button
                            size="xs"
                            variant="outline"
                            className={cn("text-destructive hover:text-destructive", dialog === "privacy" && RING)}
                            onClick={() => setDialog("privacy")}
                        >
                            <Trash2 />
                            Delete their data
                        </Button>
                    )}
                </div>
            )}
            <ErrorNote error={action.error} />

            {canWrite && (
                <>
                    <EscalateDialog {...opener("escalate")} />
                    <IncidentDialog {...opener("incident")} />
                    <MergeDialog {...opener("merge")} />
                    <IssueDialog {...opener("issue")} />
                    {noWatches && <WatchDialog watch={null} {...opener("watch")} />}
                    {ticket.contact && <BlockDialog {...opener("block")} />}
                    {gifts && <GiftDialog options={gifts} {...opener("gift")} />}
                    {canDeleteData && <PrivacyDeleteDialog {...opener("privacy")} />}
                </>
            )}
        </Block>
    );
}
