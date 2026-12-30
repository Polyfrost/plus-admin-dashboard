import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ExternalLink, ImageUp, Plus, RefreshCw, Save, Store, Trash2, TriangleAlert, Upload, Users, X } from "lucide-react";
import { toast } from "sonner";
import { LINK_PROVIDERS, LINK_PROVIDER_LABELS, formatPrice, useAdminMutation, type CatalogCosmetic, type CosmeticUnit, type LinkReward } from "@/lib/store-api";
import {
    buildCreateForm,
    buildReplaceForm,
    buildVariantUpdate,
    heightInput,
    heightRangeUpdate,
    needsVariantKey,
    parseUploadOutcome,
    reorderVariants,
    sharedAssetVariants,
    skipsPlayer,
    validateSlots,
    variantKeyProblems,
    type HeightInput,
    type NamedBlob,
    type UploadOutcome,
} from "@/lib/cosmetics-api";
import { isAnimated, kindLabel } from "@/lib/cosmetics";
import { Perm, has } from "@/lib/permissions";
import { useRequiredMe } from "@/lib/session";
import { cn } from "@/lib/utils";
import { CosmeticPreview } from "@/components/CosmeticPreview";
import { makeRenders, useAutoCover, type PreviewView } from "@/components/preview/autoCover";
import { useCoverMaker, useCoverUpload, variantCoverRequest } from "@/components/preview/coverMaker";
import { CUSTOM, defaultPreset, presetById } from "@/components/preview/presets";
import { OutcomeNotes, ProblemBanner } from "@/components/IssueList";
import { Badge, CheckList, ErrorBanner, Field, OptionSelect, Toggle, inputClass } from "@/components/store/shared";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AuditHistory, useCanSeeHistory } from "@/components/audit/History";
import { CosmeticCatalog } from "@/components/analytics/catalog-section";
import { CosmeticOwners } from "@/components/players/PlayerList";
import { CountFailed, Counting, formatCount, plural, useImpact } from "@/components/impact";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    Advanced,
    AutoCoverPicker,
    BundleNotes,
    CoverPicker,
    FilePicker,
    FramePicker,
    NOTHING,
    PresetPicker,
    ProblemList,
    SKIN_MODELS,
    SkipPlayerToggle,
    VariantKeyField,
    adoptCover,
    groupSlots,
    keySuggestions,
    prepareChecked,
    previewSlot,
    reportInvalid,
    reportKeys,
    reportProblems,
    slotItems,
    useBundleReport,
    useCreateCosmetic,
    variantLabel,
    type Picked,
} from "./upload";

const variantTitle = (variant: CatalogCosmetic) => variant.variant_name ?? variant.name ?? `#${variant.id}`;

/** One cosmetic, in a wide side sheet so the grid stays in view. */
export function CosmeticEditorSheet({ unit, onClose }: { unit: CosmeticUnit | undefined; onClose: () => void }) {
    return (
        <Sheet open={!!unit} onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-4xl">
                {unit && <Editor key={unit.key} unit={unit} onClose={onClose} />}
            </SheetContent>
        </Sheet>
    );
}

function Editor({ unit, onClose }: { unit: CosmeticUnit; onClose: () => void }) {
    const [variantId, setVariantId] = useState(unit.first.id);
    const variant = unit.variants.find((v) => v.id === variantId) ?? unit.first;
    const grouped = unit.group_id !== null;
    const multi = unit.variants.length > 1;
    const hiddenNameplate = unit.type === "nameplate" && !unit.enabled;
    const canHistory = useCanSeeHistory();
    const { permissions } = useRequiredMe();
    const canAnalytics = has(permissions, Perm.VIEW_ANALYTICS);
    const canOwners = has(permissions, Perm.VIEW_PLAYERS);

    return (
        <>
            <SheetHeader className="gap-2 border-b">
                <div className="flex flex-wrap items-center gap-2 pr-8">
                    <SheetTitle className="text-xl">{unit.name}</SheetTitle>
                    <Badge>{kindLabel(unit.type)}</Badge>
                    {isAnimated(unit) && <Badge tone="blue">Animated</Badge>}
                    <Badge tone={unit.enabled ? "green" : "amber"}>{unit.enabled ? "Enabled" : hiddenNameplate ? "Hidden" : "Disabled"}</Badge>
                    <Badge tone={unit.store_product_id ? "blue" : "gray"}>{unit.store_product_id ? formatPrice(unit.base_price) : "Not sold"}</Badge>
                </div>
                <SheetDescription>
                    #{unit.first.id}
                    {multi && ` · ${unit.variants.length} variants`} · owned {unit.purchase_count} times
                </SheetDescription>
                <StoreLinks unit={unit} />
            </SheetHeader>

            <Tabs defaultValue="preview" className="gap-4 p-4">
                <TabsList className="w-full justify-start overflow-x-auto overflow-y-hidden">
                    <TabsTrigger value="preview">Preview & cover</TabsTrigger>
                    <TabsTrigger value="details">Details</TabsTrigger>
                    <TabsTrigger value="variants">{grouped ? `Variants (${unit.variants.length})` : "File & slots"}</TabsTrigger>
                    {canAnalytics && <TabsTrigger value="analytics">Analytics</TabsTrigger>}
                    {canOwners && <TabsTrigger value="owners">Owners</TabsTrigger>}
                    {canHistory && <TabsTrigger value="history">History</TabsTrigger>}
                    <TabsTrigger value="danger" className="text-destructive data-active:text-destructive dark:text-destructive dark:data-active:text-destructive">
                        <TriangleAlert />
                        Danger zone
                    </TabsTrigger>
                </TabsList>

                {hiddenNameplate && (
                    <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
                        This nameplate is hidden, so players can't find it. Anyone who already owns it can still equip it.
                    </p>
                )}

                <TabsContent value="preview" className="flex flex-col gap-4">
                    {multi && <VariantSwitcher unit={unit} value={variant.id} onChange={setVariantId} />}
                    <PreviewTab key={variant.id} unit={unit} variant={variant} />
                </TabsContent>
                <TabsContent value="details">
                    <DetailsForm unit={unit} />
                </TabsContent>
                <TabsContent value="variants" className="flex flex-col gap-6">
                    <Visibility unit={unit} />
                    {grouped ? (
                        <VariantList unit={unit} value={variant.id} onChange={setVariantId} />
                    ) : (
                        <p className="text-xs text-muted-foreground">
                            This cosmetic has no variants. Variants can only be added to a cosmetic made with them in New cosmetic.
                        </p>
                    )}
                    <VariantForm key={variant.id} variant={variant} siblings={unit.variants} grouped={grouped} />
                </TabsContent>
                {canAnalytics && (
                    <TabsContent value="analytics">
                        <CosmeticCatalog cosmeticId={unit.first.id} />
                    </TabsContent>
                )}
                {canOwners && (
                    <TabsContent value="owners">
                        <CosmeticOwners cosmeticId={unit.first.id} />
                    </TabsContent>
                )}
                {canHistory && (
                    <TabsContent value="history">
                        <AuditHistory kind="cosmetic" id={unit.first.id} also={unit.variants.map((v) => v.id)} extra={unit.group_id !== null ? [`cosmetic_group:${unit.group_id}`] : []} name={unit.name} />
                    </TabsContent>
                )}
                <TabsContent value="danger">
                    <DangerZone unit={unit} variant={variant} onDeleted={onClose} />
                </TabsContent>
            </Tabs>
        </>
    );
}

