import { Users } from "lucide-react";
import { SupportError } from "@/lib/support/api";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorNote } from "@/components/support/shared";
import { useProjectList } from "@/components/support/settings/agent/data";
import { Card, Head, SuffixInput } from "@/components/support/settings/agent/ui";
import { REACH_LABELS, type ReachMode, type ScoringDraft } from "@/components/issues/scoring/draft";

const MODES: ReachMode[] = ["oneclient_active", "polyplus_active", "manual"];

export function ReachCard({ draft, saved, canEdit }: { draft: ScoringDraft; saved: string[]; canEdit: boolean }) {
    const projects = useProjectList();
    const hidden = projects.error instanceof SupportError && projects.error.status === 403;
    const rows = (projects.data ?? [])
        .filter((project) => !project.archived && (project.mod_ids.length === 0 || saved.includes(project.slug)))
        .map((project) => ({ slug: project.slug, name: project.name }));
    for (const slug of saved) if (!rows.some((row) => row.slug === slug)) rows.push({ slug, name: slug });
    return (
        <Card>
            <Head icon={<Users />} title="Reach by project" />
            <p className="mt-1 text-[13px] text-muted-foreground">
                Projects with mods count their own players. These ones need a source for the player count. Without one, reach scores 0.
            </p>
            <div className="mt-3 flex flex-col">
                {projects.isPending && <Skeleton className="h-16 w-full" />}
                {projects.error && !hidden ? <ErrorNote error={projects.error} /> : null}
                {hidden && (
                    <p className="py-2 text-[13px] text-muted-foreground">
                        You can't see the support project list, so only projects that already have a source show here.
                    </p>
                )}
                {!projects.isPending && !projects.error && rows.length === 0 && (
                    <p className="py-2 text-sm text-muted-foreground">Every project counts its own players.</p>
                )}
                {rows.map((row) => {
                    const value = draft.reach(row.slug);
                    const error = draft.reachError(row.slug);
                    return (
                        <div
                            key={row.slug}
                            data-reach={row.slug}
                            className="grid grid-cols-1 items-center gap-x-3 gap-y-1.5 border-b py-2.5 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_200px_140px]"
                        >
                            <div className="flex min-w-0 flex-col">
                                <span className="truncate text-sm font-medium">{row.name}</span>
                                <span className="truncate font-mono text-xs text-muted-foreground">{row.slug}</span>
                            </div>
                            <Select
                                value={value.mode}
                                disabled={!canEdit}
                                onValueChange={(mode) =>
                                    draft.setReach(row.slug, { mode: mode as ReachMode, text: mode === "manual" ? (value.text || "0") : "" })
                                }
                            >
                                <SelectTrigger size="sm" className="h-7 w-full" aria-label={`Player count source for ${row.name}`}>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {MODES.map((mode) => (
                                        <SelectItem key={mode} value={mode}>
                                            {REACH_LABELS[mode]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {value.mode === "manual" ? (
                                <SuffixInput
                                    id={`reach-${row.slug}`}
                                    value={value.text}
                                    onChange={(text) => draft.setReach(row.slug, { mode: "manual", text })}
                                    suffix="players"
                                    disabled={!canEdit}
                                    invalid={error !== null}
                                />
                            ) : (
                                <span className="hidden sm:block" />
                            )}
                            {error && <p className="text-xs text-destructive sm:col-span-3">{error}</p>}
                        </div>
                    );
                })}
            </div>
        </Card>
    );
}
