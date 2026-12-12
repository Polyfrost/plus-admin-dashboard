import { useState } from "react";
import { Bot, ExternalLink, FileText, FileX, Github } from "lucide-react";
import { cn } from "@/lib/utils";
import { query, useSupportQueries } from "@/lib/support/api";
import type { Project, ReleaseNote } from "@/lib/support/types";
import { QueryState, Tag } from "@/components/support/shared";
import { useProjectList } from "@/components/support/settings/agent/data";
import { NoteBody } from "@/components/support/settings/release-notes/NoteBody";
import { SectionCard, SectionHead, hm, shortDay } from "@/components/support/settings/knowledge/SectionCard";

type NotesResponse = ReleaseNote[] | { items?: ReleaseNote[]; notes?: ReleaseNote[] };

function notesOf(data: NotesResponse | undefined): ReleaseNote[] {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return data.items ?? data.notes ?? [];
}

type SourceKind = "changelog" | "github" | "modrinth" | "body" | "missing";

function sourceKind(note: ReleaseNote): SourceKind {
    if (!note.body) return "missing";
    const url = note.source_url ?? "";
    if (/changelog/i.test(url)) return "changelog";
    if (/github\.com\/.+\/releases/i.test(url)) return "github";
    if (/modrinth\.com/i.test(url)) return "modrinth";
    return "body";
}

const SOURCE_LABELS: Record<SourceKind, string> = {
    changelog: "CHANGELOG.md",
    github: "GitHub release body",
    modrinth: "Modrinth release body",
    body: "Release body",
    missing: "No changelog",
};