/** Deep links into Store → Products, for admins who can manage it. */
function StoreLinks({ unit }: { unit: CosmeticUnit }) {
    if (!has(useRequiredMe().permissions, Perm.MANAGE_STORE)) {
        return <p className="text-xs text-muted-foreground">Price, collection and listing live in Store → Products.</p>;
    }
    if (!unit.store_product_id) {
        return (
            <div className="flex flex-wrap items-center gap-2">
                <Button asChild variant="outline" size="sm">
                    <Link to="/store" search={{ tab: "products", status: "unsold", q: unit.name, product: unit.key }}>
                        <Store />
                        Set up in store
                    </Link>
                </Button>
                <span className="text-xs text-muted-foreground">Not for sale yet. Price it in Store → Products.</span>
            </div>
        );
    }
    return (
        <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
                <Link to="/store" search={{ tab: "products", product: unit.key }}>
                    <ExternalLink />
                    Product settings
                </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
                <Link to="/store" search={{ tab: "products", product: unit.key, section: "listing" }}>
                    <Store />
                    Store listing
                </Link>
            </Button>
        </div>
    );
}

/** Enabling just happens; disabling asks first. Grouped cosmetics only switch as a whole. */
function Visibility({ unit }: { unit: CosmeticUnit }) {
    const [confirming, setConfirming] = useState(false);
    const mutation = useAdminMutation<boolean>((enabled) => ({
        method: "POST",
        path: "/cosmetics/manage/update",
        body: { cosmetic_id: unit.first.id, enabled },
    }));
    const apply = (enabled: boolean) =>
        mutation.mutate(enabled, { onSuccess: () => toast.success(`${unit.name} ${enabled ? "enabled" : "disabled"}`) });
    const multi = unit.variants.length > 1;
    const impact = useImpact("updateCosmetic", unit.first.id, () => ({ body: { cosmetic_id: unit.first.id, enabled: false } }), confirming);
    const owners = impact.number("owners");
    const keeps = unit.type === "nameplate" ? "Anyone who already owns it can still equip it." : "Owners keep it.";
    return (
        <div className="flex flex-col gap-2 rounded-xl border p-4">
            <Toggle
                label={
                    <span className="flex items-center gap-2 font-medium">
                        Shown to players
                        <Badge tone={unit.enabled ? "green" : "amber"}>{unit.enabled ? "Enabled" : "Disabled"}</Badge>
                    </span>
                }
                checked={unit.enabled}
                onChange={(next) => !mutation.isPending && (next ? apply(true) : setConfirming(true))}
                description={
                    <>
                        {unit.enabled ? "In the store and the client" : "Hidden from the store and the client"}
                        {multi ? ", for every variant at once. Variants can't be switched off one by one; delete one under Danger zone." : "."} Owners keep
                        it either way.
                    </>
                }
            />
            <ErrorBanner error={mutation.error} />
            <ConfirmDialog
                open={confirming}
                onCancel={() => setConfirming(false)}
                onConfirm={() => apply(false)}
                title={`Disable ${unit.name}?`}
                description={`${multi ? "Every variant leaves" : "It leaves"} the store and the client. ${
                    impact.counting
                        ? "Counting owners."
                        : owners === undefined
                          ? keeps
                          : owners === 0
                            ? "Nobody owns it yet."
                            : `${plural(owners, "player owns", "players own")} it. ${keeps}`
                } You can enable it again any time.`}
                action="Disable"
                pending={impact.counting || impact.failed}
            >
                {impact.failed && <CountFailed label="Couldn't count owners." onRetry={impact.retry} />}
            </ConfirmDialog>
        </div>
    );
}

