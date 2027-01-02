import { useState } from "react";
import { Gift } from "lucide-react";
import { toast } from "sonner";
import { supportRequest, ticketPath } from "@/lib/support/api";
import type { GiftOptions, GiftsGiven } from "@/lib/support/gifts";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CosmeticPicker } from "@/components/cosmetics/CosmeticPicker";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { useAction } from "@/components/support/ticket/sidebar/common";
import { FormField } from "@/components/support/ticket/sidebar/fields";

const cosmetics = (count: number) => (count === 1 ? "1 cosmetic" : `${count} cosmetics`);

export function GiftDialog({
    options,
    open,
    onOpenChange,
}: {
    options: GiftOptions;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const { ticket } = useTicket();
    const action = useAction();
    const [picked, setPicked] = useState<number[]>([]);
    const [reason, setReason] = useState("");
    const player = ticket.user?.username ?? "this player";
    const ready = picked.length > 0 && picked.length <= options.left && reason.trim() !== "" && action.busy === null;

    const submit = async () => {
        const result = await action.run(
            "gift",
            (session) =>
                supportRequest<GiftsGiven>(session, "POST", ticketPath(ticket.id, "/gifts"), { cosmetic_ids: picked, reason: reason.trim() }),
            [["gift-options"], ["gifts"]],
        );
        if (result.ok) {
            toast.success(`Gave ${player} ${result.value.gifts.map((gift) => gift.name).join(", ")}.`);
            setPicked([]);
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
            title={`Gift cosmetics to ${player}`}
            description="They get them right away, for free. Every gift is logged with your name, and an admin can take it back."
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={() => void submit()} disabled={!ready}>
                        {action.busy ? <Spinner /> : <Gift />}
                        {picked.length ? `Give ${cosmetics(picked.length)}` : "Give"}
                    </Button>
                </>
            }
        >
            <FormField label="Cosmetics" help={`${options.left} of ${options.limit} gifts left for this player, across all their tickets.`}>
                <CosmeticPicker
                    items={options.cosmetics.map((item) => ({
                        id: item.id,
                        name: item.name,
                        type: item.type,
                        cover: item.cover_url,
                        preview: item.preview_url,
                        hint: item.variants > 1 ? `${item.variants} variants, counts as 1` : undefined,
                    }))}
                    value={picked}
                    onChange={setPicked}
                    max={options.left}
                />
            </FormField>
            <FormField label="Reason" htmlFor="gift-reason" help="Staff see the reason on the ticket and in the list of gifts.">
                <Textarea
                    id="gift-reason"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Why they get this"
                    className="min-h-14"
                    maxLength={500}
                />
            </FormField>
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
