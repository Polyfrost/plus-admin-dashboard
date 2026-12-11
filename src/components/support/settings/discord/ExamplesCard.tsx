import { useId, useState } from "react";
import { Download, ListChecks, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ErrorNote, InsetDialog, QueryState, Spinner, Tag } from "@/components/support/shared";
import { errorText, supportRequest, supportText, useSupportMutation } from "@/lib/support/api";
import { useSession } from "@/lib/session";
import type { ExampleLabel, PointerExample } from "@/lib/support/types";
import { SectionCard, SectionHead } from "@/components/support/settings/knowledge/SectionCard";
import { SOURCE_LABELS, exampleList, useExamples, type Example, type ExampleInput } from "@/components/support/settings/discord/data";

export function ExamplesCard({ manage }: { manage: boolean }) {
    const examples = useExamples();
    const list = exampleList(examples.data);
    const [editing, setEditing] = useState<Example | "new" | null>(null);
    const [deleting, setDeleting] = useState<Example | null>(null);

    return (
        <SectionCard>
            <SectionHead
                icon={<ListChecks />}
                title="Training examples"
                right={
                    <>
                        <ExportButton />
                        {manage && (
                            <Button size="sm" onClick={() => setEditing("new")}>
                                <Plus />
                                Add example
                            </Button>
                        )}
                    </>
                }
            />
            <p className="mt-1 text-xs text-muted-foreground">
                {examples.data ? `${list.length.toLocaleString()} ${list.length === 1 ? "example" : "examples"}. ` : ""}
                Mentions and the names the bot can see become {"{name}"}, links {"{link}"}. Fix any other names by hand. Export downloads the set for the
                training script.
            </p>
            <div className="-mx-4 mt-2.5 -mb-4">
                <QueryState query={examples} what="Training examples" isEmpty={!list.length} empty="No training examples yet.">
                    <div className="max-h-96 overflow-y-auto rounded-b-xl">
                        {list.map((example) => (
                            <div key={example.id} className="flex items-start gap-2.5 border-t px-4 py-[9px]">
                                <LabelBadge label={example.label} />
                                <div className="flex min-w-0 flex-1 flex-col gap-1">
                                    <span className="truncate text-[13px] leading-[18px]" title={example.text}>
                                        {example.text}
                                    </span>
                                    {example.replied_to_text && (
                                        <div className="truncate border-l-2 py-0.5 pl-2 text-xs text-muted-foreground">
                                            Replying to: {example.replied_to_text}
                                            {example.reply_to_author && " (a reply to this author)"}
                                        </div>
                                    )}
                                    <span className="text-xs text-muted-foreground">
                                        {SOURCE_LABELS[example.source] ?? example.source}
                                        {example.created_by_name ? ` · ${example.created_by_name}` : ""}
                                    </span>
                                </div>
                                {manage && (
                                    <>
                                        <Button variant="ghost" size="icon-xs" aria-label="Edit example" onClick={() => setEditing(example)}>
                                            <Pencil />
                                        </Button>
                                        <Button variant="ghost" size="icon-xs" aria-label="Delete example" onClick={() => setDeleting(example)}>
                                            <Trash2 />
                                        </Button>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                </QueryState>
            </div>
            {manage && editing && (
                <ExampleDialog key={editing === "new" ? "new" : editing.id} example={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
            )}
            {manage && deleting && <DeleteDialog example={deleting} onClose={() => setDeleting(null)} />}
        </SectionCard>
    );
}

function LabelBadge({ label }: { label: ExampleLabel }) {
    return (
        <Tag tone={label === "yes" ? "green" : "gray"} square>
            {label === "yes" ? "Yes" : "No"}
        </Tag>
    );
}

function ExportButton() {
    const session = useSession();
    const [busy, setBusy] = useState(false);

    const run = async () => {
        setBusy(true);
        try {
            const text = await supportText(session, "/admin/support/pointer/examples/export");
            const url = URL.createObjectURL(new Blob([text], { type: "application/x-ndjson" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = `pointer-examples-${new Date().toISOString().slice(0, 10)}.jsonl`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
        } catch (caught) {
            toast.error(`Export failed. ${errorText(caught)}`);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void run()}>
            {busy ? <Spinner /> : <Download />}
            Export
        </Button>
    );
}

function ExampleDialog({ example, onClose }: { example: Example | null; onClose: () => void }) {
    const id = useId();
    const [label, setLabel] = useState<ExampleLabel>(example?.label ?? "yes");
    const [text, setText] = useState(example?.text ?? "");
    const [repliedTo, setRepliedTo] = useState(example?.replied_to_text ?? "");
    const [toAuthor, setToAuthor] = useState(example?.reply_to_author ?? false);

    const save = useSupportMutation<ExampleInput, PointerExample>(
        (session, body) =>
            example
                ? supportRequest<PointerExample>(session, "PUT", `/admin/support/pointer/examples/${example.id}`, body)
                : supportRequest<PointerExample>(session, "POST", "/admin/support/pointer/examples", body),
        [["pointer", "examples"]],
    );

    const hasReply = repliedTo.trim().length > 0;

    const submit = () =>
        save.mutate(
            { label, text: text.trim(), replied_to_text: hasReply ? repliedTo.trim() : null, reply_to_author: hasReply && toAuthor },
            {
                onSuccess: () => {
                    toast.success(example ? "Example saved." : "Example added.");
                    onClose();
                },
            },
        );

    return (
        <InsetDialog
            open
            onOpenChange={(open) => !open && !save.isPending && onClose()}
            width={480}
            title={example ? "Edit example" : "Add example"}
            description="The model reads the message with the message it replies to. Names and links are replaced when it's saved."
            footer={
                <>
                    <Button variant="outline" disabled={save.isPending} onClick={onClose}>
                        Cancel
                    </Button>
                    <Button type="submit" form={`${id}-form`} disabled={save.isPending || !text.trim()}>
                        {save.isPending && <Spinner />}
                        {example ? "Save" : "Add example"}
                    </Button>
                </>
            }
        >
            <form
                id={`${id}-form`}
                className="flex flex-col gap-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (text.trim()) submit();
                }}
            >
                <div className="flex flex-col gap-1.5">
                    <Label>Label</Label>
                    <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        spacing={0}
                        value={label}
                        aria-label="Label"
                        onValueChange={(value) => value && setLabel(value as ExampleLabel)}
                    >
                        <ToggleGroupItem value="yes">Yes, a support question</ToggleGroupItem>
                        <ToggleGroupItem value="no">No</ToggleGroupItem>
                    </ToggleGroup>
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`${id}-text`}>Message</Label>
                    <Textarea id={`${id}-text`} value={text} onChange={(event) => setText(event.target.value)} required />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`${id}-replied`}>
                        Replied-to message <span className="font-normal text-muted-foreground">(optional)</span>
                    </Label>
                    <Textarea id={`${id}-replied`} value={repliedTo} onChange={(event) => setRepliedTo(event.target.value)} />
                </div>
                {hasReply && (
                    <div className="flex items-center gap-2">
                        <Checkbox id={`${id}-to-author`} checked={toAuthor} onCheckedChange={(checked) => setToAuthor(checked === true)} />
                        <Label htmlFor={`${id}-to-author`} className="font-normal">
                            Replied-to message was a reply to this author
                        </Label>
                    </div>
                )}
                {save.error && <ErrorNote error={save.error} />}
            </form>
        </InsetDialog>
    );
}

function DeleteDialog({ example, onClose }: { example: Example; onClose: () => void }) {
    const remove = useSupportMutation<string, void>(
        (session, id) => supportRequest<void>(session, "DELETE", `/admin/support/pointer/examples/${id}`),
        [["pointer", "examples"], ["pointer", "replies"]],
    );

    return (
        <InsetDialog
            open
            onOpenChange={(open) => !open && !remove.isPending && onClose()}
            width={420}
            autoFocus={false}
            title="Delete this example?"
            description={`"${example.text.length > 140 ? `${example.text.slice(0, 140)}…` : example.text}" won't be in the next export.`}
            footer={
                <>
                    <Button variant="outline" disabled={remove.isPending} onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        variant="destructive"
                        disabled={remove.isPending}
                        onClick={() =>
                            remove.mutate(example.id, {
                                onSuccess: () => {
                                    toast.success("Example deleted.");
                                    onClose();
                                },
                            })
                        }
                    >
                        {remove.isPending && <Spinner />}
                        Delete
                    </Button>
                </>
            }
        >
            {remove.error && <ErrorNote error={remove.error} />}
        </InsetDialog>
    );
}
