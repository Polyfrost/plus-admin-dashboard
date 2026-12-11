import { useState } from "react";
import { Ban } from "lucide-react";
import { toast } from "sonner";
import { supportRequest } from "@/lib/support/api";
import { STAFF_RESOLUTIONS, resolutionLabel } from "@/lib/support/copy";
import { DAY, fromLocalInput, toLocalInput } from "@/lib/support/format";
import type { ContactBlock, Resolution } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { useAction } from "@/components/support/ticket/sidebar/common";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { useContactTickets } from "@/components/support/ticket/sidebar/PlayerSection";
import { shortDay } from "@/components/support/ticket/sidebar/ui";

const DURATIONS = [
    { value: "1", days: 1 },
    { value: "7", days: 7 },
    { value: "30", days: 30 },
    { value: "90", days: 90 },
];

const BLOCK_RESOLUTIONS = STAFF_RESOLUTIONS.filter((resolution) => resolution !== "third_party_mod" && resolution !== "bug_filed");

export function BlockDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket } = useTicket();
    const action = useAction();
    const contact = ticket.contact;
    const [duration, setDuration] = useState("7");
    const [custom, setCustom] = useState(() => toLocalInput(new Date(Date.now() + 14 * DAY).toISOString()));
    const [resolution, setResolution] = useState<Resolution>("spam");
    const [reason, setReason] = useState("");
    const contactTickets = useContactTickets();
    const openTickets = contactTickets.items.filter((item) => item.status === "open" || item.status === "pending" || item.status === "on_hold");

    if (!contact) return null;

    const preset = DURATIONS.find((option) => option.value === duration);
    const until =
        duration === "forever"
            ? null
            : duration === "custom"
              ? fromLocalInput(custom)
              : new Date(Date.now() + (preset?.days ?? 7) * DAY).toISOString();
    const untilValid = duration === "forever" || (!!until && new Date(until).getTime() > Date.now());

    const theyGet = until
        ? `Support isn't available to you until ${shortDay(until)}. If you still need help after that, send your message again. To ask about your data or have it deleted, contact {privacy_contact}.`
        : "Support isn't available to this account. To ask about your data or have it deleted, contact {privacy_contact}.";

    const submit = async () => {
        const result = await action.run("block", (session) =>
            supportRequest<ContactBlock>(session, "PUT", `/admin/support/contacts/${contact.id}/block`, {
                until,
                reason: reason.trim(),
                resolution,
            }),
        );
        if (result.ok) {
            const resolved = result.value?.resolved_ticket_ids?.length ?? 0;
            toast.success(
                resolved > 0
                    ? `${contact.display_name} is blocked. ${resolved} open ${resolved === 1 ? "ticket" : "tickets"} resolved as ${resolutionLabel(resolution)}.`
                    : `${contact.display_name} is blocked.`,
            );
            setReason("");
            onOpenChange(false);
        }
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={440}
            scrim="none"
            align="start"
            offset={160}
            top={56}
            autoFocus={false}
            title={`Block ${contact.display_name}`}
            description="They get one reply, then nothing. Their open tickets resolve with the resolution you pick, and queued messages are dropped."
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button variant="destructive" onClick={() => void submit()} disabled={!reason.trim() || !untilValid || action.busy !== null}>
                        {action.busy ? <Spinner /> : <Ban />}
                        Block
                    </Button>
                </>
            }
        >
            <FormField label="For" htmlFor="block-for">
                <Select value={duration} onValueChange={setDuration}>
                    <SelectTrigger id="block-for" className="w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {DURATIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                                {option.days === 1 ? "1 day" : `${option.days} days`}, until{" "}
                                {shortDay(new Date(Date.now() + option.days * DAY).toISOString())}
                            </SelectItem>
                        ))}
                        <SelectItem value="custom">Pick a date</SelectItem>
                        <SelectItem value="forever">No end date</SelectItem>
                    </SelectContent>
                </Select>
            </FormField>
            {duration === "custom" && (
                <FormField label="Until" htmlFor="block-until" error={!untilValid ? "Pick a time in the future." : undefined}>
                    <Input id="block-until" type="datetime-local" value={custom} onChange={(event) => setCustom(event.target.value)} />
                </FormField>
            )}
            <FormField
                label="Resolve open tickets as"
                htmlFor="block-resolution"
                help={
                    openTickets.length > 0
                        ? `${openTickets.length} open ${openTickets.length === 1 ? "ticket" : "tickets"}: ${openTickets.map((item) => `#${item.number}`).join(", ")}`
                        : undefined
                }
            >
                <Select value={resolution} onValueChange={(value) => setResolution(value as Resolution)}>
                    <SelectTrigger id="block-resolution" className="w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {BLOCK_RESOLUTIONS.map((option) => (
                            <SelectItem key={option} value={option}>
                                {resolutionLabel(option)}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </FormField>
            <FormField label="Reason" htmlFor="block-reason" help="Staff see the reason. The contact doesn't.">
                <Textarea
                    id="block-reason"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="What happened. Other staff see this."
                    className="min-h-14"
                    maxLength={1000}
                />
            </FormField>
            <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">They get</span>
                <p className="rounded-lg border px-2.5 py-2 text-xs text-muted-foreground">{theyGet}</p>
            </div>
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
