import { useState } from "react";
import { NotebookPen, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAdminMutation } from "@/lib/store-api";
import { formatDateTime } from "@/lib/analytics";
import type { AnalyticsNote } from "@/lib/chart-markers";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/store/kit";
import { ErrorBanner, Field, IconAction, inputClass, toLocalInput } from "@/components/store/shared";
import { scheduledAt } from "@/components/events/EventDialog";
import { ConfirmDialog } from "@/components/confirm-dialog";

const MARKERS_KEY = ["analytics", "/markers"];
const notePath = (path: string) => `/v1/analytics${path}`;

/** The notes in the loaded range, with add, edit and delete. */
export function NotesSheet({ notes, rangeText }: { notes: AnalyticsNote[]; rangeText: string }) {
    const [editing, setEditing] = useState<AnalyticsNote | "new" | null>(null);
    const [deleting, setDeleting] = useState<AnalyticsNote | null>(null);
    const remove = useAdminMutation<number>((id) => ({ method: "DELETE", path: notePath(`/notes/${id}`) }), MARKERS_KEY);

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
                    <ErrorBanner error={remove.error} />
                    {notes.length === 0 && (
                        <p className="text-sm text-muted-foreground">No notes in this range.</p>
                    )}
                    {notes.map((note) => (
                        <div key={note.id} className="flex items-start gap-2 rounded-lg border p-3 text-sm">
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                                <span className="font-medium">{note.title}</span>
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
                </div>
            </SheetContent>
            {editing && (
                <NoteDialog initial={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />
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

function NoteDialog({ initial, onClose }: { initial?: AnalyticsNote; onClose: () => void }) {
    const [title, setTitle] = useState(initial?.title ?? "");
    const [body, setBody] = useState(initial?.body ?? "");
    const [startsAt, setStartsAt] = useState(() => toLocalInput(initial?.starts_at ?? new Date().toISOString()));
    const [endsAt, setEndsAt] = useState(toLocalInput(initial?.ends_at));
    const save = useAdminMutation<void>(
        () => ({
            method: "POST",
            path: notePath(initial ? `/notes/${initial.id}` : "/notes"),
            body: {
                title: title.trim(),
                body: body.trim() || null,
                starts_at: scheduledAt(startsAt, initial?.starts_at),
                ends_at: scheduledAt(endsAt, initial?.ends_at),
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
                <Field label="Details" help="Shown when hovering the marker.">
                    <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={4} />
                </Field>
            </div>
        </FormDialog>
    );
}
