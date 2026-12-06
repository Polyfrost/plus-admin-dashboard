import { useState } from "react";
import { Undo2 } from "lucide-react";
import { useAdminQuery } from "@/lib/store-api";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge, ErrorBanner, Table } from "@/components/store/shared";
import { ListSkeleton, formatDate } from "@/components/store/kit";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describeGranted } from "@/components/events/ClaimsSheet";
import { useRevokeCode, type GiftCode, type Redemption } from "./api";
import { RevokeCodeDialog } from "./parts";

export function RedemptionsSheet({ code, name, onClose }: { code: GiftCode; name: (id: number) => string; onClose: () => void }) {
    const redemptions = useAdminQuery<Redemption[]>(`/v1/admin/gift-codes/${code.id}/redemptions`);
    const revoke = useRevokeCode();
    const [revokingAll, setRevokingAll] = useState(false);
    const [revoking, setRevoking] = useState<Redemption | null>(null);
    const anyActive = redemptions.data?.some((redemption) => !redemption.revoked_at) ?? false;

    return (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="w-full gap-0 sm:max-w-3xl">
                <SheetHeader className="border-b">
                    <SheetTitle>Redemptions of {code.code}</SheetTitle>
                    <SheetDescription>
                        {code.name} · {redemptions.data ? `${redemptions.data.length} redemptions` : "Loading redemptions…"}
                    </SheetDescription>
                    {anyActive && (
                        <Button size="sm" variant="outline" className="mt-2 w-fit" disabled={revoke.pending} onClick={() => setRevokingAll(true)}>
                            <Undo2 />
                            Take back from everyone
                        </Button>
                    )}
                </SheetHeader>
                <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                    <ErrorBanner error={redemptions.error} />
                    {redemptions.isPending ? (
                        <ListSkeleton rows={6} />
                    ) : (
                        <Table headers={["Player", "Granted", "Redeemed", ""]} empty={!redemptions.data?.length} emptyText="Nobody has redeemed it yet.">
                            {redemptions.data?.map((redemption) => (
                                <tr key={redemption.player}>
                                    <td>
                                        {redemption.username ?? redemption.player}
                                        <div className="font-mono text-xs text-muted-foreground">{redemption.player}</div>
                                    </td>
                                    <td className="max-w-sm">
                                        {redemption.granted.map((granted, index) => (
                                            <div key={index} className="flex items-center gap-2">
                                                <Badge>{granted.type}</Badge>
                                                <span className="truncate">{describeGranted(granted, name)}</span>
                                            </div>
                                        ))}
                                    </td>
                                    <td className="text-xs text-muted-foreground">{formatDate(redemption.redeemed_at)}</td>
                                    <td className="text-right">
                                        {redemption.revoked_at ? (
                                            <span title={`Revoked ${formatDate(redemption.revoked_at)}`}>
                                                <Badge tone="red">Revoked</Badge>
                                            </span>
                                        ) : (
                                            <Button size="sm" variant="outline" disabled={revoke.pending} onClick={() => setRevoking(redemption)}>
                                                Take back
                                            </Button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </Table>
                    )}
                </div>
            </SheetContent>
            <RevokeCodeDialog code={revokingAll ? code : null} onClose={() => setRevokingAll(false)} />
            <ConfirmDialog
                open={revoking !== null}
                onCancel={() => setRevoking(null)}
                title={`Take back rewards from ${revoking?.username ?? revoking?.player ?? "this player"}?`}
                description="They lose what this code gave them, and coupons from it are switched off. External rewards need handling by hand. The code stays enabled."
                action="Take back"
                onConfirm={() => {
                    const target = revoking!;
                    setRevoking(null);
                    revoke.run({ id: code.id, players: [target.player], disable: false });
                }}
            />
        </Sheet>
    );
}
