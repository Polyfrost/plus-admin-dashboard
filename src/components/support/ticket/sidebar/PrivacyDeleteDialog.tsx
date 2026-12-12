import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supportRequest } from "@/lib/support/api";
import type { TicketDetail } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { ISSUE_INVALIDATE } from "@/components/support/issues/data";
import { useTicket } from "@/components/support/ticket/context";
import { useAction } from "@/components/support/ticket/sidebar/common";

interface DeletionReport {
    contacts: number;
    tickets: number;
    files_pending: number;
    issues_edited: string[];
    issues_not_edited: string[];
    needs_you: string[];
}

export function privacySubject(ticket: TicketDetail): { user_id?: number; discord_user_id?: string } | null {
    const subject: { user_id?: number; discord_user_id?: string } = {};
    if (ticket.user) subject.user_id = ticket.user.id;
    if (ticket.contact?.discord_user_id) subject.discord_user_id = ticket.contact.discord_user_id;
    return subject.user_id !== undefined || subject.discord_user_id !== undefined ? subject : null;
}

function plural(count: number, one: string, many: string): string {
    return `${count} ${count === 1 ? one : many}`;
}

export function PrivacyDeleteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket } = useTicket();
    const action = useAction();
    const subject = privacySubject(ticket);
    const name = ticket.contact?.display_name ?? ticket.contact_name ?? "this person";

    const submit = async () => {
        if (!subject) return;
        const result = await action.run(
            "privacy",
            (session) => supportRequest<DeletionReport>(session, "POST", "/admin/support/privacy/deletions", subject),
            ISSUE_INVALIDATE,
        );
        if (!result.ok) return;
        const report = result.value;
        const parts = [`Deleted ${plural(report?.tickets ?? 0, "ticket", "tickets")} for ${name}.`];
        if (report && report.issues_not_edited.length > 0) {
            parts.push(`${plural(report.issues_not_edited.length, "GitHub issue still needs", "GitHub issues still need")} editing. Check Needs you.`);
        }
        if (report && report.files_pending > 0) {
            parts.push(`${plural(report.files_pending, "file is", "files are")} still being removed.`);
        }
        toast.success(parts.join(" "));
        onOpenChange(false);
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={440}
            scrim="dim"
            title={`Delete ${name}'s support data?`}
            description="Use this for a privacy request or an account deletion. It can't be undone."
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button variant="destructive" onClick={() => void submit()} disabled={!subject || action.busy !== null}>
                        {action.busy ? <Spinner /> : <Trash2 />}
                        Delete support data
                    </Button>
                </>
            }
        >
            <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">What gets deleted</span>
                <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-muted-foreground">
                    <li>Every support ticket from {name}, this one included, with all messages, notes and files.</li>
                    <li>Their support contact, including the Discord name and join date we kept.</li>
                    <li>Queued messages, uploads, link approvals, Discord delivery records and chat pointer replies.</li>
                    <li>Alerts that name them.</li>
                    <li>Log lines, versions and the ticket link in GitHub issues filed from their tickets. Each of those issues gets a Needs you item.</li>
                </ul>
            </div>
            <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">What stays</span>
                <p className="text-[13px] text-muted-foreground">Their Polyfrost account, purchases and cosmetics. This only removes support data.</p>
            </div>
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