/** Variant chips with their covers; picks the variant the preview and variant tabs act on. */
function VariantSwitcher({ unit, value, onChange }: { unit: CosmeticUnit; value: number; onChange: (id: number) => void }) {
    return (
        <div role="radiogroup" aria-label="Variant" className="flex gap-2 overflow-x-auto pb-1">
            {unit.variants.map((v) => (
                <button
                    key={v.id}
                    type="button"
                    role="radio"
                    aria-checked={v.id === value}
                    onClick={() => onChange(v.id)}
                    className={cn(
                        "flex shrink-0 items-center gap-2 rounded-lg border p-1 pr-3 text-sm transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                        v.id === value ? "border-primary bg-primary/10" : "hover:border-foreground/40",
                    )}
                >
                    <span className="size-8 overflow-hidden rounded bg-artwork">
                        {v.cover_url && <img src={v.cover_url} alt="" className="size-full object-contain" />}
                    </span>
                    {variantTitle(v)}
                    {v.model_variant && <span className="text-xs text-muted-foreground">{v.model_variant}</span>}
                    {v.variant_key && <span className="font-mono text-xs text-muted-foreground">{v.variant_key}</span>}
                </button>
            ))}
        </div>
    );
}

function PreviewTab({ unit, variant }: { unit: CosmeticUnit; variant: CatalogCosmetic }) {
    const [coverSeconds, setCoverSeconds] = useState<number | null>(null);
    const [skipPicked, setSkipPicked] = useState<boolean | null>(null);
    const skipPlayer = skipsPlayer(unit.type, skipPicked);
    const [colorways, setColorways] = useState<string[]>([]);
    const [captured, setCaptured] = useState<File | null>(null);
    const [captureProblems, setCaptureProblems] = useState<string[]>([]);
    const timed = unit.type !== "nameplate";
    const key = variant.variant_key ?? null;
    const [presetPicked, setPreset] = useState<string | null>(null);
    const preset = presetPicked ?? defaultPreset(unit.type, variant.slots?.[0]);
    const makeCover = useCoverMaker();
    const [remake, setRemake] = useState<"cover" | "animation" | Error | null>(null);
    const busy = typeof remake === "string";
    const render = (what: "cover" | "animation", view?: PreviewView) => {
        setRemake(what);
        const options = { preset, view, seconds: timed ? coverSeconds : null, skipPlayer };
        makeCover(variant, { ...options, parts: what === "animation" ? "preview" : "both" }).then(
            ({ animated }) => {
                setRemake(null);
                if (what === "cover") toast.success(animated ? "Cover and animated preview uploaded" : "Cover uploaded. Nothing in it moves, so it has no animated preview.");
                else if (animated) toast.success("Animated preview uploaded");
                else toast.info("Nothing in it moves, so it has no animated preview");
            },
            (error: Error) => setRemake(error),
        );
    };

    return (
        <div className="grid gap-6 md:grid-cols-[1fr_15rem]">
            <div className="flex flex-col gap-2">
                <CosmeticPreview
                    source={variant.url}
                    type={unit.type}
                    bodySlot={variant.slots?.[0] ?? previewSlot(unit.type)}
                    className="mx-auto aspect-square w-full max-w-xl"
                    preset={preset}
                    frozenAt={timed ? coverSeconds : null}
                    skipPlayer={skipPlayer}
                    variantKey={unit.type === "nameplate" ? key : null}
                    colorway={key && colorways.includes(key) ? key : undefined}
                    coverUrl={variant.cover_url}
                    onInfo={(info) => setColorways(info.colorways ?? [])}
                    onCoverBlob={(blob) => void adoptCover(blob, setCaptured).then(setCaptureProblems)}
                    onAnimate={(view) => render("animation", view)}
                    animating={busy}
                />
                {captureProblems.length > 0 && <ProblemList problems={captureProblems} />}
            </div>
            <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-2 md:grid-cols-1">
                    <Figure caption="Store cover" src={variant.cover_url} empty="No cover yet" />
                    <Figure caption="Animated preview" src={variant.preview_url} empty="None yet" />
                </div>
                {remake instanceof Error && <ProblemBanner error={remake} />}
                <PresetPicker type={unit.type} slot={variant.slots?.[0]} value={preset} onChange={setPreset} />
                {preset !== CUSTOM && (
                    <Button variant="outline" onClick={() => render("cover")} disabled={busy}>
                        <RefreshCw className={cn(remake === "cover" && "animate-spin")} />
                        {remake === "cover" ? "Rendering…" : timed ? `Regenerate: ${presetById(preset).label}` : "Regenerate cover"}
                    </Button>
                )}
                <p className="text-xs text-muted-foreground">
                    {timed
                        ? "Regenerate frames both the cover and the animated preview for you. To use your own angle, move the camera, then press Save as cover and Render animation under the preview."
                        : "Regenerate makes both the cover and the animated preview. To use the frame you see, press Save as cover under the preview."}
                </p>
                {timed && (
                    <Advanced summary="Cover options">
                        <SkipPlayerToggle type={unit.type} value={skipPlayer} onChange={setSkipPicked} />
                        <FramePicker value={coverSeconds} onChange={setCoverSeconds} />
                    </Advanced>
                )}
                <CoverUpload cosmeticId={variant.id} hasPreview={variant.preview_url !== null} cover={captured} onCoverChange={setCaptured} />
            </div>
        </div>
    );
}

function Figure({ caption, src, empty }: { caption: string; src: string | null; empty: string }) {
    return (
        <figure className="flex flex-col gap-1">
            {/* Opaque, so a transparent animated preview is never drawn over anything. */}
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border dark bg-muted text-xs text-muted-foreground">
                {src ? <img src={src} alt={caption} className="size-full object-contain" /> : empty}
            </div>
            <figcaption className="text-xs text-muted-foreground">{caption}</figcaption>
        </figure>
    );
}

