import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Split } from "lucide-react";
import { toast } from "sonner";
import { errorText, supportRequest, ticketPath } from "@/lib/support/api";
import { CATEGORIES, categoryLabel } from "@/lib/support/copy";
import type { TicketSummary } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { TkBadge } from "@/components/support/ticket/ui";
import { putTicket, useAction, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField, ProjectSelect, projectOptions } from "@/components/support/ticket/sidebar/fields";

export function SplitBar() {
    const { selection } = useTicket();
    const [confirming, setConfirming] = useState(false);

    if (!selection.active) return null;
    const count = selection.ids.size;

    return (
        <>
            <div
                role="toolbar"
                aria-label="Split messages"
                className="flex flex-wrap items-center gap-2 border-t bg-background p-3 text-sm"
            >
                <TkBadge tone="blue">{count} selected</TkBadge>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">Pick the messages that belong to the new problem.</span>
                <div className="ml-auto flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={selection.cancel}>
                        Cancel
                    </Button>
                    <Button size="sm" disabled={count === 0} onClick={() => setConfirming(true)}>
                        <Split />
                        Split into new ticket
                    </Button>
                </div>
            </div>
            {confirming && <SplitDialog onClose={() => setConfirming(false)} />}
        </>
    );
}

function SplitDialog({ onClose }: { onClose: () => void }) {
    const { ticket, access, selection } = useTicket();
    const navigate = useNavigate();
    const action = useAction();
    const projects = useProjects();
    const appeal = ticket.category === "appeal";
    const [subject, setSubject] = useState("");
    const [category, setCategory] = useState(appeal ? "appeal" : "");
    const [project, setProject] = useState("");

    const count = selection.ids.size;
    const persona = ticket.persona ?? "Frost";
    const player = ticket.contact?.display_name ?? ticket.contact_name ?? "The player";
    const agentOwned = ticket.ownership === "agent";
    const owner = agentOwned
        ? persona
        : ticket.ownership === "up_for_grabs"
          ? "Nobody, up for grabs"
          : (ticket.assignee_name ?? "The same owner");
    const categories = CATEGORIES.filter((value) => value !== "appeal" || access.reports);

    const split = async () => {
        const result = await action.run("split", async (session) => {
            const body: { message_ids: number[]; subject?: string } = { message_ids: [...selection.ids] };
            if (subject.trim()) body.subject = subject.trim();
            const created = await supportRequest<TicketSummary>(session, "POST", ticketPath(ticket.id, "/split"), body);
            const update = {
                ...(category && !appeal ? { category } : {}),
                ...(project ? { project_ids: [project] } : {}),
            };
            let fieldsError: unknown = null;
            if (Object.keys(update).length > 0) {
                try {
                    await putTicket(session, created.id, update);
                } catch (caught) {
                    fieldsError = caught;
                }
            }
            return { created, fieldsError };
        });
        if (result.ok && result.value) {
            const { created, fieldsError } = result.value;
            toast.success(`Moved ${count} ${count === 1 ? "message" : "messages"} to #${created.number}.`);
            if (fieldsError) {
                toast.error(`The category and project weren't saved. Set them on #${created.number}.`, { description: errorText(fieldsError) });
            }
            onClose();
            selection.cancel();
            void navigate({ to: "/support/tickets/$ticketId", params: { ticketId: created.id } });
        }
    };

    return (
        <InsetDialog
            open
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
            width={440}
            align="end"
            offset={60}
            scrim="dim"
            title={`Split ${count} ${count === 1 ? "message" : "messages"} into a new ticket`}
            description={`Same contact. Both tickets get a line linking them, and ${player} sees the new number in both places.`}
            footer={
                <>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button onClick={() => void split()} disabled={count === 0 || action.busy !== null}>
                        {action.busy ? <Spinner /> : <Split />}
                        Split
                    </Button>
                </>
            }
        >
            <FormField label="Subject" htmlFor="split-subject">
                <Input
                    id="split-subject"
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    placeholder="What's the new problem?"
                    maxLength={200}
                    autoFocus
                />
            </FormField>
            <div className="flex gap-3">
                <FormField label="Category" htmlFor="split-category" className="flex-1">
                    <Select value={category || undefined} onValueChange={setCategory} disabled={appeal}>
                        <SelectTrigger id="split-category" className="w-full">
                            <SelectValue placeholder="No category" />
                        </SelectTrigger>
                        <SelectContent>
                            {(appeal ? ["appeal"] : categories).map((value) => (
                                <SelectItem key={value} value={value}>
                                    {categoryLabel(value)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </FormField>
                <FormField label="Project" htmlFor="split-project" className="flex-1">
                    <ProjectSelect id="split-project" value={project} onChange={setProject} options={projectOptions(projects.data, [])} placeholder="No project" />
                </FormField>
            </div>
            <FormField
                label="Owner"
                htmlFor="split-owner"
                help={agentOwned ? "The new ticket keeps this ticket's owner." : `The new ticket keeps this ticket's owner. Hand it back to ${persona} afterwards if you want.`}
            >
                <Input id="split-owner" value={`${owner}, same as this ticket`} readOnly className="opacity-70" />
            </FormField>
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
