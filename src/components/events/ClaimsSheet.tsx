import { useState } from "react";
import { Download } from "lucide-react";
import { useAdminQuery } from "@/lib/store-api";
import { csvFilename, downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge, ErrorBanner, Pager, Table, inputClass } from "@/components/store/shared";
import { EVENT_KINDS } from "./kinds";
import { kindFields, type Claim, type EventView, type Granted } from "./types";

const PAGE = 50;

function describeGranted(granted: Granted, name: (id: number) => string): string {
    switch (granted.type) {
        case "cosmetic":
            return [...granted.cosmetic_ids, ...granted.emote_ids].map(name).join(", ");
        case "coupon":
            return `${granted.code}${granted.expires_at ? ` (until ${new Date(granted.expires_at).toLocaleDateString()})` : ""}`;
        case "external":
            return granted.name;
    }
}

export function ClaimsSheet({
    event,
    name,
    onClose,
}: {
    event: EventView;
    name: (id: number) => string;
    onClose: () => void;
}) {
    const claims = useAdminQuery<Claim[]>(`/v1/admin/events/${event.id}/claims`);
    const [slot, setSlot] = useState("");
    const [page, setPage] = useState(1);
    const slots = EVENT_KINDS[event.kind]?.slots(kindFields(event)) ?? [];
    // The backend sends every claim; they are paged here.
    const shown = (claims.data ?? []).filter((claim) => !slot || claim.slot === slot);
    const totalPages = Math.max(1, Math.ceil(shown.length / PAGE));
    const rows = shown.map((claim) => [
        claim.username ?? claim.player,
        claim.player,
        claim.slot,
        claim.granted.type,
        describeGranted(claim.granted, name),
        new Date(claim.claimed_at).toLocaleString(),
    ]);

    return (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="w-full gap-0 sm:max-w-3xl">
                <SheetHeader className="border-b">
                    <SheetTitle>Claims of {event.name}</SheetTitle>
                    <SheetDescription>
                        {claims.data ? `${shown.length} of ${claims.data.length} claims` : "Loading claims…"}
                    </SheetDescription>
                </SheetHeader>
                <div className="flex flex-wrap items-end gap-2 border-b p-4">
                    <label className="flex flex-col gap-1.5 text-sm">
                        <span className="font-medium">Slot</span>
                        <select
                            value={slot}
                            onChange={(e) => {
                                setSlot(e.target.value);
                                setPage(1);
                            }}
                            className={cn(inputClass, "w-48")}
                        >
                            <option value="">Every slot</option>
                            {slots.map((key) => (
                                <option key={key} value={key}>
                                    {key}
                                </option>
                            ))}
                        </select>
                    </label>
                    <Button
                        variant="outline"
                        className="ml-auto"
                        disabled={!rows.length}
                        onClick={() =>
                            downloadCsv(csvFilename(`${event.name} claims`, slot || null), {
                                columns: ["Player", "UUID", "Slot", "Type", "Granted", "Claimed"],
                                rows,
                            })
                        }
                    >
                        <Download />
                        Download CSV
                    </Button>
                </div>
                <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                    <ErrorBanner error={claims.error} />
                    {claims.isPending ? (
                        <div className="flex flex-col gap-2" role="status" aria-label="Loading claims">
                            {Array.from({ length: 6 }, (_, i) => (
                                <Skeleton key={i} className="h-9" />
                            ))}
                        </div>
                    ) : (
                        <Table
                            headers={["Player", "Slot", "Granted", "Claimed"]}
                            empty={!shown.length}
                            emptyText={slot ? "Nobody claimed this slot yet." : "Nobody has claimed anything yet."}
                        >
                            {rows.slice((page - 1) * PAGE, page * PAGE).map((row, index) => (
                                <tr key={index}>
                                    <td>
                                        {row[0]}
                                        <div className="font-mono text-xs text-muted-foreground">{row[1]}</div>
                                    </td>
                                    <td className="font-mono text-xs">{row[2]}</td>
                                    <td>
                                        <div className="flex items-center gap-2">
                                            <Badge>{row[3]}</Badge>
                                            <span className="truncate">{row[4]}</span>
                                        </div>
                                    </td>
                                    <td className="text-xs text-muted-foreground">{row[5]}</td>
                                </tr>
                            ))}
                        </Table>
                    )}
                    <Pager page={page} totalPages={totalPages} totalItems={shown.length} onChange={setPage} />
                </div>
            </SheetContent>
        </Sheet>
    );
}