function CoverUpload({
    cosmeticId,
    hasPreview,
    cover,
    onCoverChange,
}: {
    cosmeticId: number;
    hasPreview: boolean;
    cover: File | null;
    onCoverChange: (file: File | null) => void;
}) {
    const [clearPreview, setClearPreview] = useState(false);
    const upload = useCoverUpload();

    return (
        <fieldset className="flex flex-col gap-2 border-t pt-3">
            <legend className="sr-only">Your own cover</legend>
            <span className="text-sm font-medium">Your own cover</span>
            <CoverPicker file={cover} onChange={onCoverChange} />
            {hasPreview && <Toggle label="Also remove the animated preview" checked={clearPreview} onChange={setClearPreview} />}
            <ProblemBanner error={upload.error} />
            <Button
                variant="outline"
                className="w-fit"
                onClick={() =>
                    cover &&
                    upload.mutate(
                        { id: cosmeticId, file: cover, clearPreview },
                        {
                            onSuccess: () => {
                                onCoverChange(null);
                                toast.success("Cover uploaded");
                            },
                        },
                    )
                }
                disabled={!cover || upload.isPending}
            >
                <ImageUp />
                {upload.isPending ? "Uploading…" : "Upload cover"}
            </Button>
        </fieldset>
    );
}

const UNLOCK_LINK_OPTIONS = [
    { value: "", label: "Nothing, sold or granted only" },
    { value: "any", label: "Any account" },
    ...LINK_PROVIDERS.map((provider) => ({ value: provider, label: LINK_PROVIDER_LABELS[provider] })),
] as const;

/** Group-wide fields; price, collection and listing live in Store → Products. */
function DetailsForm({ unit }: { unit: CosmeticUnit }) {
    const [name, setName] = useState(unit.name);
    const [description, setDescription] = useState(unit.description ?? "");
    const savedUnlock: LinkReward | "" = unit.unlock_any_link ? "any" : (unit.unlock_link ?? "");
    const [unlockLink, setUnlockLink] = useState<LinkReward | "">(savedUnlock);
    const [height, setHeight] = useState(heightInput(unit.height_range));
    const body = {
        cosmetic_id: unit.first.id,
        ...(name !== unit.name && { name }),
        ...(description !== (unit.description ?? "") && { description: description.trim() || null }),
        ...(unlockLink !== savedUnlock && {
            unlock_link: unlockLink === "any" ? null : unlockLink || null,
            unlock_any_link: unlockLink === "any",
        }),
        ...heightRangeUpdate(unit.height_range, height),
    };
    const save = useAdminMutation<void>(() => ({ method: "POST", path: "/cosmetics/manage/update", body }));

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                save.mutate(undefined, { onSuccess: () => toast.success("Details saved") });
            }}
            className="flex max-w-xl flex-col gap-4"
        >
            <Field label="Name" help={unit.variants.length > 1 ? "Shared by every variant." : undefined}>
                <input value={name} onChange={(event) => setName(event.target.value)} required className={inputClass} />
            </Field>
            <Field label="Description" help="Shown in the store and the wardrobe.">
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className={inputClass} />
            </Field>
            <Field
                label="Free for linking an account"
                help="Everyone who links it gets every variant, including players already linked when you save. Clearing it stops new grants but doesn't take any back."
            >
                <OptionSelect value={unlockLink} onChange={setUnlockLink} options={UNLOCK_LINK_OPTIONS} />
            </Field>
            {hasHeight(unit.type) && (
                <HeightRangeFields
                    value={height}
                    onChange={setHeight}
                    help={
                        unit.group_id !== null
                            ? "Players pick one height for every variant without its own range. Leave blank to keep it fixed."
                            : "Leave blank to keep it fixed."
                    }
                />
            )}
            <ErrorBanner error={save.error} />
            <FormActions
                dirty={Object.keys(body).length > 1}
                pending={save.isPending}
                onReset={() => {
                    setName(unit.name);
                    setDescription(unit.description ?? "");
                    setUnlockLink(savedUnlock);
                    setHeight(heightInput(unit.height_range));
                }}
            />
        </form>
    );
}

const hasHeight = (type: string) => !["emote", "effect", "nameplate"].includes(type);

function HeightRangeFields({ value, onChange, help }: { value: HeightInput; onChange: (value: HeightInput) => void; help: string }) {
    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-3">
                <Field label="Lowest height">
                    <input type="number" step={1} min={-32768} max={0} value={value.min} onChange={(event) => onChange({ ...value, min: event.target.value })} placeholder="-8" className={inputClass} />
                </Field>
                <Field label="Highest height">
                    <input type="number" step={1} min={0} max={32767} value={value.max} onChange={(event) => onChange({ ...value, max: event.target.value })} placeholder="8" className={inputClass} />
                </Field>
            </div>
            <p className="text-xs text-muted-foreground">In 1/64ths of a block, so 4 is one model pixel. {help}</p>
        </div>
    );
}

function FormActions({ dirty, pending, onReset, label = "Save", disabled = false }: { dirty: boolean; pending: boolean; onReset: () => void; label?: string; disabled?: boolean }) {
    return (
        <div className="flex items-center gap-2">
            <Button type="submit" disabled={!dirty || pending || disabled}>
                <Save />
                {pending ? "Saving…" : label}
            </Button>
            {dirty && (
                <Button type="button" variant="ghost" onClick={onReset}>
                    Discard changes
                </Button>
            )}
        </div>
    );
}

function Section({ title, hint, action, children }: { title: string; hint?: ReactNode; action?: ReactNode; children: ReactNode }) {
    return (
        <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">{title}</h3>
                {action}
            </div>
            {hint && <p className="-mt-2 text-xs text-muted-foreground">{hint}</p>}
            {children}
        </section>
    );
}

type Move = { cosmetic_id: number; variant_order: number };

