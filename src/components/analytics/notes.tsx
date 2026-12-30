import { useMemo, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { NotebookPen, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAdminMutation } from "@/lib/store-api";
import { analyticsGet, formatDateTime } from "@/lib/analytics";
import { NOTE_MARKERS, chartMarkers, type AnalyticsNote, type MarkersResponse, type NoteSpan, type NoteTag } from "@/lib/chart-markers";
import { useRequiredMe, useSession } from "@/lib/session";
import { adaptColor } from "@/lib/theme";
import { Perm, has } from "@/lib/permissions";
import { ChartMarkersProvider } from "@/components/viz";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/store/kit";
import { ErrorBanner, Field, IconAction, inputClass, toLocalInput } from "@/components/store/shared";
import { scheduledAt } from "@/components/events/EventDialog";
import { ConfirmDialog } from "@/components/confirm-dialog";

const MARKERS_KEY = ["analytics", "/markers"];
const notePath = (path: string) => `/v1/analytics${path}`;

/** Notes, events and tags overlapping `start`..`end`; skipped without View analytics. */
export function useMarkersQuery(start: string | null | undefined, end: string | null | undefined, enabled = true) {
    const { env } = useSession();
    const allowed = has(useRequiredMe().permissions, Perm.VIEW_ANALYTICS);
    return useQuery({
        queryKey: [...MARKERS_KEY, env, start, end],
        queryFn: () => analyticsGet<MarkersResponse>(env, "/markers", { start, end }),
        enabled: enabled && allowed,
        placeholderData: keepPreviousData,
    });
}

/** Marks notes and events on the charts below, for pages outside Analytics. */
export function ChartMarkersFor({ start, end, children }: { start?: string; end?: string; children: ReactNode }) {
    const markers = useMarkersQuery(start, end, !!start && !!end);
    return <ChartNotes data={markers.data}>{children}</ChartNotes>;
}

/** Marks `data` on the charts below and lets a right click on them add a note. */
export function ChartNotes({ data, children }: { data?: MarkersResponse; children: ReactNode }) {
    const list = useMemo(() => chartMarkers(data), [data]);
    const [adding, setAdding] = useState<NoteSpan | null>(null);
    return (
        <ChartMarkersProvider markers={list} onAddNote={data && setAdding}>
            {children}
            {adding && <NoteDialog span={adding} tags={data?.tags ?? []} onClose={() => setAdding(null)} />}
        </ChartMarkersProvider>
    );
}

/** The notes in the loaded range, with add, edit and delete. */
export function NotesSheet({ data, rangeText }: { data?: MarkersResponse; rangeText: string }) {
    const notes = data?.notes ?? [];
    const tags = data?.tags ?? [];
    const [editing, setEditing] = useState<AnalyticsNote | "new" | null>(null);
    const [editingTag, setEditingTag] = useState<NoteTag | "new" | null>(null);
    const [deletingTag, setDeletingTag] = useState<NoteTag | null>(null);
    const [deleting, setDeleting] = useState<AnalyticsNote | null>(null);
    const remove = useAdminMutation<number>((id) => ({ method: "DELETE", path: notePath(`/notes/${id}`) }), MARKERS_KEY);
    const removeTag = useAdminMutation<number>((id) => ({ method: "DELETE", path: notePath(`/note-tags/${id}`) }), MARKERS_KEY);
    const tagOf = (note: AnalyticsNote) => tags.find((tag) => tag.id === note.tag_id);

    return (
        <Sheet>
            <SheetTrigger asChild>
                <Button variant="outline">
                    <NotebookPen />
                    Notes
                    {notes.length > 0 && <span className="text-muted-foreground">{notes.length}</span>}
                </Button>
            </SheetTrigger>
            <SheetContent className="w-full gap-0 sm:max-w-lg">
                <SheetHeader className="border-b">
                    <SheetTitle>Chart notes</SheetTitle>
                    <SheetDescription>
                        Marked on every chart covering their time. Showing {rangeText}.
                    </SheetDescription>
                </SheetHeader>
                <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                    <Button className="w-fit" onClick={() => setEditing("new")}>
                        <Plus />
                        Add note
                    </Button>
                    <ErrorBanner error={remove.error ?? removeTag.error} />
                    {notes.length === 0 && (
                        <p className="text-sm text-muted-foreground">No notes in this range.</p>
                    )}
                    {notes.map((note) => (
                        <div key={note.id} className="flex items-start gap-2 rounded-lg border p-3 text-sm">
                            <span
                                className="mt-1.5 size-2.5 shrink-0 rounded-full"
                                style={{ background: adaptColor(note.color ?? tagOf(note)?.color ?? NOTE_MARKERS.color) }}
                            />
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                                <span className="font-medium">
                                    {note.title}
                                    {tagOf(note) && <span className="ml-2 text-xs font-normal text-muted-foreground">{tagOf(note)!.name}</span>}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                    {formatDateTime(note.starts_at)}
                                    {note.ends_at && ` – ${formatDateTime(note.ends_at)}`} UTC
                                    {note.author && ` · ${note.author}`}
                                </span>
                                {note.body && <p className="whitespace-pre-wrap">{note.body}</p>}
                            </div>
                            <IconAction label="Edit note" onClick={() => setEditing(note)}>
                                <Pencil />
                            </IconAction>
                            <IconAction label="Delete note" danger onClick={() => setDeleting(note)}>
                                <Trash2 />
                            </IconAction>
                        </div>
                    ))}

                    <div className="mt-2 flex items-center justify-between border-t pt-3">
                        <h3 className="text-sm font-medium">Tags</h3>
                        <Button variant="outline" size="sm" onClick={() => setEditingTag("new")}>
                            <Plus />
                            Add tag
                        </Button>
                    </div>
                    {tags.length === 0 && <p className="text-sm text-muted-foreground">No tags yet. A tag groups notes under one colour and one switch in each chart's marker filter.</p>}
                    {tags.map((tag) => (
                        <div key={tag.id} className="flex items-center gap-2 text-sm">
                            <span className="size-2.5 shrink-0 rounded-full" style={{ background: adaptColor(tag.color) }} />
                            <span className="flex-1 truncate">{tag.name}</span>
                            <IconAction label="Edit tag" onClick={() => setEditingTag(tag)}>
                                <Pencil />
                            </IconAction>
                            <IconAction label="Delete tag" danger onClick={() => setDeletingTag(tag)}>
                                <Trash2 />
                            </IconAction>
                        </div>
                    ))}
                </div>
            </SheetContent>
            {editing && (
                <NoteDialog initial={editing === "new" ? undefined : editing} tags={tags} onClose={() => setEditing(null)} />
            )}
            {editingTag && (
                <TagDialog initial={editingTag === "new" ? undefined : editingTag} onClose={() => setEditingTag(null)} />
            )}
            {deletingTag && (
                <ConfirmDialog
                    open
                    onCancel={() => setDeletingTag(null)}
                    title={`Delete the ${deletingTag.name} tag?`}
                    description="Its notes are kept, untagged."
                    action="Delete"
                    onConfirm={() => removeTag.mutate(deletingTag.id, { onSuccess: () => setDeletingTag(null) })}
                />
            )}
            {deleting && (
                <ConfirmDialog
                    open
                    onCancel={() => setDeleting(null)}
                    title={`Delete ${deleting.title}?`}
                    description="It disappears from every chart."
                    action="Delete"
                    onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
                />
            )}
        </Sheet>
    );
}

function NoteDialog({
    initial,
    span = initial,
    tags,
    onClose,
}: {
    initial?: AnalyticsNote;
    /** Prefills the dates of a new note. */
    span?: NoteSpan;
    tags: NoteTag[];
    onClose: () => void;
}) {
    const [tagId, setTagId] = useState(initial?.tag_id != null ? String(initial.tag_id) : "");
    const [color, setColor] = useState(initial?.color ?? "");
    const tagColor = tags.find((tag) => String(tag.id) === tagId)?.color ?? NOTE_MARKERS.color;
    const [title, setTitle] = useState(initial?.title ?? "");
    const [body, setBody] = useState(initial?.body ?? "");
    const [startsAt, setStartsAt] = useState(() => toLocalInput(span?.starts_at ?? new Date().toISOString()));
    const [endsAt, setEndsAt] = useState(toLocalInput(span?.ends_at));
    const save = useAdminMutation<void>(
        () => ({
            method: "POST",
            path: notePath(initial ? `/notes/${initial.id}` : "/notes"),
            body: {
                title: title.trim(),
                body: body.trim() || null,
                starts_at: scheduledAt(startsAt, initial?.starts_at),
                ends_at: scheduledAt(endsAt, initial?.ends_at),
                tag_id: tagId ? Number(tagId) : null,
                color: color || null,
            },
        }),
        MARKERS_KEY,
    );

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={initial ? "Edit note" : "New note"}
            description="Leave the end blank to mark a single moment."
            onSubmit={() =>
                save.mutate(undefined, {
                    onSuccess: () => {
                        toast.success(initial ? "Note saved" : "Note added");
                        onClose();
                    },
                })
            }
            submitLabel={initial ? "Save" : "Add"}
            pending={save.isPending}
            disabled={!title.trim() || !startsAt}
            error={save.error}
        >
            <div className="flex flex-col gap-3 pt-4">
                <Field label="Title">
                    <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        required
                        maxLength={100}
                        placeholder="Posted on TikTok"
                        className={inputClass}
                    />
                </Field>
                <div className="flex flex-wrap gap-3">
                    <Field label="Starts (your local time)">
                        <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required className={inputClass} />
                    </Field>
                    <Field label="Ends" help="Optional.">
                        <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inputClass} />
                    </Field>
                </div>
                <div className="flex flex-wrap gap-3">
                    <Field label="Tag">
                        <select value={tagId} onChange={(e) => setTagId(e.target.value)} className={inputClass}>
                            <option value="">No tag</option>
                            {tags.map((tag) => (
                                <option key={tag.id} value={tag.id}>
                                    {tag.name}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <Field label="Colour" help={color ? undefined : "The tag's, unless you pick one."}>
                        <div className="flex items-center gap-2">
                            <input
                                type="color"
                                value={color || tagColor}
                                onChange={(e) => setColor(e.target.value)}
                                className="h-9 w-12 cursor-pointer rounded-md border bg-transparent"
                            />
                            {color && (
                                <Button type="button" variant="ghost" size="sm" onClick={() => setColor("")}>
                                    Use the tag's
                                </Button>
                            )}
                        </div>
                    </Field>
                </div>
                <Field label="Details" help="Shown when hovering the marker.">
                    <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={4} />
                </Field>
            </div>
        </FormDialog>
    );
}

function TagDialog({ initial, onClose }: { initial?: NoteTag; onClose: () => void }) {
    const [name, setName] = useState(initial?.name ?? "");
    const [color, setColor] = useState(initial?.color ?? NOTE_MARKERS.color);
    const save = useAdminMutation<void>(
        () => ({
            method: "POST",
            path: notePath(initial ? `/note-tags/${initial.id}` : "/note-tags"),
            body: { name: name.trim(), color },
        }),
        MARKERS_KEY,
    );

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={initial ? `Edit ${initial.name}` : "New tag"}
            onSubmit={() => save.mutate(undefined, { onSuccess: onClose })}
            submitLabel={initial ? "Save" : "Add"}
            pending={save.isPending}
            disabled={!name.trim()}
            error={save.error}
        >
            <div className="flex flex-wrap gap-3 pt-4">
                <Field label="Name">
                    <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} placeholder="Marketing" className={inputClass} />
                </Field>
                <Field label="Colour">
                    <input
                        type="color"
                        value={color}
                        onChange={(e) => setColor(e.target.value)}
                        className="h-9 w-12 cursor-pointer rounded-md border bg-transparent"
                    />
                </Field>
            </div>
        </FormDialog>
    );
}
