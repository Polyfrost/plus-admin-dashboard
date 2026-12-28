import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { SupportError, errorText, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { ago } from "@/lib/support/format";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FrostReason } from "@/components/support/feed/LinkApproval";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";

interface LinkSite {
    host: string;
    asks: number;
    reason: string | null;
    url: string;
    ticket_id: string;
    ticket_number: number;
    last_asked_at: string;
}

const missing = (error: unknown) => error instanceof SupportError && error.status === 404;

export function SuggestedSites({ admin }: { admin: boolean }) {
    // Under "link-approvals" so live link approval events refresh it too.
    const sites = useSupportQuery<{ items: LinkSite[]; total: number }>(["link-approvals", "sites"], "/admin/support/link-sites");
    const decide = useSupportMutation<{ host: string; decision: "allow" | "dismiss" }>(
        (session, { host, decision }) =>
            supportRequest(session, "PUT", `/admin/support/link-sites/${encodeURIComponent(host)}`, { decision }),
        [["link-approvals"], ["agent-settings"], ["history"]],
    );
    const [allowing, setAllowing] = useState<LinkSite | null>(null);

    const run = (host: string, decision: "allow" | "dismiss") =>
        decide.mutate(
            { host, decision },
            {
                onSuccess: () => toast.success(decision === "allow" ? `${host} is always allowed now.` : `${host} dismissed.`),
                onError: (error) => toast.error(missing(error) ? `${host} isn't waiting for an answer anymore.` : errorText(error)),
            },
        );

    if (sites.error) return missing(sites.error) ? null : <ErrorNote error={sites.error} />;
    if (!sites.data?.items.length) return null;

    return (
        <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2">
                <span className="text-[13px] font-medium">Suggested sites</span>
                <span className="text-xs text-muted-foreground">{sites.data.total}</span>
            </div>
            <ul className="flex flex-col divide-y rounded-lg border">
                {sites.data.items.map((site) => {
                    const busy = decide.isPending && decide.variables.host === site.host ? decide.variables.decision : null;
                    return (
                        <li key={site.host} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                            <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
                                <span className="font-mono text-[13px] font-medium break-all" title={site.url}>
                                    {site.host}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                    Asked {site.asks === 1 ? "once" : `${site.asks} times`} · last in{" "}
                                    <Link
                                        to="/support/tickets/$ticketId"
                                        params={{ ticketId: site.ticket_id }}
                                        className="text-foreground underline-offset-4 hover:underline"
                                    >
                                        #{site.ticket_number}
                                    </Link>
                                    , {ago(site.last_asked_at)}
                                </span>
                                <FrostReason approval={site} />
                            </div>
                            {admin && (
                                <div className="flex gap-1.5">
                                    <Button variant="outline" size="xs" disabled={decide.isPending} onClick={() => run(site.host, "dismiss")}>
                                        {busy === "dismiss" ? <Spinner className="size-3" /> : <X />}
                                        Dismiss
                                    </Button>
                                    <Button size="xs" disabled={decide.isPending} onClick={() => setAllowing(site)}>
                                        {busy === "allow" ? <Spinner className="size-3" /> : <Check />}
                                        Allow
                                    </Button>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
            <p className="text-xs text-muted-foreground">Frost asked to always allow these. Until an admin does, each link still waits for approval.</p>
            <ConfirmDialog
                open={allowing !== null}
                onCancel={() => setAllowing(null)}
                onConfirm={() => allowing && run(allowing.host, "allow")}
                title={`Always allow ${allowing?.host ?? "this site"}?`}
                description={`Frost can then send any link on ${allowing?.host ?? "this site"} and all its subdomains without a review. It asked for ${allowing?.url ?? "a link there"}.`}
                action="Allow"
                destructive={false}
            />
        </div>
    );
}
