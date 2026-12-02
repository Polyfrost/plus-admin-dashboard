import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { cosmeticUnits, useAdminMutation, useCatalog, useTags, type CosmeticUnit, type Tag } from "@/lib/store-api";
import { CosmeticPicker, useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge, ErrorBanner, Field, PayloadPreview, Table } from "./shared";
import { EmptyList, FilterSelect, FormDialog, ListSkeleton, SearchBox, Toolbar, useStoreSearch } from "./kit";

const TAG_TYPES = [
    { value: "custom", label: "Custom" },
    { value: "color", label: "Color" },
    { value: "category", label: "Category" },
] as const;

const typeLabel = (type: string) => TAG_TYPES.find((t) => t.value === type)?.label ?? type;

export function TagsPanel() {
    const tags = useTags();
    const catalog = useCatalog();
    const units = useMemo(() => cosmeticUnits(catalog.data), [catalog.data]);
    const [search, set] = useStoreSearch();
    const [creating, setCreating] = useState(false);
    const [editing, setEditing] = useState<Tag | null>(null);

    const tagged = (tag: Tag) => units.filter((unit) => unit.variants.some((v) => v.tag_ids.includes(tag.id)));
    const q = (search.q ?? "").trim().toLowerCase();
    const type = TAG_TYPES.find((t) => t.value === search.kind)?.value;
    const shown = (tags.data?.tags ?? []).filter(
        (tag) =>
            (!type || tag.tag_type === type) &&
            (!q || `${tag.name} ${tag.display_name ?? ""} ${tag.description ?? ""}`.toLowerCase().includes(q)),
    );

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <SearchBox value={search.q ?? ""} onChange={(next) => set({ q: next || undefined })} placeholder="Search tags" />
                <FilterSelect label="Type" value={type} onChange={(next) => set({ kind: next })} options={TAG_TYPES} all="Any type" />
                <Button className="ml-auto" onClick={() => setCreating(true)}>
                    <Plus />
                    New tag
                </Button>
            </Toolbar>
            <p className="text-sm text-muted-foreground">
                Filters in the in-game shop, and a way to aim a sale or coupon at a set of products. Tagging any variant tags its
                whole group.
            </p>
            <ErrorBanner error={tags.error ?? catalog.error} />
            {tags.isPending ? (
                <ListSkeleton />
            ) : !shown.length ? (
                <EmptyList filtered={Boolean(q || type)} noun="tags" onReset={() => set({ q: undefined, kind: undefined })} />
            ) : (
                <Table headers={["Tag", "Type", "Cosmetics", "PayNow", ""]} empty={false}>
                    {shown.map((tag) => (
                        <tr key={tag.id}>
                            <td>
                                <span className="font-medium">{tag.display_name ?? tag.name}</span>
                                <span className="ml-2 font-mono text-xs text-muted-foreground">{tag.name}</span>
                                {tag.description && (
                                    <div className="max-w-md truncate text-xs text-muted-foreground">{tag.description}</div>
                                )}
                            </td>
                            <td>
                                <Badge>{typeLabel(tag.tag_type)}</Badge>
                            </td>
                            <td className="tabular-nums text-muted-foreground">{tagged(tag).length}</td>
                            <td>
                                {tag.paynow_tag_id ? <Badge tone="green">Mirrored</Badge> : <Badge tone="amber">Not yet</Badge>}
                            </td>
                            <td className="text-right">
                                <Button variant="outline" size="sm" onClick={() => setEditing(tag)}>
                                    Edit cosmetics
                                    <span className="sr-only"> tagged {tag.display_name ?? tag.name}</span>
                                </Button>
                            </td>
                        </tr>
                    ))}
                </Table>
            )}
            {creating && <CreateTag onClose={() => setCreating(false)} />}
            {editing && <TagMembers tag={editing} units={units} tagged={tagged(editing)} onClose={() => setEditing(null)} />}
        </div>
    );
}

function TagMembers({
    tag,
    units,
    tagged,
    onClose,
}: {
    tag: Tag;
    units: CosmeticUnit[];
    tagged: CosmeticUnit[];
    onClose: () => void;
}) {
    const items = useCosmeticItems("key");
    const [initial] = useState(() => tagged.map((unit) => unit.key));
    const [selected, setSelected] = useState(initial);

    const added = units.filter((unit) => selected.includes(unit.key) && !initial.includes(unit.key));
    const removed = units.filter((unit) => !selected.includes(unit.key) && initial.includes(unit.key));

    const edit = (path: string) => (list: CosmeticUnit[]) => ({
        method: "POST",
        path,
        body: { tag_id: tag.id, cosmetic_ids: list.map((unit) => unit.first.id) },
    });
    const apply = useAdminMutation(edit("/tags/apply"));
    const remove = useAdminMutation(edit("/tags/remove"));

    // Two endpoints, one save: apply the new ones, then drop the old ones.
    const save = async () => {
        if (added.length) await apply.mutateAsync(added);
        if (removed.length) await remove.mutateAsync(removed);
        toast.success(`Updated ${tag.display_name ?? tag.name}`);
        onClose();
    };

    return (
        <FormDialog
            open
            onOpenChange={(next) => !next && onClose()}
            title={`Cosmetics tagged ${tag.display_name ?? tag.name}`}
            submitLabel={`Save (+${added.length} / −${removed.length})`}
            pending={apply.isPending || remove.isPending}
            disabled={!added.length && !removed.length}
            error={apply.error ?? remove.error}
            // The error shows in the dialog; nothing else to do with it.
            onSubmit={() => save().catch(() => {})}
        >
            <CosmeticPicker items={items.items} value={selected} onChange={setSelected} title="Tagged cosmetics" placeholder="Nothing tagged" />
        </FormDialog>
    );
}

function CreateTag({ onClose }: { onClose: () => void }) {
    const [name, setName] = useState("");
    const [displayName, setDisplayName] = useState("");
    const [description, setDescription] = useState("");
    const [type, setType] = useState<Tag["tag_type"]>("custom");

    const body = {
        name: name.trim(),
        display_name: displayName.trim() || null,
        description: description.trim() || null,
        tag_type: type,
    };
    const create = useAdminMutation<void>(() => ({ method: "POST", path: "/tags/create", body }));

    return (
        <FormDialog
            open
            onOpenChange={(next) => !next && onClose()}
            title="New tag"
            submitLabel="Create tag"
            pending={create.isPending}
            disabled={!name.trim()}
            error={create.error}
            onSubmit={() =>
                create.mutate(undefined, {
                    onSuccess: () => {
                        toast.success(`Created ${body.name}`);
                        onClose();
                    },
                })
            }
        >
            <div className="flex flex-wrap gap-3">
                <Field label="Name" help="The id the shop filters by">
                    <Input value={name} onChange={(event) => setName(event.target.value)} required placeholder="halloween" />
                </Field>
                <Field label="Display name">
                    <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Halloween" />
                </Field>
            </div>
            <Field label="Type">
                <Select value={type} onValueChange={(next) => setType(next as Tag["tag_type"])}>
                    <SelectTrigger className="w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {TAG_TYPES.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                                {option.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            <Field label="Description">
                <Input value={description} onChange={(event) => setDescription(event.target.value)} />
            </Field>
            <PayloadPreview body={body} />
        </FormDialog>
    );
}
