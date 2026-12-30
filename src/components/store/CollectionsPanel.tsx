import { useMemo, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { assetUrl, cosmeticUnits, useAdminMutation, useCatalog, useCollections, type Collection } from "@/lib/store-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ErrorBanner, Field, Table } from "./shared";
import { ConfirmDelete, EmptyList, FormDialog, ListSkeleton, SearchBox, Toolbar, errorMessage, useStoreSearch } from "./kit";
import { plural } from "@/components/impact";

export function CollectionsPanel() {
    const collections = useCollections();
    const catalog = useCatalog();
    const units = useMemo(() => cosmeticUnits(catalog.data), [catalog.data]);
    const { env } = useSession();
    const [search, set] = useStoreSearch();
    // A collection to edit, or `null` for a new one.
    const [editing, setEditing] = useState<Collection | null | undefined>();

    const remove = useAdminMutation<number>((id) => ({
        method: "DELETE",
        path: `/collections/delete/${id}`,
    }));

    const members = (id: number) =>
        units.filter((unit) => unit.collection === id).length +
        (catalog.data?.bundles ?? []).filter((bundle) => bundle.collection === id).length;

    const q = (search.q ?? "").trim().toLowerCase();
    const shown = (collections.data?.collections ?? []).filter(
        (collection) => !q || `${collection.name} ${collection.description ?? ""}`.toLowerCase().includes(q),
    );

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <SearchBox value={search.q ?? ""} onChange={(next) => set({ q: next || undefined })} placeholder="Search collections" />
                <Button className="ml-auto" onClick={() => setEditing(null)}>
                    <Plus />
                    New collection
                </Button>
            </Toolbar>
            <p className="text-sm text-muted-foreground">
                Products shown together in the shop, and a way to aim a sale or coupon at all of them. Put a product in a
                collection from its details under Products.
            </p>
            <ErrorBanner error={collections.error} />
            {collections.isPending ? (
                <ListSkeleton />
            ) : !shown.length ? (
                <EmptyList filtered={Boolean(q)} noun="collections" onReset={() => set({ q: undefined })} />
            ) : (
                <Table headers={["", "Collection", "Description", "Products", ""]} empty={false}>
                    {shown.map((collection) => {
                        const image = assetUrl(env, collection.asset_id);
                        return (
                            <tr key={collection.id}>
                                <td className="w-16">
                                    <div className="size-12 overflow-hidden rounded-md bg-artwork">
                                        {image && <img src={image} alt="" loading="lazy" className="size-full object-cover" />}
                                    </div>
                                </td>
                                <td className="font-medium">{collection.name}</td>
                                <td className="max-w-xs truncate text-muted-foreground">{collection.description ?? "—"}</td>
                                <td className="tabular-nums text-muted-foreground">{members(collection.id)}</td>
                                <td>
                                    <div className="flex items-center justify-end gap-1">
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <Button
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    onClick={() => setEditing(collection)}
                                                    aria-label={`Edit ${collection.name}`}
                                                >
                                                    <Pencil />
                                                </Button>
                                            </TooltipTrigger>
                                            <TooltipContent>Edit</TooltipContent>
                                        </Tooltip>
                                        <ConfirmDelete
                                            title={`Delete the collection "${collection.name}"?`}
                                            description="Its products stay, just outside any collection."
                                            pending={remove.isPending}
                                            impact={{
                                                operation: "deleteCollection",
                                                key: collection.id,
                                                input: () => ({ id: collection.id }),
                                                counting: "Counting its products.",
                                                describe: (impact) => {
                                                    const products = impact.number("products");
                                                    if (products === undefined) return undefined;
                                                    return products === 0
                                                        ? "Nothing is in it."
                                                        : `Its ${plural(products, "product stays", "products stay")}, just outside any collection.`;
                                                },
                                            }}
                                            onConfirm={() =>
                                                remove.mutate(collection.id, {
                                                    onSuccess: () => toast.success(`Deleted ${collection.name}`),
                                                    onError: (error) => toast.error(errorMessage(error)),
                                                })
                                            }
                                        />
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </Table>
            )}
            {editing !== undefined && (
                <CollectionForm initial={editing ?? undefined} onClose={() => setEditing(undefined)} />
            )}
        </div>
    );
}

/** Creates a collection, or edits `initial`. Both endpoints take a form upload. */
function CollectionForm({ initial, onClose }: { initial?: Collection; onClose: () => void }) {
    const [name, setName] = useState(initial?.name ?? "");
    const [description, setDescription] = useState(initial?.description ?? "");
    const [cover, setCover] = useState<File | null>(null);
    const { env } = useSession();
    const [picked, setPicked] = useState<string>();
    const shown = picked ?? assetUrl(env, initial?.asset_id);

    const save = useAdminMutation<void>(() => {
        const form = new FormData();
        form.append("name", name);
        form.append("description", description);
        if (cover) form.append("file", cover, cover.name);
        return initial
            ? { method: "PUT", path: `/collections/edit/${initial.id}`, body: form }
            : { method: "POST", path: "/collections/create", body: form };
    });

    return (
        <FormDialog
            open
            onOpenChange={(next) => !next && onClose()}
            title={initial ? `Edit ${initial.name}` : "New collection"}
            submitLabel={initial ? "Save collection" : "Create collection"}
            pending={save.isPending}
            disabled={!name.trim()}
            error={save.error}
            onSubmit={() =>
                save.mutate(undefined, {
                    onSuccess: () => {
                        if (picked) URL.revokeObjectURL(picked);
                        toast.success(initial ? "Saved" : `Created ${name}`);
                        onClose();
                    },
                })
            }
        >
            <Field label="Name">
                <Input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Winter 2026" />
            </Field>
            <div className="flex items-end gap-3">
                <Field label="Image" help={initial ? "Leave empty to keep the current one" : "Optional"}>
                    <Input
                        type="file"
                        accept="image/*"
                        onChange={(event) => {
                            const file = event.target.files?.[0] ?? null;
                            setCover(file);
                            if (picked) URL.revokeObjectURL(picked);
                            setPicked(file ? URL.createObjectURL(file) : undefined);
                        }}
                    />
                </Field>
                {shown && <img src={shown} alt="Collection image" className="size-20 shrink-0 rounded-md bg-artwork object-cover" />}
            </div>
            <Field label="Description" help={initial ? "The backend keeps the old one when this is empty" : undefined}>
                <Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} />
            </Field>
        </FormDialog>
    );
}
