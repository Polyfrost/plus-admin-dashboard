import { useState } from "react";
import { CircleAlert, CircleCheck, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";
import { categoryLabel } from "@/lib/support/copy";
import { QueryState } from "@/components/support/shared";
import { useCoverage } from "@/components/support/settings/agent/data";
import { SectionCard, SectionHead } from "@/components/support/settings/knowledge/SectionCard";

const MISSING_CHARS = 45;

function missingText(names: string[]): string {
    const shown: string[] = [];
    for (const name of names) {
        const next = [...shown, name].join(", ");
        if (shown.length && next.length > MISSING_CHARS) break;
        shown.push(name);
    }
    const rest = names.length - shown.length;
    return `Missing: ${shown.join(", ")}${rest > 0 ? `, +${rest}` : ""}`;
}

export function Coverage() {
    const coverage = useCoverage();
    const [open, setOpen] = useState<string | null>(null);
    const categories = coverage.data?.categories ?? [];

    return (
        <SectionCard>
            <SectionHead icon={<ListChecks />} title="Coverage" right={<span className="text-xs text-muted-foreground">Fresh articles per topic</span>} />
            <div className="mt-2">
                <QueryState query={coverage} what="Coverage" isEmpty={categories.length === 0} empty="No categories yet.">
                    <ul className="flex flex-col">
                        {categories.map((entry) => {
                            const full = entry.total > 0 && entry.covered === entry.total;
                            const missing = entry.topics.filter((topic) => !topic.fresh);
                            const expanded = open === entry.category;
                            return (
                                <li key={entry.category} className="flex flex-col gap-1 border-t py-[9px]">
                                    <button
                                        type="button"
                                        className="flex items-center gap-2 text-left text-[13px] leading-[18px] disabled:cursor-default"
                                        onClick={() => setOpen(expanded ? null : entry.category)}
                                        aria-expanded={expanded}
                                        disabled={entry.topics.length === 0}
                                    >
                                        {full ? (
                                            <CircleCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                        ) : (
                                            <CircleAlert className={cn("size-3.5 shrink-0", entry.total === 0 ? "text-muted-foreground" : "text-amber-600 dark:text-amber-400")} />
                                        )}
                                        <span className="font-medium">{categoryLabel(entry.category)}</span>
                                        <span className="ml-auto tabular-nums">{entry.total === 0 ? "No macros yet" : `${entry.covered} of ${entry.total}`}</span>
                                    </button>
                                    {missing.length > 0 && !expanded && <p className="pl-[22px] text-xs text-muted-foreground">{missingText(missing.map((topic) => topic.name))}</p>}
                                    {expanded && (
                                        <ul className="flex flex-col gap-1 pl-[22px]">
                                            {entry.topics.map((topic) => (
                                                <li key={topic.macro_id} className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
                                                    <span className={cn(topic.fresh ? "text-foreground" : "text-amber-700 dark:text-amber-300")}>{topic.name}</span>
                                                    <span className="text-muted-foreground">
                                                        {topic.fresh ? (
                                                            topic.article_title
                                                        ) : topic.article_id ? (
                                                            `Stale: ${topic.article_title ?? "article"}`
                                                        ) : topic.kb_url ? (
                                                            <a href={topic.kb_url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                                                                Link doesn't match a synced article
                                                            </a>
                                                        ) : (
                                                            "No article linked"
                                                        )}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </QueryState>
            </div>
        </SectionCard>
    );
}