/** The group's variants in the order players see them: pick one to edit below, move it, or add another. */
function VariantList({ unit, value, onChange }: { unit: CosmeticUnit; value: number; onChange: (id: number) => void }) {
    const [adding, setAdding] = useState(false);
    const move = useAdminMutation<Move>((body) => ({ method: "POST", path: "/cosmetics/manage/update-variant", body }));
    const reorder = async (from: number, to: number) => {
        for (const body of reorderVariants(unit.variants, from, to)) await move.mutateAsync(body);
    };

    return (
        <>
            <Section
                title="Variants"
                hint="Versions of one cosmetic, like colors or slim and wide arms. Players buy it once, own every variant and pick which one to wear. They see them in this order."
                action={
                    <Button size="sm" onClick={() => setAdding(true)} disabled={adding}>
                        <Plus />
                        Add variant
                    </Button>
                }
            >
                <ol className="divide-y rounded-xl border">
                    {unit.variants.map((v, index) => {
                        const title = variantTitle(v);
                        const selected = v.id === value;
                        return (
                            <li key={v.id} className={cn("flex items-center gap-2 p-2", selected && "bg-primary/5")}>
                                <span className="w-6 shrink-0 text-center text-xs text-muted-foreground tabular-nums" aria-label={`Position ${index + 1}`}>
                                    {index + 1}
                                </span>
                                <button
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => onChange(v.id)}
                                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                                >
                                    <span className="size-10 shrink-0 overflow-hidden rounded bg-artwork">
                                        {v.cover_url && <img src={v.cover_url} alt="" className="size-full object-contain" />}
                                    </span>
                                    <span className="flex min-w-0 flex-col">
                                        <span className="truncate font-medium">{title}</span>
                                        <span className="truncate text-xs text-muted-foreground">
                                            #{v.id}
                                            {v.variant_key && <span className="font-mono"> · {v.variant_key}</span>}
                                            {v.model_variant && ` · ${v.model_variant}`}
                                        </span>
                                    </span>
                                </button>
                                {selected && <Badge tone="blue">Editing</Badge>}
                                <Badge tone={unit.enabled && v.enabled ? "green" : "amber"}>
                                    {!unit.enabled ? "Hidden" : v.enabled ? "Shown" : "Variant off"}
                                </Badge>
                                <div className="flex shrink-0">
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Move ${title} up`}
                                        disabled={index === 0 || move.isPending}
                                        onClick={() => void reorder(index, index - 1).catch(() => undefined)}
                                    >
                                        <ArrowUp />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Move ${title} down`}
                                        disabled={index === unit.variants.length - 1 || move.isPending}
                                        onClick={() => void reorder(index, index + 1).catch(() => undefined)}
                                    >
                                        <ArrowDown />
                                    </Button>
                                </div>
                            </li>
                        );
                    })}
                </ol>
                <ProblemBanner error={move.error} />
            </Section>
            {adding && <AddVariantForm unit={unit} onClose={() => setAdding(false)} />}
        </>
    );
}

