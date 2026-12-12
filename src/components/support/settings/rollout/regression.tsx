import { useState } from "react";
import { useInfiniteQuery, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { Download, ListChecks, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { SupportError, query, supportKey, supportRequest, supportText } from "@/lib/support/api";
import { Button } from "@/components/ui/button";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { Card, Head, shortDate } from "@/components/support/settings/agent/ui";
import { CASES_PATH, ROOT_CAUSE_LABELS, type CaseList, type CaseView } from "@/components/support/review/RegressionDialog";

function useCases() {
    const session = useSession();
    return useInfiniteQuery<CaseList, Error, InfiniteData<CaseList>, QueryKey, string | null>({
        queryKey: supportKey(session.env, "regression-cases", "list"),
        queryFn: ({ pageParam }) => supportRequest<CaseList>(session, "GET", `${CASES_PATH}${query({ cursor: pageParam })}`),
        initialPageParam: null,
        getNextPageParam: (last) => last.next_cursor ?? null,
        enabled: true,
        staleTime: 30_000,
        retry: (count, error) => !(error instanceof SupportError && error.status < 500) && count < 2,
    });
}

function title(entry: CaseView): string {
    if (entry.title?.trim()) return entry.title.trim();
    const notes = entry.expected.notes?.split("\n")[0]?.trim();
    const cause = entry.expected.root_cause;
    return notes || (cause && (ROOT_CAUSE_LABELS[cause] ?? cause)) || "No root cause";
}

function sub(entry: CaseView): string {
    const expected = entry.expected;
    return [
        expected.resolution,
        expected.resolution_detail,
        expected.handoff ? "should hand off" : null,
        entry.created_by_name,
        shortDate(entry.created_at),
    ]
        .filter(Boolean)
        .join(" · ");
}

function ExportButton() {
    const session = useSession();
    const [busy, setBusy] = useState(false);

    const run = async () => {
        setBusy(true);
        try {
            const text = await supportText(session, `${CASES_PATH}/export`);
            const url = URL.createObjectURL(new Blob([text], { type: "application/x-ndjson" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = "regression-cases.jsonl";
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
        } catch {
            toast.error("Couldn't export the regression set.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Button variant="outline" size="xs" disabled={busy} onClick={() => void run()}>
            {busy ? <Spinner /> : <Download />}
            Export
        </Button>
    );
}

function DeleteButton({ entry }: { entry: CaseView }) {
    const session = useSession();
    const client = useQueryClient();
    const [busy, setBusy] = useState(false);

    const run = async () => {
        setBusy(true);
        try {
            await supportRequest(session, "DELETE", `${CASES_PATH}/${entry.id}`);
            toast.success(entry.number ? `Removed #${entry.number} from the regression set.` : "Removed it from the regression set.");
            await Promise.all([
                client.invalidateQueries({ queryKey: supportKey(session.env, "regression-cases") }),
                client.invalidateQueries({ queryKey: supportKey(session.env, "reviews") }),
            ]);
        } catch {
            toast.error("Couldn't remove it from the regression set.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Button
            variant="ghost"
            size="icon-xs"
            className="ml-auto shrink-0"
            disabled={busy}
            aria-label={entry.number ? `Remove #${entry.number}` : "Remove"}
            onClick={() => void run()}
        >
            {busy ? <Spinner /> : <Trash2 />}
        </Button>
    );
}

export function RegressionSetCard() {
    const cases = useCases();
    const pages = cases.data?.pages ?? [];
    const items = pages.flatMap((page) => page.items);
    const total = pages[0]?.total ?? 0;

    if (!items.length) {
        return (
            <Card className="flex min-h-0 flex-col">
                <Head icon={<ListChecks />} title="Regression set" />
                {cases.isPending ? (
                    <p role="status" className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Spinner className="size-3" />
                        Loading the regression set…
                    </p>
                ) : cases.error ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <ErrorNote error={cases.error} />
                        <Button variant="outline" size="xs" disabled={cases.isFetching} onClick={() => void cases.refetch()}>
                            {cases.isFetching && <Spinner />}
                            Try again
                        </Button>
                    </div>
                ) : (
                    <p className="mt-1 text-xs text-muted-foreground">No cases yet. Add wrong or harmful replies from the review queue.</p>
                )}
            </Card>
        );
    }

    return (
        <Card className="flex min-h-0 flex-col">
            <Head icon={<ListChecks />} title="Regression set" right={<ExportButton />} />
            <p className="mt-1 text-xs text-muted-foreground">
                {total} {total === 1 ? "case" : "cases"} · the gate runs them next to the scan set
            </p>
            <div className="mt-2.5 overflow-hidden rounded-lg border">
                {items.map((entry) => (
                    <div key={entry.id} className="flex items-center gap-2.5 border-b px-3 py-[7px] text-sm last:border-b-0">
                        <span className="w-[46px] flex-none font-medium tabular-nums">{entry.number ? `#${entry.number}` : "–"}</span>
                        <div className="flex min-w-0 flex-col gap-px">
                            <span className="truncate">{title(entry)}</span>
                            <span className="truncate text-xs text-muted-foreground">{sub(entry)}</span>
                        </div>
                        <DeleteButton entry={entry} />
                    </div>
                ))}
            </div>
            {cases.hasNextPage && (
                <Button variant="ghost" size="xs" className="mt-2 self-start" disabled={cases.isFetchingNextPage} onClick={() => void cases.fetchNextPage()}>
                    {cases.isFetchingNextPage && <Spinner />}
                    Load more
                </Button>
            )}
        </Card>
    );
}
