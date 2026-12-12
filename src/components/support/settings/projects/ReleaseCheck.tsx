import { RefreshCw } from "lucide-react";
import { ago } from "@/lib/support/format";
import { cn } from "@/lib/utils";
import { SOURCE_LABELS } from "@/components/support/settings/projects/sources";
import type { ProjectView, ReleaseCheckRow } from "@/components/support/settings/projects/parts";

function clock(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

interface Row extends ReleaseCheckRow {
    key: string;
    name: string;
}

function rowsFor(project: ProjectView): Row[] {
    if (project.release_checks) {
        return project.release_checks.map((check, index) => ({ ...check, key: `${project.id}-${index}`, name: check.label ?? project.name }));
    }
    if (project.release_source === "none") return [];
    const failing = (project.release_check_failures ?? 0) >= 3;
    return [
        {
            key: project.id,
            name: project.name,
            source: project.release_source,
            latest: project.last_release ?? null,
            error: failing ? `Failed ${project.release_check_failures} times in a row` : null,
            state: failing ? "failed" : "ok",
            checked_at: null,
            watches: null,
        },
    ];
}

function latestText(row: Row): string {
    if (row.state === "failed") {
        const reason = row.error ?? "The check failed";
        return row.retry_at ? `${reason}. Retrying at ${clock(row.retry_at)}` : reason;
    }
    return row.latest || "Nothing seen yet";
}

function checkedText(row: Row): string {
    if (row.state === "failed") return row.checked_at ? `Failed ${clock(row.checked_at)}` : "Failed";
    if (row.checked_at) return ago(row.checked_at);
    return row.source === "self" ? "At startup" : "Not checked yet";
}

export function ReleaseCheck({ projects }: { projects: ProjectView[] }) {
    const rows = projects
        .filter((project) => !project.archived)
        .sort((a, b) => Number(a.release_source === "oneclient_bundles") - Number(b.release_source === "oneclient_bundles"))
        .flatMap(rowsFor);
    if (rows.length === 0) return null;

    return (
        <section className="flex flex-col gap-3" aria-labelledby="release-check-title">
            <div className="flex items-center gap-2">
                <RefreshCw className="size-4" aria-hidden />
                <h2 id="release-check-title" className="text-[15px] leading-[22px] font-semibold">
                    Release check
                </h2>
                <span className="ml-auto text-xs text-muted-foreground">Every 30 minutes</span>
            </div>
            <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full border-collapse text-[13px]">
                    <thead>
                        <tr className="border-b text-left text-xs whitespace-nowrap text-muted-foreground [&>th]:h-8 [&>th]:px-2 [&>th]:font-medium [&>th:first-child]:pl-3.5 [&>th:last-child]:pr-3.5">
                            <th>Project and source</th>
                            <th>Latest seen</th>
                            <th className="text-right">Watches</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr
                                key={row.key}
                                className="border-b whitespace-nowrap last:border-b-0 [&>td]:px-2 [&>td]:py-1.5 [&>td]:align-middle [&>td:first-child]:pl-3.5 [&>td:last-child]:pr-3.5"
                            >
                                <td>
                                    <div className="flex min-w-0 flex-col gap-px">
                                        <span className="truncate">{row.name}</span>
                                        <span className="truncate text-xs text-muted-foreground">{SOURCE_LABELS[row.source] ?? row.source}</span>
                                    </div>
                                </td>
                                <td>
                                    <div className="flex min-w-0 flex-col gap-px">
                                        <span
                                            className={cn(
                                                "truncate",
                                                row.state === "failed" && "text-destructive",
                                                row.state === "behind" && "text-amber-700 dark:text-amber-400",
                                            )}
                                        >
                                            {latestText(row)}
                                        </span>
                                        <span className="truncate text-xs text-muted-foreground">{checkedText(row)}</span>
                                    </div>
                                </td>
                                <td className="text-right tabular-nums">{row.watches ?? "–"}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="text-xs text-muted-foreground">
                A version counts as out for a ticket only once it reaches that player: their Minecraft version and loader, and their OneClient
                bundle if they use one. Tickets with no version info get the first matching release.
            </p>
        </section>
    );
}