/** The selected variant's own fields and file; group-wide ones live in Details. */
function VariantForm({ variant, siblings, grouped }: { variant: CatalogCosmetic; siblings: CatalogCosmetic[]; grouped: boolean }) {
    const [label, setLabel] = useState(variant.variant_name ?? "");
    const [model, setModel] = useState(variant.model_variant ?? "");
    const [variantKey, setVariantKey] = useState(variant.variant_key ?? "");
    const [height, setHeight] = useState(heightInput(variant.height_range));
    const knownSlots = variant.slots !== undefined;
    // The catalogue may not report slots, so they're only sent when picked.
    const [slots, setSlots] = useState<string[]>(variant.slots ?? []);
    const [picked, setPicked] = useState<Picked>(NOTHING);
    const [outcome, setOutcome] = useState<UploadOutcome | null>(null);
    const [localError, setLocalError] = useState<Error | null>(null);
    const [skipPicked, setSkipPicked] = useState<boolean | null>(null);
    const skipPlayer = skipsPlayer(variant.type, skipPicked);
    const [presetPicked, setPreset] = useState<string | null>(null);
    const preset = presetPicked ?? defaultPreset(variant.type, slots[0] ?? variant.slots?.[0]);
    const report = useBundleReport(variant.type, picked);

    const showKey = needsVariantKey(variant.type, grouped);
    const skinned = variant.type !== "nameplate" && variant.type !== "effect";
    const shared = sharedAssetVariants(siblings, variant);
    const slotError = slots.length || knownSlots ? validateSlots(variant.type, slots) : null;
    const keyProblems = showKey
        ? variantKeyProblems(
              variant.type,
              variantKey,
              [],
              siblings.filter((other) => other.id !== variant.id).map((other) => other.variant_key),
          )
        : [];

    const missingKeys =
        variant.type === "nameplate" && reportKeys(report).length
            ? [variant, ...shared].map((other) => other.variant_key).filter((key): key is string => !!key && !reportKeys(report).includes(key))
            : [];
    const replaceProblems = [
        ...reportProblems(report),
        ...(missingKeys.length
            ? [`The new bundle has no variant ${missingKeys.map((key) => `“${key}”`).join(", ")}. Every variant using this file needs its key in the new one.`]
            : []),
    ];

    const showHeight = grouped && hasHeight(variant.type);
    const body = {
        ...buildVariantUpdate(variant, {
            variantName: label,
            modelVariant: model,
            variantKey: showKey ? variantKey : undefined,
            slots,
        }),
        ...(showHeight && heightRangeUpdate(variant.height_range, height)),
    };
    const reset = () => {
        setLabel(variant.variant_name ?? "");
        setModel(variant.model_variant ?? "");
        setVariantKey(variant.variant_key ?? "");
        setSlots(variant.slots ?? []);
        setHeight(heightInput(variant.height_range));
    };

    const save = useAdminMutation<void>(() => ({ method: "POST", path: "/cosmetics/manage/update-variant", body }));
    const replace = useAdminMutation<NamedBlob>((file) => ({
        method: "POST",
        path: "/cosmetics/manage/replace-asset",
        body: buildReplaceForm(variant.id, file),
    }));
    const uploadCover = useCoverUpload();
    const [covers, setCovers] = useState<{ busy: boolean; made: number; failed: string[] } | null>(null);

    const remakeCovers = async (source: File[]) => {
        const targets = variant.type === "nameplate" ? [variant, ...shared] : [variant];
        const failed: string[] = [];
        let made = 0;
        setCovers({ busy: true, made, failed });
        for (const target of targets) {
            try {
                const { cover, preview, previewError } = await makeRenders({ ...variantCoverRequest(target), source, skipPlayer, preset, animate: true });
                await uploadCover.mutateAsync({ id: target.id, file: cover, preview });
                made++;
                if (previewError) failed.push(`${variantLabel(target)} (animated preview): ${previewError}`);
            } catch (error) {
                failed.push(`${variantLabel(target)}: ${(error as Error).message}`);
            }
        }
        setCovers({ busy: false, made, failed });
    };

    const submitReplace = async () => {
        setLocalError(null);
        setCovers(null);
        try {
            const file = await prepareChecked(variant.type, picked);
            const source = picked.files;
            replace.mutate(file, {
                onSuccess: (data) => {
                    setOutcome(parseUploadOutcome(data));
                    setPicked(NOTHING);
                    toast.success("File replaced");
                    if (preset !== CUSTOM) void remakeCovers(source);
                },
            });
        } catch (error) {
            setLocalError(error as Error);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    save.mutate(undefined, {
                        onSuccess: () => {
                            if (!knownSlots) setSlots([]);
                            toast.success("Variant saved");
                        },
                    });
                }}
                className="flex flex-col gap-4"
            >
                <Section
                    title={grouped ? `Edit “${variantTitle(variant)}”` : "Fit"}
                    hint={
                        <>
                            #{variant.id}
                            {shared.length > 0 && ` · Shares its file with ${shared.map(variantLabel).join(", ")}.`}
                            {variant.color_slots && variant.color_slots.length > 0 && ` · Color slots: ${variant.color_slots.map((slot) => slot.name).join(", ")}`}
                        </>
                    }
                >
                    <div className="flex flex-wrap gap-3">
                        {grouped && (
                            <Field label="Label">
                                <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Red" className={inputClass} />
                            </Field>
                        )}
                        {showKey && (
                            <VariantKeyField
                                type={variant.type}
                                value={variantKey}
                                onChange={setVariantKey}
                                suggestions={keySuggestions(reportKeys(report), report)}
                                unknown={variant.variant_key === undefined}
                            />
                        )}
                        {skinned && (
                            <Field label="Skin model" help="Regenerate the cover after changing this.">
                                <OptionSelect value={model} onChange={setModel} options={SKIN_MODELS} />
                            </Field>
                        )}
                    </div>
                    {keyProblems.length > 0 && <ProblemList problems={keyProblems} />}
                </Section>
                {showHeight && (
                    <Advanced summary="Own height range">
                        <HeightRangeFields
                            value={height}
                            onChange={setHeight}
                            help="Players then set this variant's height separately. Leave blank to follow the group."
                        />
                    </Advanced>
                )}
                {variant.type !== "emote" && (
                    <Advanced summary="Body slots">
                        <Field
                            label={knownSlots ? "Body slots" : "Replace body slots"}
                            help={
                                knownSlots
                                    ? "Players wearing it in a removed slot are unequipped."
                                    : "Leave empty to keep the current slots. Players wearing it in a removed slot are unequipped."
                            }
                        >
                            <CheckList items={slotItems(variant.type)} selected={slots} onChange={setSlots} />
                        </Field>
                        {slotError && <p className="text-sm text-destructive">{slotError}</p>}
                    </Advanced>
                )}
                <ProblemBanner error={save.error} />
                <FormActions
                    dirty={Object.keys(body).length > 1}
                    pending={save.isPending}
                    disabled={slotError !== null || keyProblems.length > 0}
                    label="Save variant"
                    onReset={reset}
                />
            </form>

            <Section
                title="Replace the file"
                hint="A new model, texture or bundle. A new cover is made from it here once it's uploaded."
                action={
                    variant.url && (
                        <a href={variant.url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                            Download current file
                        </a>
                    )
                }
            >
                <FilePicker type={variant.type} picked={picked} onChange={setPicked} />
                <SkipPlayerToggle type={variant.type} value={skipPlayer} onChange={setSkipPicked} />
                <PresetPicker type={variant.type} slot={slots[0] ?? variant.slots?.[0]} value={preset} onChange={setPreset} />
                {variant.type === "nameplate" && (
                    <p className="text-xs text-amber-400">
                        {shared.length
                            ? `${shared.map(variantLabel).join(", ")} use${shared.length === 1 ? "s" : ""} this file too and will move to the new one.`
                            : "Every variant that uses this file moves to the new one."}{" "}
                        Each of their keys has to exist in the new bundle.
                    </p>
                )}
                <BundleNotes report={report} problems={replaceProblems} keys={reportKeys(report)} />
                <ProblemBanner error={localError ?? replace.error} />
                {covers?.busy && (
                    <p className="text-sm text-muted-foreground" role="status">
                        Making a new cover from the file…
                    </p>
                )}
                {covers && !covers.busy && covers.made > 0 && (
                    <p className="text-sm text-emerald-400" role="status">
                        New cover{covers.made === 1 ? "" : "s"} made from the file. Change {covers.made === 1 ? "it" : "them"} under Preview & cover if
                        needed.
                    </p>
                )}
                {covers && !covers.busy && covers.failed.length > 0 && (
                    <ProblemList problems={covers.failed.map((line) => `Couldn't render ${line}`)} />
                )}
                <OutcomeNotes outcome={outcome} />
                <Button
                    variant="outline"
                    className="w-fit"
                    onClick={() => void submitReplace()}
                    disabled={!picked.files.length || report === "busy" || reportInvalid(report) || replaceProblems.length > 0 || replace.isPending}
                >
                    <Upload />
                    {replace.isPending ? "Uploading…" : "Replace file"}
                </Button>
            </Section>
        </div>
    );
}

