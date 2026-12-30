import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, TriangleAlert, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { clockInline } from "@/lib/support/format";
import type { Issue, Project } from "@/lib/support/types";
import { Tag } from "@/components/support/shared";
import { linkedTickets, type GithubHealth, type IssueRow, type Unrecorded } from "@/components/support/issues/data";

export function TicketLinks({ issue }: { issue: Issue }) {
    const tickets = linkedTickets(issue);
    if (tickets.length === 0) return null;
    return (
        <>
            {tickets.map((ticket) => (
                <Link
                    key={ticket.id}
                    to="/support/tickets/$ticketId"
                    params={{ ticketId: ticket.id }}
                    className="text-foreground hover:underline"
                >
                    {ticket.number ? `#${ticket.number}` : "Ticket"}
                </Link>
            ))}
        </>
    );
}

export function ReasonChip({ issue, project }: { issue: IssueRow; project: Project | undefined }) {
    if (issue.draft_reason === "cap") {
        return (
            <Tag tone="amber" square title="The repo hit today's cap of issues Frost files. Filing by hand still works.">
                Daily cap
            </Tag>
        );
    }
    if (issue.draft_reason === "github_error") {
        return (
            <Tag tone="red" square icon={<TriangleAlert />} title="GitHub didn't take this issue when it was filed.">
                GitHub failed
            </Tag>
        );
    }
    if (issue.draft_reason === "mode") {
        const mode = issue.draft_mode ?? (project?.agent_mode === "shadow" || project?.agent_mode === "draft" ? project.agent_mode : null);
        return (
            <Tag tone={mode === "draft" ? "blue" : "outline"} square title="Frost saves issues as drafts while the project is in shadow or draft mode.">
                {mode ? `Mode: ${mode}` : "Agent mode"}
            </Tag>
        );
    }
    return (
        <Tag tone="gray" square>
            Draft
        </Tag>
    );
}

export function reasonText(issue: Issue): string {
    if (issue.draft_reason === "mode") {
        return "The ticket goes on hold when staff send Frost's draft. Filing this first takes the hold out of that draft, and the rest of it can still be sent.";
    }
    if (issue.draft_reason === "github_error") {
        return "GitHub didn't take this issue, so it was kept as a draft. The ticket stays on hold until someone files or discards it.";
    }
    if (issue.draft_reason === "cap") {
        return "Frost hit today's cap for this repo. The cap resets at 00:00 UTC. The ticket stays on hold until someone files or discards it.";
    }
    return "The ticket stays on hold until someone files or discards it.";
}

export function UnrecordedNote({ outcome, issue }: { outcome: Unrecorded; issue?: Issue }) {
    return (
        <div role="alert" className="flex flex-col gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            <span>The issue is on GitHub, but its tickets couldn't be updated. Resolve them by hand as Bug filed.</span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {outcome.url && (
                    <a
                        href={outcome.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                        {outcome.number ? `Issue #${outcome.number}` : "Open the issue"}
                        <ExternalLink className="size-3" />
                    </a>
                )}
                {issue && (
                    <span className="flex flex-wrap gap-2 text-muted-foreground">
                        <TicketLinks issue={issue} />
                    </span>
                )}
            </div>
        </div>
    );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cn("min-w-0 rounded-xl bg-card p-4 ring-1 ring-border", className)}>{children}</div>;
}

export function PanelHead({ icon, title, right }: { icon: ReactNode; title: ReactNode; right?: ReactNode }) {
    return (
        <div className="flex items-center gap-2 text-[15px] leading-[22px] font-semibold [&>svg]:size-4 [&>svg]:shrink-0">
            {icon}
            <span>{title}</span>
            {right && <span className="ml-auto flex items-center gap-1.5 font-normal">{right}</span>}
        </div>
    );
}

export function CountPill({ count }: { count: number }) {
    return (
        <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground tabular-nums">
            {count}
        </span>
    );
}

export type AskTone = "muted" | "green" | "amber";

const ASK_TONES: Record<AskTone, string> = {
    muted: "bg-muted text-muted-foreground",
    green: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
};

export function AskRow({
    icon,
    tone = "muted",
    title,
    meta,
    extra,
    actions,
    onOpen,
    openLabel,
}: {
    icon: ReactNode;
    tone?: AskTone;
    title: ReactNode;
    meta?: ReactNode;
    extra?: ReactNode;
    actions?: ReactNode;
    onOpen?: () => void;
    openLabel?: string;
}) {
    return (
        <li
            onClick={onOpen}
            className={cn(
                "relative grid grid-cols-[32px_minmax(0,1fr)] items-start gap-3 border-b px-4 py-3.5 last:border-b-0 sm:grid-cols-[32px_minmax(0,1fr)_auto]",
                onOpen && "cursor-pointer hover:bg-muted/30 has-[[data-open]:focus-visible]:bg-muted/30",
            )}
        >
            <span className={cn("grid size-8 place-items-center rounded-lg [&>svg]:size-8 [&>svg]:stroke-[2]", ASK_TONES[tone])}>{icon}</span>
            <div className="min-w-0">
                {onOpen ? (
                    <button
                        type="button"
                        data-open=""
                        aria-label={openLabel}
                        onClick={(event) => {
                            event.stopPropagation();
                            onOpen();
                        }}
                        className="flex flex-wrap items-center gap-2 text-left text-sm leading-5 font-medium focus-visible:outline-none"
                    >
                        {title}
                    </button>
                ) : (
                    <div className="flex flex-wrap items-center gap-2 text-sm leading-5 font-medium">{title}</div>
                )}
                {meta && <div className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{meta}</div>}
                {extra && <div className="mt-2 flex flex-col gap-2">{extra}</div>}
            </div>
            {actions && (
                <div
                    onClick={onOpen ? (event) => event.stopPropagation() : undefined}
                    className="col-span-2 flex flex-wrap items-center justify-end gap-1.5 sm:col-span-1"
                >
                    {actions}
                </div>
            )}
        </li>
    );
}

export function Notice({
    tone,
    icon,
    title,
    description,
    className,
}: {
    tone: "warn" | "info" | "plain";
    icon: ReactNode;
    title: ReactNode;
    description?: ReactNode;
    className?: string;
}) {
    return (
        <div
            role={tone === "info" ? undefined : "status"}
            className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 rounded-lg border px-2.5 py-2 text-sm [&>svg]:mt-0.5 [&>svg]:size-4",
                tone === "warn"
                    ? "border-amber-500/35 bg-[color-mix(in_oklab,var(--color-amber-500)_8%,var(--card))] [&>svg]:text-amber-700 dark:[&>svg]:text-amber-400"
                    : tone === "info"
                      ? "bg-card [&>svg]:text-primary"
                      : "bg-card",
                className,
            )}
        >
            {icon}
            <div className="font-medium">{title}</div>
            {description && <div className="col-start-2 text-[13px] text-muted-foreground">{description}</div>}
        </div>
    );
}

export function GithubDownNotice({ health, className }: { health: GithubHealth; className?: string }) {
    const last = health.last_success_at ? ` Last worked ${clockInline(health.last_success_at)}.` : "";
    return (
        <Notice
            tone="plain"
            icon={<WifiOff />}
            title="GitHub isn't answering"
            description={`Filing and duplicate search are paused, and drafts are kept.${last} Trying again every minute.`}
            className={className}
        />
    );
}

export function Token({ children }: { children: ReactNode }) {
    return <span className="inline-flex h-[22px] items-center rounded-md bg-muted px-2 text-xs whitespace-nowrap">{children}</span>;
}
