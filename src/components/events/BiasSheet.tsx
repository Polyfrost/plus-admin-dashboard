import { useState } from "react";
import { toast } from "sonner";
import { useAdminMutation, useAdminQuery } from "@/lib/store-api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DeleteButton, ErrorBanner, Field, Table, inputClass } from "@/components/store/shared";

interface PlayerBias {
    player: string;
    username: string | null;
    multiplier: number;
    note: string | null;
    created_at: string;
}

interface BiasSaved {
    saved: string[];
    not_found: string[];
}

const PATH = "/v1/admin/player-bias";

export function BiasSheet({ onClose }: { onClose: () => void }) {
    const list = useAdminQuery<PlayerBias[]>(PATH);
    const [names, setNames] = useState("");
    const [multiplier, setMultiplier] = useState(10);
    const [note, setNote] = useState("");
    const players = [...new Set(names.split(/[\s,]+/).filter(Boolean))];
    const save = useAdminMutation<void>(() => ({
        method: "POST",
        path: PATH,
        body: { players, multiplier, note: note.trim() || null },
    }));
    const remove = useAdminMutation<string>((player) => ({ method: "DELETE", path: `${PATH}/${player}` }));

    return (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="w-full gap-0 sm:max-w-2xl">
                <SheetHeader className="border-b">
                    <SheetTitle>Boosted players</SheetTitle>
                    <SheetDescription>Changes how likely these players are to win a lucky drop.</SheetDescription>
                </SheetHeader>
                <form
                    className="flex flex-col gap-3 border-b p-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        save.mutate(undefined, {
                            onSuccess: (result) => {
                                const { saved, not_found } = result as BiasSaved;
                                if (saved.length) toast.success(`Saved ${saved.length} player${saved.length === 1 ? "" : "s"}`);
                                if (not_found.length) toast.error(`Couldn't find ${not_found.join(", ")}`);
                                setNames(not_found.join("\n"));
                            },
                        });
                    }}
                >
                    <Field label="Usernames or UUIDs" help="Up to 100, split by spaces, commas or new lines.">
                        <textarea value={names} onChange={(e) => setNames(e.target.value)} rows={3} required className={inputClass} />
                    </Field>
                    <div className="flex flex-wrap gap-3">
                        <Field label="Multiplier" help="10 makes a win ten times as likely.">
                            <input
                                type="number"
                                min={0.01}
                                max={1000000}
                                step="any"
                                value={multiplier}
                                onChange={(e) => setMultiplier(Number(e.target.value))}
                                required
                                className={inputClass}
                            />
                        </Field>
                        <Field label="Note" help="Optional. Only staff see it.">
                            <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className={inputClass} />
                        </Field>
                    </div>
                    <Button
                        type="submit"
                        className="w-fit"
                        disabled={!players.length || players.length > 100 || !(multiplier > 0) || save.isPending}
                    >
                        {save.isPending ? "Saving…" : "Save players"}
                    </Button>
                </form>
                <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                    <ErrorBanner error={list.error ?? save.error ?? remove.error} />
                    {list.isPending ? (
                        <div className="flex flex-col gap-2" role="status" aria-label="Loading players">
                            {Array.from({ length: 4 }, (_, i) => (
                                <Skeleton key={i} className="h-9" />
                            ))}
                        </div>
                    ) : (
                        <Table headers={["Player", "Multiplier", "Note", ""]} empty={!list.data?.length} emptyText="Everyone has the normal odds.">
                            {list.data?.map((row) => (
                                <tr key={row.player}>
                                    <td>
                                        {row.username ?? row.player}
                                        <div className="font-mono text-xs text-muted-foreground">{row.player}</div>
                                    </td>
                                    <td className="tabular-nums">×{row.multiplier}</td>
                                    <td className="text-muted-foreground">{row.note}</td>
                                    <td className="text-right">
                                        <DeleteButton
                                            label="Back to normal odds"
                                            pending={remove.isPending}
                                            onDelete={() => remove.mutate(row.player)}
                                        />
                                    </td>
                                </tr>
                            ))}
                        </Table>
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