/** Uploads one more variant into an existing group. */
function AddVariantForm({ unit, onClose }: { unit: CosmeticUnit; onClose: () => void }) {
    const [label, setLabel] = useState("");
    const [model, setModel] = useState("");
    const [variantKey, setVariantKey] = useState("");
    const [reuse, setReuse] = useState("");
    const [cover, setCover] = useState<File | null>(null);
    const [picked, setPicked] = useState<Picked>(NOTHING);
    const [outcome, setOutcome] = useState<UploadOutcome | null>(null);
    const [localError, setLocalError] = useState<Error | null>(null);
    const [skipPicked, setSkipPicked] = useState<boolean | null>(null);
    const skipPlayer = skipsPlayer(unit.type, skipPicked);
    const [presetPicked, setPreset] = useState<string | null>(null);
    const preset = presetPicked ?? defaultPreset(unit.type, groupSlots(unit)[0]);
    const create = useCreateCosmetic();
    const isNameplate = unit.type === "nameplate";
    const skinned = !isNameplate && unit.type !== "effect";
    const report = useBundleReport(unit.type, reuse ? NOTHING : picked);
    const problems = [
        ...(reuse ? [] : reportProblems(report)),
        ...variantKeyProblems(
            unit.type,
            variantKey,
            reportKeys(report),
            unit.variants.map((variant) => variant.variant_key),
        ),
    ];
    const fileReady = reuse ? true : picked.files.length > 0 && report !== null && report !== "busy" && !reportInvalid(report);
    const coverSource = reuse ? (unit.variants.find((variant) => variant.id === Number(reuse))?.url ?? null) : picked.files;
    const auto = useAutoCover(
        preset !== CUSTOM && fileReady && problems.length === 0 && coverSource
            ? {
                  source: coverSource,
                  type: unit.type,
                  variantKey: variantKey.trim() || null,
                  skipPlayer,
                  bodySlot: groupSlots(unit)[0] ?? null,
                  slim: model === "slim",
                  preset,
              }
            : null,
    );
    const sentCover = cover ?? auto.file;

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        setLocalError(null);
        try {
            const file = reuse ? null : await prepareChecked(unit.type, picked);
            const form = buildCreateForm(
                {
                    type: unit.type,
                    name: unit.name,
                    group: unit.name,
                    variantName: label,
                    variantOrder: Math.max(...unit.variants.map((v) => v.variant_order)) + 1,
                    modelVariant: model,
                    variantKey,
                    assetFrom: reuse ? Number(reuse) : undefined,
                    slots: groupSlots(unit),
                },
                file,
                sentCover ? { blob: sentCover, name: sentCover.name } : null,
                auto.preview ? { blob: auto.preview, name: auto.preview.name } : null,
            );
            create.mutate(form, {
                onSuccess: (data) => {
                    setOutcome(parseUploadOutcome(data));
                    toast.success(`Variant “${label.trim()}” added`);
                    setLabel("");
                    setModel("");
                    setVariantKey("");
                    setReuse("");
                    setCover(null);
                    setPicked(NOTHING);
                },
            });
        } catch (error) {
            setLocalError(error as Error);
        }
    };

    return (
        <section aria-label="New variant" className="flex flex-col gap-3 rounded-xl border border-primary/40 p-4">
            <div className="flex items-start justify-between gap-2">
                <div>
                    <h3 className="font-medium">New variant</h3>
                    <p className="text-xs text-muted-foreground">
                        It's added last. Everyone who owns {unit.name} gets it{unit.store_product_id ? ", and it's sold with the rest" : ""}.
                    </p>
                </div>
                <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close the new variant form">
                    <X />
                </Button>
            </div>
            <form onSubmit={submit} className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-3">
                    <Field label="Label">
                        <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Green" required className={inputClass} />
                    </Field>
                    <VariantKeyField type={unit.type} value={variantKey} onChange={setVariantKey} suggestions={keySuggestions(reportKeys(report), report)} />
                    {skinned && (
                        <Field label="Skin model">
                            <OptionSelect value={model} onChange={setModel} options={SKIN_MODELS} />
                        </Field>
                    )}
                </div>
                {isNameplate && (
                    <Field label="File" help="Variants that share a file each pick a different variant from its manifest.">
                        <OptionSelect
                            value={reuse}
                            onChange={setReuse}
                            options={[
                                { value: "", label: "Upload a new file" },
                                ...unit.variants.map((variant) => ({ value: String(variant.id), label: `Same file as ${variantLabel(variant)}` })),
                            ]}
                        />
                    </Field>
                )}
                {!reuse && <FilePicker type={unit.type} picked={picked} onChange={setPicked} />}
                <BundleNotes report={reuse ? null : report} problems={problems} keys={reportKeys(report)} />
                <SkipPlayerToggle type={unit.type} value={skipPlayer} onChange={setSkipPicked} />
                <PresetPicker type={unit.type} slot={groupSlots(unit)[0]} value={preset} onChange={setPreset} />
                <AutoCoverPicker manual={cover} auto={auto} onChange={setCover} />
                <ProblemBanner error={localError ?? create.error} />
                <OutcomeNotes outcome={outcome} />
                <Button
                    type="submit"
                    className="w-fit"
                    disabled={
                        !label.trim() ||
                        (!reuse && !picked.files.length) ||
                        report === "busy" ||
                        (!reuse && reportInvalid(report)) ||
                        problems.length > 0 ||
                        auto.busy ||
                        !sentCover ||
                        create.isPending
                    }
                >
                    <Upload />
                    {create.isPending ? "Uploading…" : auto.busy ? "Rendering…" : "Upload variant"}
                </Button>
            </form>
        </section>
    );
}

