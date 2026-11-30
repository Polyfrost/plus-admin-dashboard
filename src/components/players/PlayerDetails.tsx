import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge, Table, Thumb } from "@/components/store/shared";
import {
    bonusName,
    cosmeticName,
    equippedRows,
    findCosmetic,
    formatRgb,
    formatTime,
    paletteSwatches,
    privacyLabel,
    type PlayerCatalog,
    type PlayerCosmetics,
} from "@/lib/players-api";

function Swatch({ color }: { color: number }) {
    return (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs">
            <span aria-hidden className="inline-block size-4 rounded border" style={{ backgroundColor: formatRgb(color) }} />
            {formatRgb(color)}
        </span>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-1 rounded-lg border bg-muted/30 px-4 py-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-sm">{children}</dd>
        </div>
    );
}

const Muted = ({ children }: { children: ReactNode }) => <span className="text-muted-foreground">{children}</span>;

function Count({ n }: { n: number }) {
    return <span className="text-xs text-muted-foreground tabular-nums">{n}</span>;
}

export function PlayerDetails({
    player,
    catalog,
    sets,
    refreshing,
    onRefresh,
}: {
    player: PlayerCosmetics;
    catalog: PlayerCatalog | undefined;
    sets: { id: number; name: string }[] | undefined;
    refreshing: boolean;
    onRefresh: () => void;
}) {
    const equipped = equippedRows(player.equipped, catalog);

    return (
        <div className="flex flex-col gap-4">
            <Card>
                <CardHeader>
                    <CardTitle className="flex flex-wrap items-center gap-2 text-xl">
                        {player.username ?? "Unknown name"}
                        {player.live ? <Badge tone="green">Online here</Badge> : <Badge>Offline here</Badge>}
                    </CardTitle>
                    <CardDescription className="font-mono text-xs select-all">{player.uuid}</CardDescription>
                    <CardAction>
                        <Button variant="outline" onClick={onRefresh} disabled={refreshing}>
                            <RefreshCw className={refreshing ? "animate-spin" : undefined} />
                            Refresh
                        </Button>
                    </CardAction>
                </CardHeader>
                <CardContent>
                    <dl className="grid gap-3 sm:grid-cols-3">
                        <Fact label="Particle color">
                            {player.particle_color == null ? <Muted>Not set</Muted> : <Swatch color={player.particle_color} />}
                        </Fact>
                        <Fact label="Duo emotes">{privacyLabel(player.shared_emote_privacy)}</Fact>
                        <Fact label="Pet interactions">
                            {player.pet_preferences.interactions ? "On" : "Off"}
                            <span className="block text-xs text-muted-foreground">
                                {player.pet_preferences.updated_at
                                    ? `Changed ${formatTime(player.pet_preferences.updated_at)}`
                                    : "Never changed"}
                            </span>
                        </Fact>
                    </dl>
                </CardContent>
            </Card>

            <Tabs defaultValue="equipped">
                <TabsList variant="line" className="w-full justify-start border-b">
                    <TabsTrigger value="equipped" className="flex-none">
                        Equipped <Count n={equipped.length} />
                    </TabsTrigger>
                    <TabsTrigger value="live" className="flex-none">
                        Right now
                    </TabsTrigger>
                    <TabsTrigger value="colors" className="flex-none">
                        Custom colors <Count n={player.colors.length} />
                    </TabsTrigger>
                    <TabsTrigger value="sets" className="flex-none">
                        Discovered sets <Count n={player.discoveries.length} />
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="equipped" className="pt-3">
                    <Table headers={["Slot", "Cosmetic", "Variant key"]} empty={equipped.length === 0} emptyText="Nothing equipped.">
                        {equipped.map((row) => (
                            <tr key={row.slot}>
                                <td className="text-muted-foreground">{row.label}</td>
                                <td>
                                    <div className="flex items-center gap-3">
                                        <Thumb cover={row.cosmetic?.cover_url} preview={row.cosmetic?.preview_url} />
                                        <div>
                                            {row.name}
                                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                #{row.cosmeticId}
                                                {row.cosmetic && !row.cosmetic.enabled && <Badge tone="amber">Hidden</Badge>}
                                                {!row.cosmetic && catalog && <Badge tone="red">Not in catalog</Badge>}
                                            </div>
                                        </div>
                                    </div>
                                </td>
                                <td>{row.variantKey ? <span className="font-mono text-xs">{row.variantKey}</span> : <Muted>None</Muted>}</td>
                            </tr>
                        ))}
                    </Table>
                </TabsContent>

                <TabsContent value="live" className="pt-3">
                    {player.live ? (
                        <dl className="grid gap-3 sm:grid-cols-2">
                            <Fact label="Active set bonuses">
                                {player.live.bonuses.length === 0 ? (
                                    <Muted>None</Muted>
                                ) : (
                                    <ul className="flex flex-col gap-0.5">
                                        {player.live.bonuses.map((bonus) => (
                                            <li key={bonus.id}>
                                                {bonusName(bonus.id, sets, player.discoveries)}
                                                <span className="ml-2 text-xs text-muted-foreground">
                                                    #{bonus.id}
                                                    {bonus.url ? "" : " · no effect file"}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </Fact>
                            <Fact label="Playing emote">
                                {player.live.active_emote_id == null ? (
                                    <Muted>None</Muted>
                                ) : (
                                    <>
                                        {cosmeticName(catalog, player.live.active_emote_id)}
                                        <span className="ml-2 text-xs text-muted-foreground">#{player.live.active_emote_id}</span>
                                    </>
                                )}
                            </Fact>
                        </dl>
                    ) : (
                        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                            Not connected to this server, so there's no live state. Active bonuses and emotes show while they're online here.
                        </p>
                    )}
                </TabsContent>

                <TabsContent value="colors" className="flex flex-col gap-3 pt-3">
                    <p className="text-sm text-muted-foreground">Cosmetics this player recolored. Slots with no saved color use the stock one.</p>
                    <Table headers={["Cosmetic", "Status", "Palette"]} empty={player.colors.length === 0} emptyText="No custom colors.">
                        {player.colors.map((entry) => {
                            const swatches = paletteSwatches(entry, findCosmetic(catalog, entry.cosmetic_id));
                            return (
                                <tr key={entry.cosmetic_id}>
                                    <td>
                                        {cosmeticName(catalog, entry.cosmetic_id)}
                                        <div className="text-xs text-muted-foreground">#{entry.cosmetic_id}</div>
                                    </td>
                                    <td>
                                        <div className="flex flex-wrap gap-1">
                                            {entry.active ? <Badge tone="green">In use</Badge> : <Badge>Saved, using stock</Badge>}
                                            {entry.aura_default && <Badge tone="blue">Default aura color</Badge>}
                                        </div>
                                    </td>
                                    <td>
                                        {swatches.length === 0 ? (
                                            <Muted>No colors saved</Muted>
                                        ) : (
                                            <ul className="flex flex-col gap-1">
                                                {swatches.map((swatch) => (
                                                    <li key={swatch.name} className="flex items-center gap-3">
                                                        <span className="w-24 truncate text-xs text-muted-foreground">{swatch.name}</span>
                                                        {swatch.color == null ? (
                                                            <span className="text-xs text-muted-foreground">stock</span>
                                                        ) : (
                                                            <Swatch color={swatch.color} />
                                                        )}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </Table>
                </TabsContent>

                <TabsContent value="sets" className="flex flex-col gap-3 pt-3">
                    <p className="text-sm text-muted-foreground">Sets this player completed, with what they wore when they found each one.</p>
                    <Table
                        headers={["Set", "Wearing", "Discovered", "Told the client"]}
                        empty={player.discoveries.length === 0}
                        emptyText="No sets discovered."
                    >
                        {player.discoveries.map((discovery) => (
                            <tr key={discovery.set_id}>
                                <td>
                                    {discovery.name}
                                    <div className="text-xs text-muted-foreground">#{discovery.set_id}</div>
                                </td>
                                <td className="max-w-sm text-muted-foreground">
                                    <ul className="flex flex-col gap-0.5">
                                        {discovery.cosmetic_ids.map((id) => (
                                            <li key={id} className="truncate">
                                                {cosmeticName(catalog, id)}
                                            </li>
                                        ))}
                                    </ul>
                                </td>
                                <td>{formatTime(discovery.discovered_at)}</td>
                                <td>{discovery.delivered_at ? formatTime(discovery.delivered_at) : <Badge tone="amber">Not yet</Badge>}</td>
                            </tr>
                        ))}
                    </Table>
                </TabsContent>
            </Tabs>
        </div>
    );
}
