import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { CheckCheck, RefreshCw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { cosmeticName, formatTime, type PlayerCatalog } from "@/lib/players-api";
import { useCatalog } from "@/lib/store-api";
import { useTrackedPlayers } from "@/lib/tracked-players";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge, DeleteButton, ErrorBanner, Field, Muted, PlayerLink, Table, inputClass } from "@/components/store/shared";

const SHOWN_EVENTS = 5;
const TOAST_ID = "tracked-players";

/** Announces new activity wherever the dashboard is open; returns how many players have some. */
export function useTrackedAlert(): number {
    const navigate = useNavigate();
    const fresh = useTrackedPlayers().rows.filter((row) => row.fresh.length > 0);
    const signature = fresh.map((row) => `${row.player.id}:${row.fresh[0].at}`).join();

    useEffect(() => {
        if (!signature) {
            toast.dismiss(TOAST_ID);
            return;
        }
        toast.info(`New activity from ${fresh.length} tracked player${fresh.length === 1 ? "" : "s"}`, {
            id: TOAST_ID,
            duration: 10_000,
            action: { label: "View", onClick: () => void navigate({ to: "/players", search: { tab: "tracking" } }) },
        });
    }, [signature]);

    return fresh.length;
}

export function TrackedPanel() {
    const { allowed, rows, checking, recheck, add, remove, markSeen } = useTrackedPlayers();
    const catalog = useCatalog().data as PlayerCatalog | undefined;
    const [input, setInput] = useState("");
    const [invalid, setInvalid] = useState<string[]>([]);

    if (!allowed) {
        return (
            <Alert>
                <TriangleAlert />
                <AlertDescription>Tracking reads player activity, so it needs the View players permission too.</AlertDescription>
            </Alert>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    const rejected = add(input);
                    setInvalid(rejected);
                    setInput(rejected.join(" "));
                }}
                className="flex max-w-xl items-end gap-2"
            >
                <Field label="Track Minecraft accounts">
                    <input
                        value={input}
                        onChange={(event) => setInput(event.target.value)}
                        placeholder="Usernames or UUIDs, separated by spaces or commas"
                        aria-invalid={invalid.length > 0}
                        className={inputClass}
                    />
                </Field>
                <Button type="submit" disabled={!input.trim()} className="h-9">
                    Track
                </Button>
            </form>
            {invalid.length > 0 && (
                <p role="alert" className="text-sm text-destructive">
                    Not a username or UUID: {invalid.join(", ")}
                </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                    Saved in this browser only. Checked when you open the dashboard, and again when you come back to it after 15 minutes.
                </p>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={markSeen} disabled={!rows.some((row) => row.fresh.length)}>
                        <CheckCheck />
                        Mark all seen
                    </Button>
                    <Button variant="outline" size="sm" onClick={recheck} disabled={checking || rows.length === 0}>
                        <RefreshCw className={cn(checking && "animate-spin")} />
                        {checking ? "Checking…" : "Check now"}
                    </Button>
                </div>
            </div>
            <Table headers={["Player", "Poly+", "Latest activity", ""]} empty={rows.length === 0} emptyText="You aren't tracking anyone yet.">
                {rows.map(({ player, check, fresh }) => (
                    <tr key={player.id}>
                        <td>
                            {player.uuid ? <PlayerLink player={{ uuid: player.uuid, username: player.name }} /> : player.name}
                            {check.dataUpdatedAt > 0 && (
                                <div className="text-xs text-muted-foreground">Checked {new Date(check.dataUpdatedAt).toLocaleTimeString()}</div>
                            )}
                        </td>
                        <td>
                            {!check.data ? (
                                <Muted>{check.isFetching ? "Checking…" : "Unknown"}</Muted>
                            ) : check.data.summary?.first_login_at || check.data.summary?.last_login_at ? (
                                <>
                                    <Badge tone="green">{check.data.summary.online ? "Online" : "Has logged in"}</Badge>
                                    <div className="mt-1 text-xs text-muted-foreground">Last seen {formatTime(check.data.summary.last_seen_at)}</div>
                                </>
                            ) : (
                                <Badge>Never logged in</Badge>
                            )}
                        </td>
                        <td className="whitespace-normal">
                            <ErrorBanner error={check.error} />
                            {check.data?.events.length === 0 && <Muted>Nothing yet</Muted>}
                            <ul className="flex flex-col gap-1">
                                {check.data?.events.slice(0, Math.max(SHOWN_EVENTS, fresh.length)).map((event, index) => (
                                    <li key={index}>
                                        {event.at > player.seenAt && (
                                            <>
                                                <Badge tone="blue">New</Badge>{" "}
                                            </>
                                        )}
                                        {event.text} {event.cosmeticId !== undefined && cosmeticName(catalog, event.cosmeticId)}
                                        <span className="ml-2 text-xs text-muted-foreground">{new Date(event.at).toLocaleString()}</span>
                                    </li>
                                ))}
                            </ul>
                        </td>
                        <td>
                            <div className="flex justify-end">
                                <DeleteButton label={`Stop tracking ${player.name}`} onDelete={() => remove(player.id)} pending={false} />
                            </div>
                        </td>
                    </tr>
                ))}
            </Table>
        </div>
    );
}
