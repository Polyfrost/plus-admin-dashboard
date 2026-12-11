import { Link } from "@tanstack/react-router";
import { CircleCheck, CircleDot, CircleSlash, Copy, FileText, Trash2 } from "lucide-react";
import type { IssueState, LinkedIssue } from "@/lib/support/types";
import { useTicket } from "@/components/support/ticket/context";
import { Block } from "@/components/support/ticket/sidebar/common";
import { ItemRow } from "@/components/support/ticket/sidebar/ui";

const STATES: Record<IssueState, { label: string; className: string; icon: typeof CircleDot }> = {
    draft: { label: "Draft", className: "text-amber-600 dark:text-amber-400", icon: FileText },
    open: { label: "Open", className: "text-emerald-600 dark:text-emerald-400", icon: CircleDot },
    closed_completed: { label: "Closed as completed", className: "text-violet-600 dark:text-violet-400", icon: CircleCheck },
    closed_not_planned: { label: "Closed as not planned", className: "text-muted-foreground", icon: CircleSlash },
    closed_duplicate: { label: "Closed as duplicate", className: "text-muted-foreground", icon: Copy },
};

function prNumber(url: string): string | null {
    const match = url.match(/\/pull\/(\d+)/);
    return match ? `#${match[1]}` : null;
}

type IssueExtras = LinkedIssue & { fixed_in_version?: string | null; ticket_count?: number | null };

function IssueRow({ issue, withTitle }: { issue: IssueExtras; withTitle: boolean }) {
    const state = STATES[issue.state] ?? STATES.open;
    const StateIcon = issue.gone_at ? Trash2 : state.icon;
    const ref = issue.number ? `${issue.repo} #${issue.number}` : issue.repo;
    const name = withTitle && issue.title ? `${ref} · ${issue.title}` : ref;

    const parts: string[] = [];
    if (issue.gone_at) parts.push(issue.gone_reason === "transferred_out" ? "Moved out of Polyfrost" : "Deleted on GitHub");
    else {
        parts.push(state.label);
        if (issue.pr_url) parts.push(`PR ${prNumber(issue.pr_url) ?? ""} ${issue.pr_state ?? "open"}`.replace(/\s+/g, " ").trim());
        if (issue.fixed_in_version) parts.push(`fixed in ${issue.fixed_in_version}`);
        if (typeof issue.ticket_count === "number" && issue.ticket_count > 1) parts.push(`${issue.ticket_count} tickets`);
    }

    const title =
        issue.url && !issue.gone_at ? (
            <a href={issue.url} target="_blank" rel="noreferrer" className="hover:underline" title={issue.title}>
                {name}
            </a>
        ) : issue.state === "draft" ? (
            <Link to="/support/issues" className="hover:underline" title={issue.title}>
                {name}
            </Link>
        ) : (
            <span title={issue.title}>{name}</span>
        );

    return (
        <ItemRow
            icon={<StateIcon className={issue.gone_at ? "text-destructive" : state.className} />}
            title={title}
            sub={parts.join(" · ")}
        />
    );
}

export function LinkedIssues() {
    const { ticket } = useTicket();
    const issues = ticket.issues;
    if (!issues || issues.length === 0) return null;

    return (
        <Block title="Linked issues">
            <div className="flex flex-col gap-2.5">
                {issues.map((issue) => (
                    <IssueRow key={issue.id} issue={issue} withTitle={ticket.view !== "full"} />
                ))}
            </div>
        </Block>
    );
}
