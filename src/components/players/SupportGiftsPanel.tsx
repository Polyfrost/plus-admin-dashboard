import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { supportRequest, useSupportMutation } from "@/lib/support/api";
import { dateTime } from "@/lib/support/format";
import { useSupportGifts, type SupportGift } from "@/lib/support/gifts";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge, ErrorBanner, Muted, Pager, PlayerLink, Table } from "@/components/store/shared";

const staffName = (staff: SupportGift["given_by"]) => staff?.name ?? "Unknown staff";

export function SupportGiftsPanel() {
    const [page, setPage] = useState(1);
    const [target, setTarget] = useState<SupportGift | null>(null);
    const gifts = useSupportGifts(page);
    const takeBack = useSupportMutation(
        (session, gift: SupportGift) => supportRequest<{ removed: number[] }>(session, "POST", `/admin/support/gifts/${gift.id}/revoke`),
        [["gifts"], ["gift-options"], ["ticket"]],
    );
    const items = gifts.data?.items ?? [];

    return (
        <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
                Cosmetics support staff gave players from a ticket, newest first. Taking one back lets support give that player another.
            </p>
            <ErrorBanner error={gifts.error ?? takeBack.error} />
            {gifts.data && (
                <Table headers={["Cosmetic", "Player", "Given by", "Reason", "Ticket", "When", ""]} empty={!items.length} emptyText="No gifts yet.">
                    {items.map((gift) => (
                        <tr key={gift.id}>
                            <td className="font-medium">{gift.cosmetic_name}</td>
                            <td>
                                <PlayerLink player={gift.player} />
                            </td>
                            <td>{staffName(gift.given_by)}</td>
                            <td className="max-w-xs truncate" title={gift.reason}>
                                {gift.reason}
                            </td>
                            <td>
                                {gift.ticket_id ? (
                                    <Link to="/support/tickets/$ticketId" params={{ ticketId: gift.ticket_id }} className="text-primary hover:underline">
                                        #{gift.ticket_number}
                                    </Link>
                                ) : (
                                    <Muted>Deleted</Muted>
                                )}
                            </td>
                            <td className="text-xs text-muted-foreground">{dateTime(gift.created_at)}</td>
                            <td className="text-right">
                                {gift.revoked_at ? (
                                    <span title={`${staffName(gift.revoked_by)}, ${dateTime(gift.revoked_at)}`}>
                                        <Badge>Taken back</Badge>
                                    </span>
                                ) : (
                                    <Button size="sm" variant="outline" disabled={takeBack.isPending} onClick={() => setTarget(gift)}>
                                        <Undo2 />
                                        Take back
                                    </Button>
                                )}
                            </td>
                        </tr>
                    ))}
                </Table>
            )}
            <Pager page={page} totalPages={gifts.data?.total_pages ?? 1} totalItems={gifts.data?.total_items} onChange={setPage} />
            <ConfirmDialog
                open={target !== null}
                onCancel={() => setTarget(null)}
                title={`Take back ${target?.cosmetic_name ?? "this gift"}?`}
                description="Only this gift ends. A player who also bought it keeps it. Otherwise it's unequipped and gone right away."
                action="Take back"
                onConfirm={() => {
                    if (!target) return;
                    takeBack.mutate(target, {
                        onSuccess: ({ removed }) =>
                            toast.success(
                                removed.length
                                    ? `Took back ${target.cosmetic_name}.`
                                    : `The gift ended. The player keeps ${target.cosmetic_name}, which they also got another way.`,
                            ),
                    });
                    setTarget(null);
                }}
            />
        </div>
    );
}
