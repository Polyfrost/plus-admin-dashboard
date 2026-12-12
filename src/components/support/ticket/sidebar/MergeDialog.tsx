import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { GitMerge, Search, Ticket } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { errorText, query, supportRequest, ticketPath } from "@/lib/support/api";
import { STATUS_LABELS } from "@/lib/support/copy";
import type { Merged, Page, TicketSummary } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { useAction } from "@/components/support/ticket/sidebar/common";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { ItemRow } from "@/components/support/ticket/sidebar/ui";

export function MergeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket } = useTicket();
    const session = useSession();
    const navigate = useNavigate();
    const action = useAction();
    const [value, setValue] = useState("");
    const [looking, setLooking] = useState(false);
    const [found, setFound] = useState<TicketSummary | null>(null);
    const [problem, setProblem] = useState<string | null>(null);

    const number = Number(value.replace(/^#/, "").trim());
    const validNumber = Number.isInteger(number) && number > 0;

    const lookUp = async () => {
        if (!validNumber) return;
        setLooking(true);
        setFound(null);
        setProblem(null);
        action.setError(null);
        try {
            const page = await supportRequest<Page<TicketSummary>>(session, "GET", `/admin/support/tickets${query({ q: `#${number}` })}`);
            const match = page.items.find((item) => item.number === number);
            if (!match) setProblem(`No ticket #${number} found.`);
            else if (match.id === ticket.id) setProblem("That's this ticket.");
            else if (match.contact_id !== ticket.contact_id) setProblem("Only tickets from the same player can be merged.");
            else if (match.status === "closed") setProblem("That ticket is closed, so nothing can merge into it.");
            setFound(match ?? null);
        } catch (caught) {
            setProblem(errorText(caught));
        } finally {
            setLooking(false);
        }
    };

    const merge = async () => {
        if (!found) return;
        const result = await action.run("merge", (session) =>
            supportRequest<Merged>(session, "POST", ticketPath(ticket.id, "/merge"), { into: found.id }),
        );
        if (result.ok) {
            toast.success(`Merged into #${found.number}. This ticket closed as a duplicate.`);
            onOpenChange(false);
            void navigate({ to: "/support/tickets/$ticketId", params: { ticketId: found.id } });
        }
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={(next) => {
                onOpenChange(next);
                if (!next) {
                    setValue("");
                    setFound(null);
                    setProblem(null);
                }
            }}
            width={440}
            title={`Merge #${ticket.number} into another ticket`}
            description="This ticket closes as Duplicate and its messages stay here. Its issue links, release watches, incident, open requests and test builds move to the other ticket. The player is told that replies go there now."
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={() => void merge()} disabled={!found || !!problem || action.busy !== null}>
                        {action.busy ? <Spinner /> : <GitMerge />}
                        {found ? `Merge into #${found.number}` : "Merge"}
                    </Button>
                </>
            }
        >
            <form
                className="flex items-end gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    void lookUp();
                }}
            >
                <FormField label="Ticket number" htmlFor="merge-number" className="flex-1">
                    <Input
                        id="merge-number"
                        value={value}
                        onChange={(event) => {
                            setValue(event.target.value);
                            setFound(null);
                            setProblem(null);
                        }}
                        placeholder="#1234"
                        inputMode="numeric"
                        autoFocus
                    />
                </FormField>
                <Button type="submit" variant="outline" disabled={!validNumber || looking}>
                    {looking ? <Spinner /> : <Search />}
                    Look up
                </Button>
            </form>
            {found && (
                <ItemRow
                    icon={<Ticket />}
                    className="rounded-[10px] border px-3 py-2.5"
                    title={
                        <span className="font-medium">
                            <span className="text-muted-foreground">#{found.number}</span> {found.subject}
                        </span>
                    }
                    sub={[found.contact_name, STATUS_LABELS[found.status], found.assignee_name].filter(Boolean).join(" · ")}
                />
            )}
            {problem && (
                <p role="alert" className="text-sm text-destructive">
                    {problem}
                </p>
            )}
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
