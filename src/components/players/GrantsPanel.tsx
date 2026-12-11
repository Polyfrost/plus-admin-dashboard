import { useState } from "react";
import { Bell, Gift, Shirt, Undo2 } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { adminRequest } from "@/lib/store-api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, ErrorBanner, Field, PayloadPreview, Table, inputClass } from "@/components/store/shared";
import { CosmeticPicker, useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CountFailed, Counting, plural, useImpact } from "@/components/impact";

interface ResolvedPlayer {
    id: string;
    /** Absent for a UUID nobody has logged in with yet. */
    username?: string;
}

/** What one request did, kept for the session so the page shows its own history. */
interface Receipt {
    action: "Granted" | "Removed";
    players: ResolvedPlayer[];
    cosmetics: string[];
    /** Cosmetic ids the backend reports, groups expanded. */
    count: number;
    at: Date;
}

const MAX_PLAYERS = 500;
const MAX_COSMETICS = 100;

interface CosmeticGrants {
    id: number;
    name: string | null;
    grants: number;
}

const isCosmeticGrants = (value: unknown): value is CosmeticGrants =>
    !!value && typeof value === "object" && typeof (value as CosmeticGrants).id === "number" && typeof (value as CosmeticGrants).grants === "number";

export function GrantsPanel() {
    const session = useSession();
    const [players, setPlayers] = useState("");
    const [picked, setPicked] = useState<number[]>([]);
    const [receipts, setReceipts] = useState<Receipt[]>([]);
    const [confirming, setConfirming] = useState(false);
    // Grants go by variant id, and any variant stands for its whole group.
    const cosmetics = useCosmeticItems("first");
    const names = new Map(cosmetics.items.map((item) => [item.id, item.name]));

    const queries = [
        ...new Set(
            players
                .split(/[\s,]+/)
                .map((line) => line.trim())
                .filter(Boolean),
        ),
    ];

    const run = useMutation({
        mutationFn: async (action: Receipt["action"]) => {
            // Usernames go through the same lookup a single grant used.
            const resolved = await Promise.all(
                queries.map(
                    (query) =>
                        adminRequest(session, "GET", `/v1/admin/grants/player/${encodeURIComponent(query)}`) as Promise<ResolvedPlayer>,
                ),
            );
            const body = { players: resolved.map((player) => player.id), cosmetic_ids: picked };

            let count: number;
            if (action === "Granted") {
                const result = (await adminRequest(session, "POST", "/v1/admin/grants/bulk", body)) as { granted: number[] };
                count = result.granted.length * resolved.length;
            } else {
                const result = (await adminRequest(session, "POST", "/v1/admin/grants/revoke/bulk", body)) as {
                    removed: Record<string, number[]>;
                };
                count = Object.values(result.removed).flat().length;
            }

            const receipt: Receipt = {
                action,
                players: resolved,
                cosmetics: picked.map((id) => names.get(id) ?? `#${id}`),
                count,
                at: new Date(),
            };
            setReceipts((previous) => [receipt, ...previous]);
            return receipt;
        },
        onSuccess: (receipt) =>
            toast.success(
                `${receipt.action} ${receipt.cosmetics.length} cosmetic${receipt.cosmetics.length === 1 ? "" : "s"} ${
                    receipt.action === "Granted" ? "to" : "from"
                } ${receipt.players.length} player${receipt.players.length === 1 ? "" : "s"}`,
            ),
    });

    const impact = useImpact(
        "revokeAdminGrantBulk",
        [queries, picked],
        async () => {
            const resolved = await Promise.all(
                queries.map(
                    (query) =>
                        adminRequest(session, "GET", `/v1/admin/grants/player/${encodeURIComponent(query)}`) as Promise<ResolvedPlayer>,
                ),
            );
            return { body: { players: resolved.map((player) => player.id), cosmetic_ids: picked } };
        },
        confirming,
    );
    const owners = impact.number("players");
    const grants = impact.number("items");
    const alerts = impact.counts.alerts_admins === true;
    const perCosmetic = Array.isArray(impact.counts.per_cosmetic) ? impact.counts.per_cosmetic.filter(isCosmeticGrants) : undefined;

    const tooManyPlayers = queries.length > MAX_PLAYERS;
    const ready = queries.length > 0 && picked.length > 0 && !tooManyPlayers && picked.length <= MAX_COSMETICS && !run.isPending;

    return (
        <div className="flex flex-col gap-6">
            <Card>
                <CardHeader>
                    <CardTitle>Grant or remove cosmetics</CardTitle>
                    <CardDescription>
                        A grant is free and shows as Granted in analytics. Removing takes a cosmetic away whatever gave it, paid purchases
                        included, and unequips it. Online players see either straight away.
                    </CardDescription>
                </CardHeader>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        run.mutate("Granted");
                    }}
                    className="contents"
                >
                    <CardContent className="flex flex-col gap-4">
                        <div className="grid gap-4 md:grid-cols-2">
                            <Field
                                label={`Players (${queries.length})`}
                                help={
                                    tooManyPlayers ? (
                                        <span className="text-destructive">Up to {MAX_PLAYERS} at a time.</span>
                                    ) : (
                                        `UUIDs or Minecraft usernames, one per line, up to ${MAX_PLAYERS}.`
                                    )
                                }
                            >
                                <textarea
                                    value={players}
                                    onChange={(event) => setPlayers(event.target.value)}
                                    rows={8}
                                    placeholder={"Notch\njeb_"}
                                    aria-invalid={tooManyPlayers || undefined}
                                    className={`${inputClass} font-mono`}
                                />
                            </Field>
                            <div className="flex flex-col gap-1.5 text-sm">
                                <span className="font-medium">Cosmetics ({picked.length})</span>
                                <CosmeticPicker
                                    items={cosmetics.items}
                                    value={picked}
                                    onChange={setPicked}
                                    max={MAX_COSMETICS}
                                    description="Any variant stands for its whole group. Shift-click picks a range."
                                />
                                <span className="text-xs text-muted-foreground">Up to {MAX_COSMETICS}.</span>
                            </div>
                        </div>
                        <PayloadPreview
                            body={{ players: queries, cosmetic_ids: picked }}
                            target="the backend (usernames resolved to UUIDs first)"
                        />
                        <ErrorBanner error={cosmetics.error ?? run.error} />
                    </CardContent>
                    <CardFooter className="gap-2">
                        <Button type="submit" disabled={!ready}>
                            <Gift />
                            {run.isPending && run.variables === "Granted" ? "Granting…" : "Grant"}
                        </Button>
                        <Button type="button" variant="destructive" disabled={!ready} onClick={() => setConfirming(true)}>
                            <Undo2 />
                            {run.isPending && run.variables === "Removed" ? "Removing…" : "Remove"}
                        </Button>
                    </CardFooter>
                </form>
            </Card>

            <section className="flex flex-col gap-3" aria-labelledby="receipts-title">
                <div>
                    <h2 id="receipts-title" className="text-lg font-semibold tracking-tight">
                        This session
                    </h2>
                    <p className="text-sm text-muted-foreground">What you granted or removed here. Cleared when you leave the page.</p>
                </div>
                <Table headers={["Action", "Players", "Cosmetics", "Result", "When"]} empty={!receipts.length} emptyText="Nothing yet.">
                    {receipts.map((receipt, index) => (
                        <tr key={index}>
                            <td>
                                <Badge tone={receipt.action === "Granted" ? "green" : "red"}>{receipt.action}</Badge>
                            </td>
                            <td className="max-w-xs truncate" title={receipt.players.map((p) => p.username ?? p.id).join(", ")}>
                                {receipt.players.map((player) => player.username ?? player.id).join(", ")}
                            </td>
                            <td className="max-w-xs truncate" title={receipt.cosmetics.join(", ")}>
                                {receipt.cosmetics.join(", ")}
                            </td>
                            <td className="text-muted-foreground">
                                {receipt.count} ownership{receipt.count === 1 ? "" : "s"}
                            </td>
                            <td className="text-xs text-muted-foreground">{receipt.at.toLocaleTimeString()}</td>
                        </tr>
                    ))}
                </Table>
            </section>

            <ConfirmDialog
                open={confirming}
                onCancel={() => setConfirming(false)}
                title={`Remove ${plural(picked.length, "cosmetic", "cosmetics")} from ${plural(owners ?? queries.length, "player", "players")}?`}
                description={
                    impact.counting
                        ? "Checking how many players own them."
                        : grants !== undefined
                          ? `${plural(grants, "grant", "grants")} in all. Paid purchases are taken too, and anything equipped is unequipped.`
                          : "Paid purchases are taken too, and anything equipped is unequipped."
                }
                action="Remove"
                pending={impact.counting || impact.failed}
                footLeft={
                    alerts && (
                        <>
                            <Bell />
                            Admins get an alert
                        </>
                    )
                }
                onConfirm={() => {
                    setConfirming(false);
                    run.mutate("Removed");
                }}
            >
                {impact.counting ? (
                    <Counting label="Counting grants…" />
                ) : (
                    <div className="flex max-h-56 flex-col divide-y overflow-y-auto rounded-lg border">
                        {perCosmetic
                            ? perCosmetic.map((row) => (
                                  <div key={row.id} className="flex items-center gap-2 px-3 py-[7px] text-sm">
                                      <Shirt className="size-3.5 shrink-0" />
                                      <span className="grow truncate">{row.name ?? names.get(row.id) ?? `#${row.id}`}</span>
                                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{plural(row.grants, "grant", "grants")}</span>
                                  </div>
                              ))
                            : picked.map((id) => (
                                  <div key={id} className="flex items-center gap-2 px-3 py-[7px] text-sm">
                                      <Shirt className="size-3.5 shrink-0" />
                                      <span className="grow truncate">{names.get(id) ?? `#${id}`}</span>
                                  </div>
                              ))}
                    </div>
                )}
                {impact.failed && <CountFailed label="Couldn't count the grants." onRetry={impact.retry} />}
            </ConfirmDialog>
        </div>
    );
}