function tagOf(url: string | null): string | null {
    if (!url) return null;
    const blob = /\/blob\/([^/]+)\//.exec(url);
    if (blob) return decodeURIComponent(blob[1]);
    const release = /\/releases\/tag\/([^/?#]+)/.exec(url);
    if (release) return decodeURIComponent(release[1]);
    return null;
}

function linkLabel(note: ReleaseNote): string {
    const url = note.source_url ?? "";
    const tag = tagOf(url);
    if (/changelog/i.test(url)) return tag ? `CHANGELOG.md @ ${tag}` : "CHANGELOG.md";
    if (/github\.com/i.test(url)) return tag ? `Release @ ${tag}` : "GitHub release";
    if (/modrinth\.com/i.test(url)) return "Modrinth release";
    return "Source";
}

const newest = (a: ReleaseNote, b: ReleaseNote) => new Date(b.released_at).getTime() - new Date(a.released_at).getTime();

interface Group {
    id: string;
    name: string;
    notes: ReleaseNote[];
}

function groupNotes(projects: Project[], responses: (NotesResponse | undefined)[]): Group[] {
    return projects
        .map((project, index) => ({ id: project.id, name: project.name, notes: [...notesOf(responses[index])].sort(newest) }))
        .filter((group) => group.notes.length > 0);
}

export function ReleaseNotesTab() {
    const projects = useProjectList();
    const list = projects.data ?? [];
    const results = useSupportQueries<NotesResponse>(
        list.map((project) => ({ parts: ["release-notes", project.id], path: `/admin/support/release-notes${query({ project_id: project.id })}` })),
        5 * 60_000,
    );
    const response = {
        isPending: projects.isPending || results.some((result) => result.isPending),
        error: projects.error ?? results.find((result) => result.error)?.error ?? null,
    };
    const [picked, setPicked] = useState<string | null>(null);
    const groups = groupNotes(list, results.map((result) => result.data));
    const selected = groups.find((group) => group.id === picked) ?? groups[0];
    const others = groups.filter((group) => group.id !== selected?.id && sourceKind(group.notes[0]) !== "changelog");

    return (
        <QueryState query={response} what="Release notes" isEmpty={groups.length === 0} empty="No release notes yet. They show up once a release check sees a new version." rows={4}>
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_340px]">
                <nav aria-label="Projects" className="flex min-w-0 flex-col divide-y overflow-hidden rounded-xl border bg-card">
                    {groups.map((group) => {
                        const latest = group.notes[0];
                        const kind = sourceKind(latest);
                        const on = selected?.id === group.id;
                        return (
                            <button
                                key={group.id}
                                type="button"
                                onClick={() => setPicked(group.id)}
                                aria-current={on ? "true" : undefined}
                                className={cn(
                                    "flex items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                                    on && "bg-primary/9 hover:bg-primary/9",
                                )}
                            >
                                <span className="flex min-w-0 flex-1 flex-col gap-px">
                                    <span className="truncate text-[13px] leading-[18px] font-medium">{group.name}</span>
                                    <span className="truncate text-xs text-muted-foreground">
                                        Latest {latest.version} · {SOURCE_LABELS[kind]}
                                    </span>
                                </span>
                                {kind === "missing" && (
                                    <Tag tone="amber" square>
                                        Missing
                                    </Tag>
                                )}
                            </button>
                        );
                    })}
                </nav>
                {selected && (
                    <div className="flex min-w-0 flex-col gap-3">
                        {selected.notes.map((note) => (
                            <NoteCard key={note.id} name={selected.name} note={note} />
                        ))}
                    </div>
                )}
                {selected && (
                    <div className="flex min-w-0 flex-col gap-3 lg:col-span-2 xl:col-span-1">
                        <SectionCard>
                            <SectionHead icon={<Bot />} title="What Frost reads" right={<span className="text-xs text-muted-foreground">Last 3 for {selected.name}</span>} />
                            <ul className="mt-2.5 flex flex-col gap-2">
                                {selected.notes.slice(0, 3).map((note) => {
                                    const kind = sourceKind(note);
                                    return (
                                        <li key={note.id} className="flex items-center gap-2 text-[13px] leading-[18px]">
                                            <FileText className="size-3.5 shrink-0" />
                                            <span>{note.version}</span>
                                            <span className={cn("text-xs", kind === "missing" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>{SOURCE_LABELS[kind]}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                            <p className="mt-2 text-xs text-muted-foreground">Staff see the same notes in the ticket sidebar.</p>
                        </SectionCard>
                        {others.map((group) => {
                            const latest = group.notes[0];
                            const missing = sourceKind(latest) === "missing";
                            return (
                                <SectionCard key={group.id}>
                                    <SectionHead
                                        title={`${group.name} ${latest.version}`}
                                        right={
                                            <Tag tone={missing ? "amber" : "gray"} square>
                                                {missing ? "Missing" : SOURCE_LABELS[sourceKind(latest)]}
                                            </Tag>
                                        }
                                    />
                                    <p className="mt-1.5 text-xs text-muted-foreground">
                                        {missing
                                            ? "No changelog for this version. Frost says it doesn't know what changed and doesn't guess."
                                            : "This repo has no CHANGELOG.md yet, so the note comes from the release body until it does."}
                                    </p>
                                </SectionCard>
                            );
                        })}
                    </div>
                )}
            </div>
        </QueryState>
    );
}

function NoteCard({ name, note }: { name: string; note: ReleaseNote }) {
    const tag = tagOf(note.source_url);
    return (
        <SectionCard>
            <div className="flex items-center gap-2">
                <span className="shrink-0 text-sm font-semibold">
                    {name} {note.version}
                </span>
                <span className="text-xs text-muted-foreground">Released {shortDay(note.released_at)}</span>
                {note.source_url && (
                    <a
                        href={note.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-auto flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                    >
                        <Github className="size-3 shrink-0" />
                        <span className="truncate font-mono text-primary underline-offset-3 hover:underline">{linkLabel(note)}</span>
                        <ExternalLink className="size-3 shrink-0" />
                    </a>
                )}
            </div>
            {note.body ? (
                <>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                        Fetched {shortDay(note.fetched_at)}, {hm(note.fetched_at)}, when the release check saw the version
                    </p>
                    <NoteBody body={note.body} />
                </>
            ) : (
                <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-[13px] leading-[18px]">
                    <FileX className="size-3.5 shrink-0" />
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="font-medium">No changelog for this version</span>
                        <span className="text-xs text-muted-foreground">
                            {tag && /changelog/i.test(note.source_url ?? "")
                                ? `CHANGELOG.md at ${tag} has no ${note.version} section. Frost won't guess what changed.`
                                : `There's no changelog section for ${note.version}. Frost won't guess what changed.`}
                        </span>
                    </div>
                </div>
            )}
        </SectionCard>
    );
}
