import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Split } from "lucide-react";
import { toast } from "sonner";
import { errorText, isSupportError, supportRequest, ticketPath } from "@/lib/support/api";
import { CATEGORIES, categoryLabel, slotLabel } from "@/lib/support/copy";
import type { TicketSummary } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { TkBadge } from "@/components/support/ticket/ui";
import { putTicket, useAction, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField, ProjectSelect, projectOptions } from "@/components/support/ticket/sidebar/fields";
import { useContactTickets } from "@/components/support/ticket/sidebar/PlayerSection";

const SLOTS = [1, 2, 3];
const NO_SLOT = "This player has no free ticket slot. All 3 are in use, so merge or close one first.";

type SlotPlan = { kind: "free"; slot: number } | { kind: "take"; slot: number; from: TicketSummary } | { kind: "none" };

function planSlot(tickets: TicketSummary[]): SlotPlan {
    const holding = tickets.filter((item) => item.status !== "closed" && item.slot !== null && item.slot !== undefined);
    const free = SLOTS.find((slot) => !holding.some((item) => item.slot === slot));
    if (free !== undefined) return { kind: "free", slot: free };
    const resolvedAt = (item: TicketSummary) => (item.resolved_at ? new Date(item.resolved_at).getTime() : -Infinity);
    const solved = holding
        .filter((item) => item.status === "resolved")
        .sort(
            (a, b) =>
                resolvedAt(a) - resolvedAt(b) ||
                new Date(a.created_at).getTime() - new Date(b.created_at).getTime() ||
                a.slot! - b.slot!,
        )[0];
    return solved ? { kind: "take", slot: solved.slot!, from: solved } : { kind: "none" };
}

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
    const contactTickets = useContactTickets();
    const appeal = ticket.category === "appeal";
    const [subject, setSubject] = useState("");
    const [category, setCategory] = useState(appeal ? "appeal" : "");
    const [project, setProject] = useState("");

    const count = selection.ids.size;
    const persona = ticket.persona ?? "Frost";
    const player = ticket.contact?.display_name ?? ticket.contact_name ?? "The player";
    const onDiscord = !!ticket.contact?.discord_user_id || ticket.contact_discord === true;
    const plan = contactTickets.query.isPending || contactTickets.query.isError ? null : planSlot(contactTickets.items);
    const agentOwned = ticket.ownership === "agent";
    const owner = agentOwned
        ? persona
        : ticket.ownership === "up_for_grabs"
          ? "Nobody, up for grabs"
          : (ticket.assignee_name ?? "The same owner");
    const categories = CATEGORIES.filter((value) => value !== "appeal" || access.reports);

    const slotText =
        !onDiscord || !plan || plan.kind === "none"
            ? ""
            : plan.kind === "free"
              ? ` On Discord it goes to ${slotLabel(plan.slot)}, ${player}'s next free bot.`
              : ` On Discord it takes ${slotLabel(plan.slot)} from #${plan.from.number}, ${player}'s oldest solved ticket, which closes it.`;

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
        } else if (!result.ok && isSupportError(result.error, "no_free_slot")) {
            action.setError(new Error(NO_SLOT));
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
            description={`Same contact. Both tickets get a line linking them, and ${player} sees the new number in both places.${slotText}`}
            footer={
                <>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button onClick={() => void split()} disabled={count === 0 || plan?.kind === "none" || action.busy !== null}>
                        {action.busy ? <Spinner /> : <Split />}
                        Split
                    </Button>
                </>
            }
        >
            {plan?.kind === "none" && (
                <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-[13px] text-destructive">
                    {NO_SLOT}
                </p>
            )}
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
