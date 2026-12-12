import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bot, CircleDot, Siren, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { SupportError, errorText, supportRequest, useSupportMutation } from "@/lib/support/api";
import { ago } from "@/lib/support/format";
import { Button } from "@/components/ui/button";
import { ErrorNote, NotBuilt, Spinner } from "@/components/support/shared";
import { useCandidates, type CandidateView } from "@/components/support/incidents/fields";
import { IncidentForm } from "@/components/support/incidents/IncidentForm";

export function Candidates({ canEdit }: { canEdit: boolean }) {
    const { candidates, total, error: queryError, isPending, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = useCandidates();
    const [creating, setCreating] = useState<CandidateView | null>(null);
    const error = isFetchNextPageError ? null : queryError;

    if (isPending) return null;
    if (error && !(error instanceof SupportError && error.notBuilt)) return null;
    if (!error && candidates.length === 0) return null;

    return (
        <section className="flex flex-col gap-4" aria-label="Possible incidents">
            <div className="flex items-center gap-2">
                <Sparkles className="size-4" aria-hidden />
                <h2 className="text-[15px] leading-[22px] font-semibold">Possible incidents</h2>
                {total > 0 && (
                    <span className="ml-auto inline-flex h-5 items-center justify-center rounded-full bg-violet-500/15 px-2 text-xs font-medium text-violet-700 dark:text-violet-300">
                        {total}
                    </span>
                )}
            </div>
            {error ? (
                <NotBuilt what="Possible incidents" />
            ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                    {candidates.map((candidate) => (
                        <CandidateCard
                            key={candidate.id}
                            candidate={candidate}
                            canEdit={canEdit}
                            onCreate={() => setCreating(candidate)}
                        />
                    ))}
                </div>
            )}
            {!error && hasNextPage && (
                <div className="flex justify-center">
                    <Button variant="outline" size="sm" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
                        {isFetchingNextPage && <Spinner />}
                        Load more
                    </Button>
                </div>
            )}
            {isFetchNextPageError && <ErrorNote error={queryError} />}
            <IncidentForm
                open={creating !== null}
                onOpenChange={(open) => !open && setCreating(null)}
                candidate={creating ?? undefined}
            />
        </section>
    );
}

function CandidateCard({
    candidate,
    canEdit,
    onCreate,
}: {
    candidate: CandidateView;
    canEdit: boolean;
    onCreate: () => void;
}) {
    const fromIssue = candidate.source === "issue";
    const dismiss = useSupportMutation(
        (session, id: string) => supportRequest(session, "DELETE", `/admin/support/agent/incident-candidates/${id}`),
        [["incidents", "candidates"], ["feed"]],
    );
    const title = candidate.title ?? null;

    return (
        <article className="flex min-w-0 flex-col rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {fromIssue ? (
                    <CircleDot className="size-4 text-violet-600 dark:text-violet-300" aria-hidden />
                ) : (
                    <Bot className="size-4 text-violet-600 dark:text-violet-300" aria-hidden />
                )}
                <span>
                    {fromIssue ? "Raised by an issue" : "Raised by Frost"} · {ago(candidate.created_at)}
                </span>
            </div>
            {title && <h3 className="mt-1.5 text-sm font-medium break-words">{title}</h3>}
            <p className={title ? "mt-0.5 text-xs leading-4 text-muted-foreground break-words" : "mt-1.5 text-sm break-words"}>{candidate.summary}</p>
            {candidate.ticket_ids.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Matching tickets">
                    {candidate.ticket_ids.map((ticketId, index) => (
                        <li key={ticketId}>
                            <Link
                                to="/support/tickets/$ticketId"
                                params={{ ticketId }}
                                className="inline-flex h-5 items-center rounded-md bg-muted px-1.5 text-xs font-medium text-muted-foreground tabular-nums hover:text-foreground"
                            >
                                {candidate.numbers?.[index] !== undefined
                                    ? `#${candidate.numbers[index]}`
                                    : `${ticketId.slice(0, 8)}…`}
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
            {canEdit && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Button size="sm" onClick={onCreate}>
                        <Siren />
                        Create incident
                    </Button>
                    <Button
                        size="sm"
                        variant="ghost"
                        disabled={dismiss.isPending}
                        onClick={() =>
                            dismiss.mutate(candidate.id, {
                                onSuccess: () => toast.success("Dismissed."),
                                onError: (error) => toast.error(errorText(error)),
                            })
                        }
                    >
                        {dismiss.isPending && <Spinner />}
                        Dismiss
                    </Button>
                </div>
            )}
        </article>
    );
}
