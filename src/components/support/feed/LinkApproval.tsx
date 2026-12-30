import { Link } from "@tanstack/react-router";
import { AlertTriangle, Check, Clock, Link2, Lock } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { errorText, supportRequest, useSupportMutation } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { until } from "@/lib/support/format";
import type { LinkApproval } from "@/lib/support/types";
import { Chip, Spinner } from "@/components/support/shared";
import { RichText } from "@/components/support/ticket/timeline/RichText";
import { Button } from "@/components/ui/button";

type Decision = "approve" | "deny" | "always_allow";

export function hostOf(approval: LinkApproval): string {
    if (approval.host) return approval.host;
    try {
        return new URL(approval.url).hostname;
    } catch {
        return approval.url;
    }
}

export function useLinkDecision() {
    return useSupportMutation<{ id: string; decision: Decision }>(
        (session, input) =>
            supportRequest(session, "PUT", `/admin/support/link-approvals/${input.id}`, { decision: input.decision }),
        [["feed"], ["link-approvals"], ["tickets"]],
    );
}

export function FrostReason({ approval }: { approval: Pick<LinkApproval, "reason" | "suggest_site"> }) {
    if (!approval.reason && !approval.suggest_site) return null;
    return (
        <div className="flex min-w-0 flex-col gap-0.5 text-xs text-muted-foreground">
            {/* A player may have steered this text, so it stays plain and quoted. */}
            {approval.reason && <p className="break-words">Frost's reason: "{approval.reason}"</p>}
            {approval.suggest_site && <p>Frost suggests always allowing this site.</p>}
        </div>
    );
}

export function LinkApprovalDetails({ approval, className }: { approval: LinkApproval; className?: string }) {
    const host = hostOf(approval);
    return (
        <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
            <div className="flex flex-wrap items-center gap-1.5">
                <Chip tone="muted" title="The host the link really goes to">
                    Goes to {host}
                </Chip>
                {approval.text_names_other_site && (
                    <p className="flex items-start gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-2 py-1 text-xs text-red-700 dark:text-red-300">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                            {approval.link_text
                                ? `The link text says ${approval.link_text}, but it goes to ${host}.`
                                : `The link text names a different site than ${host}.`}
                        </span>
                    </p>
                )}
            </div>
            <FrostReason approval={approval} />
            {approval.held_reply && (
                <blockquote className="line-clamp-4 border-l-2 pl-3 text-sm whitespace-pre-wrap text-muted-foreground">
                    <RichText content={approval.held_reply} />
                </blockquote>
            )}
        </div>
    );
}

export function LinkApprovalBody({ approval, now }: { approval: LinkApproval; now: number }) {
    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <p className="min-w-0 text-sm">
                Frost wants to send a link:{" "}
                <span className="font-mono text-xs break-all">{approval.url}</span>
            </p>
            <LinkApprovalDetails approval={approval} />
            {approval.status === "open" && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Clock className="size-3.5 shrink-0" />
                    Reply on hold · {until(approval.expires_at, now)} left, then it goes without the link
                </p>
            )}
        </div>
    );
}

function countdown(iso: string, now: number): string {
    const ms = new Date(iso).getTime() - now;
    if (ms <= 0) return "0:00";
    const total = Math.floor(ms / 1000);
    const minutes = Math.floor(total / 60);
    if (minutes >= 60) return until(iso, now);
    return `${minutes}:${String(total % 60).padStart(2, "0")}`;
}

export function LinkApprovalActions({
    approval,
    className,
    size = "sm",
    alwaysAllow = false,
}: {
    approval: LinkApproval;
    className?: string;
    size?: "sm" | "xs";
    alwaysAllow?: boolean;
}) {
    const access = useSupportAccess();
    const decide = useLinkDecision();
    if (!access.manage) {
        return <p className={cn("text-xs text-muted-foreground", className)}>Approving links needs Manage support.</p>;
    }
    if (approval.status !== "open") return null;
    const run = (decision: Decision) =>
        decide.mutate(
            { id: approval.id, decision },
            {
                onSuccess: () =>
                    toast.success(decision === "deny" ? "Link denied." : decision === "always_allow" ? "Site allowed." : "Link approved."),
                onError: (error) => toast.error(errorText(error)),
            },
        );
    const busy = decide.isPending ? decide.variables?.decision : null;
    const spinner = <Spinner className={size === "xs" ? "size-3" : undefined} />;
    const canAlways = access.admin && !approval.shared_host;
    return (
        <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
            <Button variant="outline" size={size} disabled={decide.isPending} onClick={() => run("deny")}>
                {busy === "deny" && spinner}
                Deny
            </Button>
            {alwaysAllow && (
                <Button
                    variant="outline"
                    size={size}
                    disabled={decide.isPending || !canAlways}
                    title={
                        !access.admin
                            ? "Admins only"
                            : approval.shared_host
                              ? "Anyone can post on this site, or it's a link shortener, so it can't be always allowed."
                              : undefined
                    }
                    onClick={() => run("always_allow")}
                >
                    {busy === "always_allow" ? spinner : <Lock />}
                    Always allow this site
                </Button>
            )}
            <Button size={size} disabled={decide.isPending} onClick={() => run("approve")}>
                {busy === "approve" ? spinner : <Check />}
                Approve
            </Button>
        </div>
    );
}

export function LinkApprovalBanner({ approval, now }: { approval: LinkApproval; now: number }) {
    return (
        <div className="grid grid-cols-[auto_1fr] items-start gap-x-2 gap-y-2 rounded-lg border border-amber-500/35 bg-[color-mix(in_oklab,var(--color-amber-500)_8%,var(--card))] px-2.5 py-2 text-sm lg:grid-cols-[auto_1fr_auto]">
            <Link2 className="mt-0.5 size-4 text-amber-700 dark:text-amber-400" />
            <div className="flex min-w-0 flex-col">
                <p className="min-w-0 font-medium break-words">
                    {approval.ticket_number !== undefined && (
                        <>
                            <Link
                                to="/support/tickets/$ticketId"
                                params={{ ticketId: approval.ticket_id }}
                                className="hover:underline"
                            >
                                #{approval.ticket_number}
                            </Link>
                            {" · "}
                        </>
                    )}
                    Frost wants to send a link: <span className="font-mono text-[13px] break-all">{approval.url.replace(/^https?:\/\//, "")}</span>
                </p>
                <p className="text-[13px] leading-5 text-muted-foreground">
                    It's not on the allowlist, so Frost holds the reply. {countdown(approval.expires_at, now)} left. With no
                    answer, the reply is rewritten, or goes out without the link.
                </p>
                {approval.text_names_other_site && (
                    <p className="mt-1 flex items-start gap-1.5 text-xs text-destructive">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                            {approval.link_text
                                ? `The link text says ${approval.link_text}, but it goes to ${hostOf(approval)}.`
                                : `The link text names a different site than ${hostOf(approval)}.`}
                        </span>
                    </p>
                )}
                <FrostReason approval={approval} />
            </div>
            <LinkApprovalActions approval={approval} alwaysAllow className="col-start-2 self-center lg:col-start-3" />
        </div>
    );
}
