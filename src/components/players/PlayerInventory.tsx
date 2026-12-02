import {
    formatTime,
    ownedNames,
    ownedVariantName as variantName,
    usePlayerResource,
    type OwnedVariant,
    type PlayerInventory,
} from "@/lib/players-api";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge, Block, ErrorBanner, Muted, Table } from "@/components/store/shared";

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

function Acquired({ variant }: { variant: OwnedVariant }) {
    return (
        <div className="text-xs text-muted-foreground">
            {label(variant.acquired_via)} · {formatTime(variant.acquired_at)}
            {variant.transaction_id != null && ` · order #${variant.transaction_id}`}
            {variant.expires_at && (
                <span className="ml-1">
                    <Badge tone="amber">Rental until {formatTime(variant.expires_at)}</Badge>
                </span>
            )}
        </div>
    );
}

export function PlayerInventoryTab({ uuid, showEquipped }: { uuid: string; showEquipped: boolean }) {
    const inventory = usePlayerResource<PlayerInventory>(uuid, "inventory");

    if (inventory.isPending) return <Skeleton className="h-64" />;
    if (!inventory.data) return <ErrorBanner error={inventory.error} />;
    const { items, equipped, outfits } = inventory.data;

    const names = ownedNames(items);
    const nameOf = (id: number) => names.get(id) ?? `Cosmetic #${id}`;
    const slots = (record: Record<string, number>) =>
        Object.entries(record).sort(([a], [b]) => a.localeCompare(b));

    return (
        <>
            <Block title="Owned" count={items.length}>
                <Table headers={["Item", "Type", "Variants owned"]} empty={items.length === 0} emptyText="Owns nothing.">
                    {items.map((item) =>
                        item.kind === "group" ? (
                            <tr key={`g${item.group_id}`}>
                                <td>
                                    {item.name}
                                    <div className="text-xs text-muted-foreground">Group #{item.group_id}</div>
                                </td>
                                <td>{label(item.type)}</td>
                                <td>
                                    <ul className="flex flex-col gap-1.5">
                                        {item.variants.map((variant) => (
                                            <li key={variant.cosmetic_id}>
                                                {variantName(variant)} <span className="text-xs text-muted-foreground">#{variant.cosmetic_id}</span>
                                                <Acquired variant={variant} />
                                            </li>
                                        ))}
                                    </ul>
                                </td>
                            </tr>
                        ) : (
                            <tr key={`c${item.cosmetic_id}`}>
                                <td>
                                    {variantName(item)}
                                    <div className="text-xs text-muted-foreground">#{item.cosmetic_id}</div>
                                </td>
                                <td>{label(item.type)}</td>
                                <td>
                                    <Muted>Standalone</Muted>
                                    <Acquired variant={item} />
                                </td>
                            </tr>
                        ),
                    )}
                </Table>
            </Block>

            {showEquipped && (
                <Block title="Equipped">
                    <Table headers={["Slot", "Cosmetic"]} empty={Object.keys(equipped).length === 0} emptyText="Nothing equipped.">
                        {slots(equipped).map(([slot, id]) => (
                            <tr key={slot}>
                                <td className="text-muted-foreground">{label(slot)}</td>
                                <td>{nameOf(id)}</td>
                            </tr>
                        ))}
                    </Table>
                </Block>
            )}

            <Block title="Outfits" count={outfits.length}>
                <Table headers={["Outfit", "Cosmetics", "Updated"]} empty={outfits.length === 0} emptyText="No outfits.">
                    {outfits.map((outfit) => (
                        <tr key={outfit.id}>
                            <td>
                                {outfit.name}
                                <div className="mt-1 flex flex-wrap gap-1">
                                    {outfit.active && <Badge tone="green">Wearing</Badge>}
                                    {outfit.favorite && <Badge tone="blue">Favorite</Badge>}
                                    {outfit.blank && <Badge>Blank</Badge>}
                                </div>
                            </td>
                            <td>
                                {Object.keys(outfit.cosmetics).length === 0 ? (
                                    <Muted>Empty</Muted>
                                ) : (
                                    <ul className="flex flex-col gap-0.5">
                                        {slots(outfit.cosmetics).map(([slot, id]) => (
                                            <li key={slot}>
                                                <span className="text-xs text-muted-foreground">{label(slot)}:</span> {nameOf(id)}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </td>
                            <td>{formatTime(outfit.updated_at)}</td>
                        </tr>
                    ))}
                </Table>
            </Block>
        </>
    );
}