type Deleting = { scope: "variant" | "unit"; name: string; body: { cosmetic_id: number; permanent: true; whole_group?: true } };

function DangerZone({ unit, variant, onDeleted }: { unit: CosmeticUnit; variant: CatalogCosmetic; onDeleted: () => void }) {
    const [deleting, setDeleting] = useState<Deleting | null>(null);
    const multi = unit.variants.length > 1;

    return (
        <section aria-labelledby="danger-zone" className="overflow-hidden rounded-xl border border-destructive/40">
            <header className="flex items-start gap-3 border-b border-destructive/30 bg-destructive/5 px-4 py-3">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                <div>
                    <h3 id="danger-zone" className="font-medium text-destructive">
                        Danger zone
                    </h3>
                    <p className="text-xs text-muted-foreground">Each action asks before it runs and can't be undone.</p>
                </div>
            </header>
            <ul className="divide-y divide-destructive/20">
                {multi && (
                    <DangerRow
                        title={`Delete the ${variantTitle(variant)} variant`}
                        text="Removes the selected variant for good: everyone who owns it loses it and it's unequipped. The other variants and the store product stay. Select another under Variants."
                    >
                        <Button
                            variant="destructive"
                            onClick={() => setDeleting({ scope: "variant", name: variantTitle(variant), body: { cosmetic_id: variant.id, permanent: true } })}
                        >
                            <Trash2 />
                            Delete variant
                        </Button>
                    </DangerRow>
                )}
                <DangerRow
                    title={`Delete ${unit.name} permanently`}
                    text={`For mistakes. Removes ${multi ? "every variant" : "it"} from every player who owns it, and its store product if it's sold; past orders keep their records. Refused while a bundle, an event or another product's requirements use it. To just take it down, disable it instead.`}
                >
                    <Button
                        variant="destructive"
                        onClick={() =>
                            setDeleting({
                                scope: "unit",
                                name: unit.name,
                                body: { cosmetic_id: unit.first.id, permanent: true, ...(unit.group_id !== null && { whole_group: true as const }) },
                            })
                        }
                    >
                        <Trash2 />
                        Delete permanently
                    </Button>
                </DangerRow>
            </ul>

            {deleting && (
                <DeleteDialog
                    target={deleting}
                    onClose={() => setDeleting(null)}
                    onDeleted={() => {
                        setDeleting(null);
                        if (deleting.scope === "unit") onDeleted();
                    }}
                />
            )}
        </section>
    );
}

function DangerRow({ title, text, children }: { title: string; text: string; children: ReactNode }) {
    return (
        <li className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex max-w-md flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2 font-medium">
                    {title}
                    <Badge tone="red">Can't be undone</Badge>
                </div>
                <p className="text-sm text-muted-foreground">{text}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">{children}</div>
        </li>
    );
}

/** Asks for the name to be typed, since this can't be undone; the backend's refusal (409) shows here. */
function DeleteDialog({ target, onClose, onDeleted }: { target: Deleting; onClose: () => void; onDeleted: () => void }) {
    const [typed, setTyped] = useState("");
    const remove = useAdminMutation<void>(() => ({ method: "POST", path: "/cosmetics/manage/delete", body: target.body }));
    const impact = useImpact("deleteCosmetic", target.body, () => ({ body: target.body }), true);
    const owners = impact.number("owners");
    const matches = typed.trim() === target.name.trim();

    return (
        <AlertDialog open onOpenChange={(open) => !open && onClose()}>
            <AlertDialogContent>
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (!matches || remove.isPending || impact.counting || impact.failed) return;
                        remove.mutate(undefined, {
                            onSuccess: () => {
                                toast.success(`${target.name} deleted`);
                                onDeleted();
                            },
                        });
                    }}
                    className="flex flex-col gap-4"
                >
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete {target.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {impact.counting ? "Checking how many players own it." : "This can't be undone."}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    {impact.counting ? (
                        <Counting label="Counting owners…" />
                    ) : owners !== undefined ? (
                        <div className="flex items-start gap-2 text-sm">
                            <Users className="mt-0.5 size-3.5 shrink-0" />
                            <span>
                                <b className="font-semibold">{formatCount(owners)}</b> {owners === 1 ? "owner loses" : "owners lose"} {target.name}
                            </span>
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground">Players who own it lose it and it's unequipped everywhere.</p>
                    )}
                    {impact.failed && <CountFailed label="Couldn't count owners." onRetry={impact.retry} />}
                    <Field label={<>Type <strong className="font-semibold">{target.name}</strong> to confirm</>}>
                        <input value={typed} onChange={(event) => setTyped(event.target.value)} autoFocus autoComplete="off" className={inputClass} />
                    </Field>
                    <ErrorBanner error={remove.error} />
                    <AlertDialogFooter>
                        <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
                        <Button type="submit" variant="destructive" disabled={!matches || remove.isPending || impact.counting || impact.failed}>
                            <Trash2 />
                            {remove.isPending ? "Deleting…" : target.scope === "variant" ? "Delete variant" : "Delete cosmetic"}
                        </Button>
                    </AlertDialogFooter>
                </form>
            </AlertDialogContent>
        </AlertDialog>
    );
}
