import { useState } from "react";
import { toast } from "sonner";
import { useAdminMutation } from "@/lib/store-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { ErrorBanner, Field, PayloadPreview, fromLocalInput, inputClass, toLocalInput } from "@/components/store/shared";
import { EVENT_KINDS } from "./kinds";
import { kindFields, type EventView } from "./types";

/** Inputs drop seconds, so an untouched one resends the stored time exactly. */
export function scheduledAt(value: string, stored: string | null | undefined): string | null {
    return stored && value === toLocalInput(stored) ? stored : fromLocalInput(value);
}

/** Create (no `initial`) or edit an event. Mount it only while open. */
export function EventDialog({ initial, onClose }: { initial?: EventView; onClose: () => void }) {
    const [kind, setKind] = useState(initial?.kind ?? Object.keys(EVENT_KINDS)[0]);
    const [config, setConfig] = useState<unknown>(() => (initial ? kindFields(initial) : EVENT_KINDS[kind].defaults()));
    const [name, setName] = useState(initial?.name ?? "");
    const [slug, setSlug] = useState(initial?.slug ?? "");
    const [startsAt, setStartsAt] = useState(toLocalInput(initial?.schedule?.starts_at));
    const [endsAt, setEndsAt] = useState(toLocalInput(initial?.schedule?.ends_at));
    const def = EVENT_KINDS[kind];

    const body = {
        name,
        slug: slug.trim() || null,
        schedule: {
            starts_at: scheduledAt(startsAt, initial?.schedule?.starts_at),
            ends_at: scheduledAt(endsAt, initial?.schedule?.ends_at),
        },
        kind,
        ...(config as object),
    };
    const save = useAdminMutation<void>(() => ({
        method: "POST",
        path: initial ? `/v1/admin/events/${initial.id}` : "/v1/admin/events",
        body,
    }));
    const problem = !name.trim() ? "Give it a name." : def ? def.problem(config) : `Unknown kind "${kind}".`;

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-4xl">
                <form
                    className="flex min-h-0 flex-1 flex-col"
                    onSubmit={(event) => {
                        event.preventDefault();
                        save.mutate(undefined, {
                            onSuccess: () => {
                                toast.success(initial ? `Saved ${name}` : `Created ${name}`);
                                onClose();
                            },
                        });
                    }}
                >
                    <DialogHeader className="border-b p-4">
                        <DialogTitle>{initial ? `Edit ${initial.name}` : "New event"}</DialogTitle>
                        <DialogDescription>
                            {initial ? "Editing keeps claims against their slot." : "Pick what kind of event it is, then fill it in."}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
                        <fieldset className="flex flex-col gap-2">
                            <legend className="mb-2 text-sm font-medium">Kind</legend>
                            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
                                {Object.entries(EVENT_KINDS).map(([id, option]) => (
                                    <label
                                        key={id}
                                        className={cn(
                                            "flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                                            initial && id !== kind && "cursor-not-allowed opacity-50",
                                        )}
                                    >
                                        <input
                                            type="radio"
                                            name="kind"
                                            value={id}
                                            checked={kind === id}
                                            // A saved event's claims are keyed by its kind's slots.
                                            disabled={!!initial}
                                            onChange={() => {
                                                setKind(id);
                                                setConfig(option.defaults());
                                            }}
                                            className="sr-only"
                                        />
                                        <span className="font-medium">{option.label}</span>
                                        <span className="text-xs text-muted-foreground">{option.description}</span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        <div className="flex flex-wrap gap-3">
                            <Field label="Name">
                                <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Advent calendar" className={inputClass} />
                            </Field>
                            <Field label="Slug" help="Optional unique handle: lowercase letters, digits, hyphens.">
                                <input
                                    value={slug}
                                    maxLength={48}
                                    pattern="[a-z0-9][a-z0-9\-]*"
                                    onChange={(e) => setSlug(e.target.value.toLowerCase())}
                                    placeholder="advent-2026"
                                    className={`${inputClass} font-mono`}
                                />
                            </Field>
                        </div>

                        <fieldset className="flex flex-col gap-2">
                            <legend className="mb-2 text-sm font-medium">Schedule</legend>
                            <div className="flex flex-wrap gap-3">
                                <Field label="Starts (your local time)" help="Empty starts when the first reward opens.">
                                    <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={inputClass} />
                                </Field>
                                <Field label="Ends (your local time)" help="Empty ends when the last reward closes.">
                                    <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inputClass} />
                                </Field>
                            </div>
                        </fieldset>

                        {def && <def.Editor config={config} onChange={setConfig} />}

                        <PayloadPreview body={body} />
                    </div>

                    <DialogFooter className="items-center border-t p-4 sm:justify-between">
                        <div className="min-w-0 flex-1">
                            {save.error ? (
                                <ErrorBanner error={save.error} />
                            ) : (
                                problem && <p className="text-sm text-muted-foreground">{problem}</p>
                            )}
                        </div>
                        <div className="flex gap-2">
                            <Button type="button" variant="outline" onClick={onClose}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={!!problem || save.isPending}>
                                {save.isPending ? "Saving…" : initial ? "Save changes" : "Create event"}
                            </Button>
                        </div>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
