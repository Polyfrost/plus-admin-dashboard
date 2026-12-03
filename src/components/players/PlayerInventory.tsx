import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus, Undo2 } from "lucide-react";
import { toast } from "sonner";
import {
    cosmeticName,
    formatTime,
    ownedNames,
    ownedVariantName as variantName,
    usePlayerPage,
    type OwnedItem,
    type OwnedVariant,
    type PlayerCatalog,
    type PlayerInventory,
} from "@/lib/players-api";
import { useAdminMutation, useCatalog } from "@/lib/store-api";
import { useRequiredMe } from "@/lib/session";
import { Perm, has } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CosmeticPicker, useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { Badge, Block, ErrorBanner, IconAction, Muted, Pager, Table, Thumb } from "@/components/store/shared";
import { FormDialog, errorMessage } from "@/components/store/kit";

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

const first = (item: OwnedItem): OwnedVariant => (item.kind === "group" ? item.variants[0] : item);
const itemName = (item: OwnedItem) => (item.kind === "group" ? item.name : variantName(item));
/** The cosmetics page's key for the item: `g12` or `c34`. */
const itemKey = (item: OwnedItem) => (item.kind === "group" ? `g${item.group_id}` : `c${item.cosmetic_id}`);

function Acquired({ variant }: { variant: OwnedVariant }) {
    return (
        <div className="text-xs text-muted-foreground">
            {label(variant.acquired_via)} · {formatTime(variant.acquired_at)}
            {variant.transaction_id != null && ` · order #${variant.transaction_id}`}
            {variant.expires_at && (
                <span className="ml-1">
                    <Badge tone="amber">Until {formatTime(variant.expires_at)}</Badge>
                </span>
            )}
        </div>
    );
}

export function PlayerInventoryTab({ uuid, showEquipped }: { uuid: string; showEquipped: boolean }) {
    const inventory = usePlayerPage<OwnedItem, PlayerInventory>(uuid, "inventory", 25);
    const catalog = useCatalog();
    const { permissions } = useRequiredMe();
    const canManage = has(permissions, Perm.MANAGE_PLAYERS);
    const canOpen = has(permissions, Perm.MANAGE_COSMETICS);
    const [granting, setGranting] = useState(false);
    const [revoking, setRevoking] = useState<OwnedItem | null>(null);
    const revoke = useAdminMutation<number>(
        (cosmetic_id) => ({ method: "POST", path: "/v1/admin/grants/revoke", body: { player: uuid, cosmetic_id } }),
        ["players"],
    );

    if (inventory.isPending) return <Skeleton className="h-64" />;
    if (!inventory.data) return <ErrorBanner error={inventory.error} />;
    const { items, equipped, outfits } = inventory.data;

    // Items on other pages fall back to the catalog.
    const names = ownedNames(items);
    const nameOf = (id: number) => names.get(id) ?? cosmeticName(catalog.data as PlayerCatalog | undefined, id);
    const slots = (record: Record<string, number>) =>
        Object.entries(record).sort(([a], [b]) => a.localeCompare(b));

    return (
        <>
            <Block title="Owned" count={inventory.data.total_items}>
                {canManage && (
                    <div>
                        <Button size="sm" variant="outline" onClick={() => setGranting(true)}>
                            <Plus />
                            Grant cosmetics
                        </Button>
                    </div>
                )}
                <Table
                    headers={["Item", "Type", "Variants owned", ...(canManage ? [""] : [])]}
                    empty={items.length === 0}
                    emptyText="Owns nothing."
                >
                    {items.map((item) => (
                        <tr key={itemKey(item)}>
                            <td>
                                <div className="flex items-center gap-3">
                                    <Thumb cover={first(item).cover_url} preview={first(item).preview_url} />
                                    <div>
                                        {canOpen ? (
                                            <Link
                                                to="/cosmetics"
                                                search={{ open: itemKey(item), status: "all" }}
                                                className="text-primary hover:underline"
                                            >
                                                {itemName(item)}
                                            </Link>
                                        ) : (
                                            itemName(item)
                                        )}
                                        <div className="text-xs text-muted-foreground">
                                            {item.kind === "group" ? `Group #${item.group_id}` : `#${item.cosmetic_id}`}
                                        </div>
                                    </div>
                                </div>
                            </td>
                            <td>{label(item.type)}</td>
                            <td>
                                {item.kind === "group" ? (
                                    <ul className="flex flex-col gap-1.5">
                                        {item.variants.map((variant) => (
                                            <li key={variant.cosmetic_id} className="flex items-center gap-2">
                                                <Thumb cover={variant.cover_url} preview={variant.preview_url} className="size-8" />
                                                <div>
                                                    {variantName(variant)}{" "}
                                                    <span className="text-xs text-muted-foreground">#{variant.cosmetic_id}</span>
                                                    <Acquired variant={variant} />
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <>
                                        <Muted>Standalone</Muted>
                                        <Acquired variant={item} />
                                    </>
                                )}
                            </td>
                            {canManage && (
                                <td className="text-right">
                                    <IconAction label="Revoke" danger disabled={revoke.isPending} onClick={() => setRevoking(item)}>
                                        <Undo2 />
                                    </IconAction>
                                </td>
                            )}
                        </tr>
                    ))}
                </Table>
                <Pager
                    page={inventory.page}
                    totalPages={inventory.data.total_pages}
                    totalItems={inventory.data.total_items}
                    onChange={inventory.setPage}
                />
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

            <ConfirmDialog
                open={revoking !== null}
                onCancel={() => setRevoking(null)}
                title={`Revoke ${revoking ? itemName(revoking) : ""}?`}
                description="Takes it away whatever granted it, paid purchases included, and unequips it. A group loses every variant."
                action="Revoke"
                onConfirm={() => {
                    if (!revoking) return;
                    const item = revoking;
                    setRevoking(null);
                    revoke.mutate(first(item).cosmetic_id, {
                        onSuccess: () => toast.success(`Revoked ${itemName(item)}`),
                        onError: (error) => toast.error(`Couldn't revoke: ${errorMessage(error)}`),
                    });
                }}
            />
            {granting && <GrantDialog uuid={uuid} onClose={() => setGranting(false)} />}
        </>
    );
}

function GrantDialog({ uuid, onClose }: { uuid: string; onClose: () => void }) {
    const [picked, setPicked] = useState<number[]>([]);
    const cosmetics = useCosmeticItems("first");
    const grant = useAdminMutation<number[]>(
        (cosmetic_ids) => ({ method: "POST", path: "/v1/admin/grants/bulk", body: { players: [uuid], cosmetic_ids } }),
        ["players"],
    );
    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title="Grant cosmetics"
            description="Owned for good. Anything they already own stays as it is."
            submitLabel="Grant"
            pending={grant.isPending}
            disabled={picked.length === 0}
            error={grant.error ?? cosmetics.error}
            onSubmit={() =>
                grant.mutate(picked, {
                    onSuccess: () => {
                        toast.success("Granted");
                        onClose();
                    },
                })
            }
        >
            <CosmeticPicker
                items={cosmetics.items}
                value={picked}
                onChange={setPicked}
                max={100}
                description="Any variant stands for its whole group."
            />
        </FormDialog>
    );
}
