import { useState, type ReactNode } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SaveDialog } from "@/components/support/settings/agent/common";
import { patchFor, useSaveAgent, useSaveServerSettings } from "@/components/support/settings/agent/data";
import { listLanguage } from "@/components/support/settings/history/labels";

const PREVIEW = 12;

export function phraseError(entry: string): string | null {
    if (!entry.trim()) return "Can't be empty.";
    if ([...entry].length > 200) return "Keep it under 200 characters.";
    return null;
}

export function linkError(entry: string, hostOnly: boolean): string | null {
    if (entry.includes("://")) return "Leave out https://.";
    if (/\s/.test(entry)) return "No spaces.";
    const host = entry.split("/")[0];
    if (hostOnly && entry.includes("/")) return "Just the host, no path.";
    if (!host.includes(".") || host.startsWith(".") || host.endsWith(".")) return "That doesn't look like a host.";
    if (!/^[a-z0-9.-]+$/.test(host)) return "Hosts use lowercase letters, digits, dots and dashes. Write an IDN in its xn-- form.";
    if (entry.length > 200) return "Keep it under 200 characters.";
    return null;
}

export function ListEditor({
    title,
    path,
    server = false,
    values,
    canEdit,
    description,
    validate,
    normalize = (entry) => entry.trim(),
    highlight,
    mono,
    preview = PREVIEW,
    unit,
}: {
    title: string;
    path: string;
    /** Saves to the server settings, with `path` from their root. Otherwise to the agent settings. */
    server?: boolean;
    values: string[];
    canEdit: boolean;
    description?: ReactNode;
    validate: (entry: string, others: string[]) => string | null;
    normalize?: (entry: string) => string;
    highlight?: boolean;
    mono?: boolean;
    preview?: number;
    unit?: string;
}) {
    const [editing, setEditing] = useState(false);
    const [lines, setLines] = useState(false);
    const [draft, setDraft] = useState<string[]>(values);
    const [text, setText] = useState("");
    const [entry, setEntry] = useState("");
    const [entryError, setEntryError] = useState<string | null>(null);
    const [expanded, setExpanded] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const saveAgent = useSaveAgent();
    const saveServer = useSaveServerSettings();
    const save = server ? saveServer : saveAgent;
    const setting = server ? path : `support_agent.${path}`;

    const next = lines
        ? text
              .split("\n")
              .map(normalize)
              .filter((line) => line.length > 0)
        : draft;
    const unique = [...new Set(next)];
    const problems = unique.map((item) => ({ item, error: validate(item, unique.filter((other) => other !== item)) })).filter((row) => row.error);
    const added = unique.filter((item) => !values.includes(item));
    const removed = values.filter((item) => !unique.includes(item));
    const dirty = added.length > 0 || removed.length > 0 || unique.join("\n") !== values.join("\n");

    const begin = () => {
        setDraft(values);
        setText(values.join("\n"));
        setEditing(true);
        setLines(false);
    };

    const add = () => {
        const value = normalize(entry);
        if (!value) return;
        const error = validate(value, draft);
        if (error) {
            setEntryError(error);
            return;
        }
        if (!draft.includes(value)) setDraft([...draft, value]);
        setEntry("");
        setEntryError(null);
    };

    const confirm = (reason: string) => {
        save.mutate(
            { patch: patchFor(path, unique), reason },
            {
                onSuccess: () => {
                    setConfirming(false);
                    setEditing(false);
                    toast.success(`${title} saved.`);
                },
            },
        );
    };

    const shown = expanded ? values : values.slice(0, preview);
    const cut = values.length > preview;
    const language = listLanguage(setting);
    const suffix = language ? `, ${language}` : "";

    return (
        <div data-setting={setting} className={cn("flex min-w-0 flex-col gap-2 rounded-md", highlight && "ring-2 ring-primary ring-offset-4 ring-offset-card")}>
            <div className="flex items-center gap-2">
                <span className="text-[13px] font-medium">{title}</span>
                {cut ? (
                    <button
                        type="button"
                        className="text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => setExpanded(!expanded)}
                        aria-label={expanded ? "Show fewer" : `Show all ${values.length}`}
                    >
                        {expanded ? `${values.length} of ${values.length}${suffix}` : `${preview} of ${values.length}${suffix}`}
                    </button>
                ) : (
                    <span className="text-xs text-muted-foreground">{unit ? `${values.length} ${unit}` : `${values.length}${suffix}`}</span>
                )}
                {!editing && (
                    <Button variant="ghost" size="xs" className="ml-auto" onClick={begin} disabled={!canEdit}>
                        <Pencil />
                        Edit
                    </Button>
                )}
            </div>
            {!editing ? (
                <div className="flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-input px-2 py-1.5">
                    {values.length === 0 ? (
                        <span className="px-1 text-xs text-muted-foreground">Empty</span>
                    ) : (
                        shown.map((item) => (
                            <span
                                key={item}
                                className={cn("inline-flex h-[22px] max-w-full items-center truncate rounded-md bg-muted px-2 text-xs", mono && "font-mono")}
                                title={item}
                            >
                                {item}
                            </span>
                        ))
                    )}
                </div>
            ) : (
                <div className="flex flex-col gap-2 rounded-lg border p-2">
                    <div className="flex justify-end">
                        <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => {
                                if (lines) setDraft(unique);
                                else setText(draft.join("\n"));
                                setLines(!lines);
                            }}
                        >
                            {lines ? "Edit as chips" : "Edit as lines"}
                        </Button>
                    </div>
                    {lines ? (
                        <Textarea
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                            rows={Math.min(14, Math.max(4, text.split("\n").length + 1))}
                            className={cn("text-sm", mono && "font-mono")}
                            aria-label={`${title}, one per line`}
                        />
                    ) : (
                        <>
                            <div className="flex flex-wrap gap-1.5">
                                {draft.map((item) => (
                                    <span
                                        key={item}
                                        className={cn(
                                            "inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-0.5 text-xs",
                                            !values.includes(item) && "border-emerald-500/40 bg-emerald-500/10",
                                            mono && "font-mono",
                                        )}
                                    >
                                        <span className="truncate">{item}</span>
                                        <button
                                            type="button"
                                            aria-label={`Remove ${item}`}
                                            className="text-muted-foreground hover:text-foreground"
                                            onClick={() => setDraft(draft.filter((value) => value !== item))}
                                        >
                                            <X className="size-3" />
                                        </button>
                                    </span>
                                ))}
                            </div>
                            <form
                                className="flex gap-2"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    add();
                                }}
                            >
                                <Input
                                    value={entry}
                                    onChange={(event) => {
                                        setEntry(event.target.value);
                                        setEntryError(null);
                                    }}
                                    placeholder="Add one"
                                    aria-label={`Add to ${title}`}
                                    aria-invalid={!!entryError}
                                    className={cn(mono && "font-mono")}
                                />
                                <Button type="submit" variant="outline" disabled={!entry.trim()}>
                                    <Plus />
                                    Add
                                </Button>
                            </form>
                            {entryError && <p className="text-xs text-destructive">{entryError}</p>}
                        </>
                    )}
                    {removed.length > 0 && (
                        <p className="text-xs text-red-700 dark:text-red-300">Removing: {removed.join(", ")}</p>
                    )}
                    {problems.length > 0 && (
                        <ul className="text-xs text-destructive">
                            {problems.slice(0, 5).map((row) => (
                                <li key={row.item}>
                                    {row.item}: {row.error}
                                </li>
                            ))}
                        </ul>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="ghost" onClick={() => setEditing(false)}>
                            Cancel
                        </Button>
                        <Button onClick={() => setConfirming(true)} disabled={!dirty || problems.length > 0}>
                            Save
                        </Button>
                    </div>
                </div>
            )}
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
            <SaveDialog
                open={confirming}
                onOpenChange={setConfirming}
                title={`Save ${title.toLowerCase()}?`}
                description="Frost uses the new list from its next request."
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            >
                <div className="flex flex-col gap-1.5 text-sm">
                    {added.length > 0 && (
                        <p className="break-words text-emerald-700 dark:text-emerald-300">Adding: {added.join(", ")}</p>
                    )}
                    {removed.length > 0 && <p className="break-words text-red-700 dark:text-red-300">Removing: {removed.join(", ")}</p>}
                    {!added.length && !removed.length && <p className="text-muted-foreground">Same entries in a new order.</p>}
                </div>
            </SaveDialog>
        </div>
    );
}
