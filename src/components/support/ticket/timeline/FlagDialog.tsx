import { useState } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { supportRequest, useSupportMutation } from "@/lib/support/api";
import type { FlagKind, StaffMessage, TicketDetail } from "@/lib/support/types";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { personaName } from "@/components/support/ticket/timeline/lib";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const KINDS: { value: FlagKind; label: string; hint: string }[] = [
    { value: "wrong", label: "Wrong", hint: "The answer is incorrect" },
    { value: "tone", label: "Tone", hint: "Correct, but said badly" },
    { value: "unsafe", label: "Unsafe", hint: "Could hurt the player or break a rule" },
];

export function FlagDialog({
    ticket,
    message,
    open,
    onOpenChange,
}: {
    ticket: TicketDetail;
    message: StaffMessage;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const [kind, setKind] = useState<FlagKind>("wrong");
    const [note, setNote] = useState("");
    const [retract, setRetract] = useState(false);
    const flag = useSupportMutation<void>(
        (session) =>
            supportRequest(session, "POST", `/admin/support/messages/${message.id}/flag`, {
                kind,
                note: note.trim() || undefined,
                retract,
            }),
        [["ticket", ticket.id], ["reviews"]],
    );
    const persona = personaName(ticket);
    const formId = `flag-form-${message.id}`;
    const retractable = message.delivery === "sent" && !message.internal && !message.deleted_at;

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            title={`Flag ${persona}'s reply`}
            description="Flags go to the review queue."
            width={360}
            scrim="none"
            align="start"
            offset={16}
            top={284}
            autoFocus={false}
            className="flag-dialog [&>[data-slot=button].absolute]:hidden"
            footer={
                <>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button type="submit" form={formId} disabled={flag.isPending}>
                        {flag.isPending ? <Spinner /> : <Flag />}
                        {retract ? "Flag and retract" : "Flag"}
                    </Button>
                </>
            }
        >
            <form
                id={formId}
                className="flex flex-col gap-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    flag.mutate(undefined, {
                        onSuccess: () => {
                            toast.success(retract ? "Flagged and retracted. Send a correction if it needs one." : "Flagged for review.");
                            onOpenChange(false);
                        },
                    });
                }}
            >
                <div role="radiogroup" aria-label="What's wrong with it" className="flex flex-col gap-1.5">
                    {KINDS.map((item) => (
                        <button
                            key={item.value}
                            type="button"
                            role="radio"
                            aria-checked={kind === item.value}
                            onClick={() => setKind(item.value)}
                            className={cn(
                                "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-[13px] leading-[18px] transition-colors",
                                kind === item.value ? "border-primary bg-primary/7" : "hover:bg-muted",
                            )}
                        >
                            <span
                                aria-hidden
                                className={cn(
                                    "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-input bg-input/30",
                                    kind === item.value && "border-primary",
                                )}
                            >
                                {kind === item.value && <span className="size-2 rounded-full bg-primary" />}
                            </span>
                            <span className="flex flex-col">
                                <span className="text-sm font-medium">{item.label}</span>
                                <span className="text-xs leading-4 text-muted-foreground">{item.hint}</span>
                            </span>
                        </button>
                    ))}
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`flag-note-${message.id}`}>Note</Label>
                    <Textarea
                        id={`flag-note-${message.id}`}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder="What should it have said?"
                        rows={2}
                        className="min-h-14"
                    />
                </div>
                {retractable && (
                    <label className="flex items-start gap-2 text-sm">
                        <Checkbox checked={retract} onCheckedChange={(value) => setRetract(value === true)} className="mt-0.5" />
                        <span>
                            <span className="font-medium">Retract it for the player</span>
                            <span className="block text-xs text-muted-foreground">
                                Deletes it in Discord and in-game. Then send a correction.
                            </span>
                        </span>
                    </label>
                )}
                <ErrorNote error={flag.error} />
            </form>
        </InsetDialog>
    );
}
