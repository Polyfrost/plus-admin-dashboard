import { AlertTriangle, Check, Globe, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { errorText, supportRequest, useSupportMutation } from "@/lib/support/api";
import { until } from "@/lib/support/format";
import type { LinkApproval, TicketDetail } from "@/lib/support/types";
import { useSupportAccess } from "@/lib/support/access";
import { Spinner } from "@/components/support/shared";
import { FrostReason } from "@/components/support/feed/LinkApproval";
import { RichText } from "@/components/support/ticket/timeline/RichText";
import { Button } from "@/components/ui/button";

type Decision = "approve" | "deny" | "always_allow";

const DONE: Record<Decision, string> = {
    approve: "Link approved.",
    deny: "Link denied. The reply is rewritten, or goes out without the link.",
    always_allow: "Link approved, and the site is always allowed now.",
};

export function LinkApprovalCard({ ticket, approval }: { ticket: TicketDetail; approval: LinkApproval }) {
    const access = useSupportAccess();
    const decide = useSupportMutation<Decision>(
        (session, decision) => supportRequest(session, "PUT", `/admin/support/link-approvals/${approval.id}`, { decision }),
        [["ticket", ticket.id], ["link-approvals"], ["feed"]],
    );
    const run = (decision: Decision) =>
        decide.mutate(decision, {
            onSuccess: () => toast.success(DONE[decision]),
            onError: (error) => toast.error(errorText(error)),
        });
    const pending = decide.isPending ? decide.variables : null;
    const open = approval.status === "open";

    return (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm">
            <div className="flex items-start justify-between gap-2">
                <p className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
                    <Globe className="size-4 shrink-0" />
                    {open ? "Link waiting for approval" : `Link ${approval.status}`}
                </p>
                {open && <span className="shrink-0 text-xs text-muted-foreground">Expires in {until(approval.expires_at)}</span>}
            </div>
            <div className="min-w-0">
                <a href={approval.url} target="_blank" rel="noreferrer noopener" className="block font-mono text-xs break-all underline-offset-4 hover:underline">
                    {approval.url}
                </a>
                <p className="text-xs text-muted-foreground">
                    Goes to <span className="font-mono text-foreground">{approval.host}</span>
                    {approval.link_text ? ` · link text "${approval.link_text}"` : ""}
                </p>
            </div>
            {approval.text_names_other_site && (
                <p className="flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300">
                    <AlertTriangle className="mt-px size-3.5 shrink-0" />
                    The link text names a different site than the one it goes to.
                </p>
            )}
            <FrostReason approval={approval} />
            {approval.held_reply && (
                <blockquote className="border-l-2 pl-2 text-xs whitespace-pre-wrap text-muted-foreground">
                    <RichText content={approval.held_reply} />
                </blockquote>
            )}
            {open && ticket.can_manage && (
                <div className="flex flex-wrap gap-2">
                    <Button size="xs" onClick={() => run("approve")} disabled={decide.isPending}>
                        {pending === "approve" ? <Spinner className="size-3" /> : <Check />}
                        Approve
                    </Button>
                    <Button size="xs" variant="outline" onClick={() => run("deny")} disabled={decide.isPending}>
                        {pending === "deny" ? <Spinner className="size-3" /> : <X />}
                        Deny
                    </Button>
                    {access.admin && approval.shared_host === false && (
                        <Button size="xs" variant="ghost" onClick={() => run("always_allow")} disabled={decide.isPending}>
                            {pending === "always_allow" ? <Spinner className="size-3" /> : <ShieldCheck />}
                            Always allow this site
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}
