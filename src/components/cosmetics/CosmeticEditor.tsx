import { useState, type ReactNode } from "react";
import { Eye, EyeOff, ImageUp, RefreshCw, Save, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { formatPrice, useAdminMutation, type CatalogCosmetic, type CosmeticUnit } from "@/lib/store-api";
import {
    buildCreateForm,
    buildReplaceForm,
    buildVariantUpdate,
    canSkipPlayer,
    coverMode,
    needsVariantKey,
    parseUploadOutcome,
    sharedAssetVariants,
    skipsPlayer,
    validateSlots,
    variantKeyProblems,
    type NamedBlob,
    type UploadOutcome,
} from "@/lib/cosmetics-api";
import { kindLabel } from "@/lib/cosmetics";
import { cn } from "@/lib/utils";
import { CosmeticPreview } from "@/components/CosmeticPreview";
import { makeCoverFile, needsDashboardCover, useAutoCover } from "@/components/preview/autoCover";
import { useCoverMaker, useCoverUpload, type CoverMade } from "@/components/preview/coverMaker";
import { OutcomeNotes, ProblemBanner } from "@/components/IssueList";
import { Badge, CheckList, ErrorBanner, Field, Toggle, inputClass } from "@/components/store/shared";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    AlertDialog,
    AlertDialogAction,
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
    ProblemList,
    SkipPlayerToggle,
    VariantKeyField,
    adoptCover,
    groupSlots,
    keySuggestions,
    prepareChecked,
    previewSlot,
    reportInvalid,
    reportKeys,
    reportManifest,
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

    return (
        <>
            <SheetHeader className="border-b">
                <div className="flex flex-wrap items-center gap-2 pr-8">
                    <SheetTitle className="text-xl">{unit.name}</SheetTitle>
                    <Badge>{kindLabel(unit.type)}</Badge>
                    <Badge tone={unit.enabled ? "green" : "amber"}>{unit.enabled ? "Enabled" : hiddenNameplate ? "Hidden" : "Disabled"}</Badge>
                    <Badge tone={unit.store_product_id ? "blue" : "gray"}>{unit.store_product_id ? formatPrice(unit.base_price) : "Not sold"}</Badge>
                </div>
                <SheetDescription>
                    #{unit.first.id}
                    {multi && ` · ${unit.variants.length} variants`} · owned {unit.purchase_count} times. Price, collection and listing live in
                    Store → Products.
                </SheetDescription>
            </SheetHeader>

            <Tabs defaultValue="preview" className="gap-4 p-4">
                <TabsList className="w-full justify-start overflow-x-auto">
                    <TabsTrigger value="preview">Preview & cover</TabsTrigger>
                    <TabsTrigger value="details">Details</TabsTrigger>
                    <TabsTrigger value="variants">{grouped ? "Variants" : "File & slots"}</TabsTrigger>
                    <TabsTrigger value="danger">Danger zone</TabsTrigger>
                </TabsList>

                {hiddenNameplate && (
                    <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
                        This nameplate is hidden, so players can't find it. Anyone who already owns it can still equip it.
                    </p>
                )}

                {multi && <VariantSwitcher unit={unit} value={variant.id} onChange={setVariantId} />}

                <TabsContent value="preview">
                    <PreviewTab key={variant.id} unit={unit} variant={variant} />
                </TabsContent>
                <TabsContent value="details">
                    <DetailsForm unit={unit} />
                </TabsContent>
                <TabsContent value="variants" className="flex flex-col gap-6">
                    <VariantForm key={variant.id} variant={variant} siblings={unit.variants} grouped={grouped} />
                    {grouped && <AddVariantForm unit={unit} />}
                </TabsContent>
                <TabsContent value="danger">
                    <DangerZone unit={unit} variant={variant} onDeleted={onClose} />
                </TabsContent>
            </Tabs>
        </>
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
                        v.id === value ? "border-primary bg-primary/10" : "hover:border-foreground/30",
                    )}
                >
                    <span className="size-8 overflow-hidden rounded bg-muted">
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
    const renders = coverMode(unit.type) === "render";
    const key = variant.variant_key ?? null;
    const makeCover = useCoverMaker();
    const [remake, setRemake] = useState<"busy" | CoverMade | Error | null>(null);
    const regenerate = () => {
        setRemake("busy");
        makeCover(variant, renders ? coverSeconds : null, skipPlayer).then(
            (made) => {
                setRemake(made);
                toast.success(made === "server" ? "Cover re-rendered" : "Cover made from the preview and uploaded");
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
                    className="h-[26rem] w-full"
                    frozenAt={renders ? coverSeconds : null}
                    skipPlayer={skipPlayer}
                    variantKey={unit.type === "nameplate" ? key : null}
                    colorway={key && colorways.includes(key) ? key : undefined}
                    coverUrl={variant.cover_url}
                    onInfo={(info) => setColorways(info.colorways ?? [])}
                    onCoverBlob={(blob) => void adoptCover(blob, setCaptured).then(setCaptureProblems)}
                />
                {captureProblems.length > 0 && <ProblemList problems={captureProblems} />}
            </div>
            <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-2 md:grid-cols-1">
                    <Figure caption="Store cover" src={variant.cover_url} empty="No cover yet" />
                    <Figure caption="Animated preview" src={variant.preview_url} empty="Doesn't move" />
                </div>
                {remake instanceof Error && <ProblemBanner error={remake} />}
                <Button variant="outline" onClick={regenerate} disabled={remake === "busy"}>
                    <RefreshCw className={cn(remake === "busy" && "animate-spin")} />
                    {remake === "busy" ? "Making the cover…" : "Regenerate cover"}
                </Button>
                <p className="text-xs text-muted-foreground">
                    {renders
                        ? "Bundles with a manifest.json get their cover made here from the preview, at a set frame."
                        : `The server doesn't make ${unit.type} covers, so this makes one from the preview.`}{" "}
                    To use the frame you see, press Save as cover under the preview.
                </p>
                {(renders || canSkipPlayer(unit.type)) && (
                    <Advanced summary="Cover options">
                        <SkipPlayerToggle type={unit.type} value={skipPlayer} onChange={setSkipPicked} />
                        {renders && <FramePicker value={coverSeconds} onChange={setCoverSeconds} />}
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
            <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border bg-muted text-xs text-muted-foreground">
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

/** Group-wide fields; price, collection and listing live in Store → Products. */
function DetailsForm({ unit }: { unit: CosmeticUnit }) {
    const [name, setName] = useState(unit.name);
    const [description, setDescription] = useState(unit.description ?? "");
    const body = {
        cosmetic_id: unit.first.id,
        ...(name !== unit.name && { name }),
        ...(description !== (unit.description ?? "") && { description: description.trim() || null }),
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
            <ErrorBanner error={save.error} />
            <FormActions
                dirty={Object.keys(body).length > 1}
                pending={save.isPending}
                onReset={() => {
                    setName(unit.name);
                    setDescription(unit.description ?? "");
                }}
            />
        </form>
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
            <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-medium">{title}</h3>
                {action}
            </div>
            {hint && <p className="-mt-2 text-xs text-muted-foreground">{hint}</p>}
            {children}
        </section>
    );
}

/** The selected variant's own fields and file; group-wide ones live in Details. */
function VariantForm({ variant, siblings, grouped }: { variant: CatalogCosmetic; siblings: CatalogCosmetic[]; grouped: boolean }) {
    const [label, setLabel] = useState(variant.variant_name ?? "");
    const [model, setModel] = useState(variant.model_variant ?? "");
    const [order, setOrder] = useState(String(variant.variant_order));
    const [variantKey, setVariantKey] = useState(variant.variant_key ?? "");
    const knownSlots = variant.slots !== undefined;
    // The catalogue may not report slots, so they're only sent when picked.
    const [slots, setSlots] = useState<string[]>(variant.slots ?? []);
    const [picked, setPicked] = useState<Picked>(NOTHING);
    const [outcome, setOutcome] = useState<UploadOutcome | null>(null);
    const [localError, setLocalError] = useState<Error | null>(null);
    const [skipPicked, setSkipPicked] = useState<boolean | null>(null);
    const skipPlayer = skipsPlayer(variant.type, skipPicked);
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

    const body = buildVariantUpdate(variant, {
        variantName: label,
        modelVariant: model,
        variantOrder: Number(order),
        variantKey: showKey ? variantKey : undefined,
        slots,
    });
    const reset = () => {
        setLabel(variant.variant_name ?? "");
        setModel(variant.model_variant ?? "");
        setOrder(String(variant.variant_order));
        setVariantKey(variant.variant_key ?? "");
        setSlots(variant.slots ?? []);
    };

    const save = useAdminMutation<void>(() => ({ method: "POST", path: "/cosmetics/manage/update-variant", body }));
    const replace = useAdminMutation<NamedBlob>((file) => ({
        method: "POST",
        path: "/cosmetics/manage/replace-asset",
        body: buildReplaceForm(variant.id, file, canSkipPlayer(variant.type) ? skipPlayer : undefined),
    }));
    const uploadCover = useCoverUpload();
    const [covers, setCovers] = useState<{ busy: boolean; made: number; failed: string[] } | null>(null);
    const coversFromFile = needsDashboardCover(variant.type, reportManifest(report));

    const remakeCovers = async (source: File[]) => {
        const targets = variant.type === "nameplate" ? [variant, ...shared] : [variant];
        const failed: string[] = [];
        let made = 0;
        setCovers({ busy: true, made, failed });
        for (const target of targets) {
            try {
                const file = await makeCoverFile({ source, type: variant.type, variantKey: target.variant_key ?? null, skipPlayer });
                await uploadCover.mutateAsync({ id: target.id, file });
                made++;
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
            const remake = coversFromFile;
            replace.mutate(file, {
                onSuccess: (data) => {
                    setOutcome(parseUploadOutcome(data));
                    setPicked(NOTHING);
                    toast.success("File replaced");
                    if (remake) void remakeCovers(source);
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
                    title={grouped ? `Variant “${variantTitle(variant)}”` : "Fit"}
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
                                <select value={model} onChange={(event) => setModel(event.target.value)} className={inputClass}>
                                    <option value="">Any</option>
                                    <option value="slim">Slim</option>
                                    <option value="wide">Wide</option>
                                </select>
                            </Field>
                        )}
                    </div>
                    {keyProblems.length > 0 && <ProblemList problems={keyProblems} />}
                </Section>
                {(grouped || variant.type !== "emote") && (
                    <Advanced summary={variant.type === "emote" ? "Order" : grouped ? "Order and body slots" : "Body slots"}>
                        {grouped && (
                            <Field label="Order" help="Lower comes first." className="max-w-40">
                                <input type="number" step="1" value={order} onChange={(event) => setOrder(event.target.value)} required className={inputClass} />
                            </Field>
                        )}
                        {variant.type !== "emote" && (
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
                        )}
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
                hint={
                    coversFromFile
                        ? "A new bundle. A new cover is made from it here once it's uploaded."
                        : "A new model, texture or emote bundle; the cover re-renders from it."
                }
                action={
                    variant.url && (
                        <a href={variant.url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                            Download current file
                        </a>
                    )
                }
            >
                <FilePicker picked={picked} onChange={setPicked} />
                <SkipPlayerToggle type={variant.type} value={skipPlayer} onChange={setSkipPicked} />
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
                    <ProblemList problems={covers.failed.map((line) => `Couldn't make a cover for ${line}`)} />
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

/** Uploads one more variant into an existing group; collapsed until it's wanted. */
function AddVariantForm({ unit }: { unit: CosmeticUnit }) {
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
    const needsCover = needsDashboardCover(unit.type, !reuse && reportManifest(report));
    const fileReady = reuse ? true : picked.files.length > 0 && report !== null && report !== "busy" && !reportInvalid(report);
    const coverSource = reuse ? (unit.variants.find((variant) => variant.id === Number(reuse))?.url ?? null) : picked.files;
    const auto = useAutoCover(
        needsCover && !cover && fileReady && problems.length === 0 && coverSource
            ? { source: coverSource, type: unit.type, variantKey: variantKey.trim() || null, skipPlayer }
            : null,
    );
    const sentCover = cover ?? auto.file;

    const submit = async (event: React.FormEvent) => {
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
                    skipPlayer,
                },
                file,
                sentCover ? { blob: sentCover, name: sentCover.name } : null,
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
        <details className="group/add rounded-xl border border-dashed">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl p-4 font-medium select-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                <Upload className="size-4" aria-hidden />
                Add a variant
                <span className="text-xs font-normal text-muted-foreground">Owners of this cosmetic get every variant.</span>
            </summary>
            <form onSubmit={submit} className="flex flex-col gap-3 px-4 pb-4">
                <div className="flex flex-wrap gap-3">
                    <Field label="Label">
                        <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Green" required className={inputClass} />
                    </Field>
                    <VariantKeyField type={unit.type} value={variantKey} onChange={setVariantKey} suggestions={keySuggestions(reportKeys(report), report)} />
                    {skinned && (
                        <Field label="Skin model">
                            <select value={model} onChange={(event) => setModel(event.target.value)} className={inputClass}>
                                <option value="">Any</option>
                                <option value="slim">Slim only</option>
                                <option value="wide">Wide only</option>
                            </select>
                        </Field>
                    )}
                </div>
                {isNameplate && (
                    <Field label="File" help="Variants that share a file each pick a different variant from its manifest.">
                        <select value={reuse} onChange={(event) => setReuse(event.target.value)} className={inputClass}>
                            <option value="">Upload a new file</option>
                            {unit.variants.map((variant) => (
                                <option key={variant.id} value={variant.id}>
                                    Same file as {variantLabel(variant)}
                                </option>
                            ))}
                        </select>
                    </Field>
                )}
                {!reuse && <FilePicker picked={picked} onChange={setPicked} />}
                <BundleNotes report={reuse ? null : report} problems={problems} keys={reportKeys(report)} />
                <SkipPlayerToggle type={unit.type} value={skipPlayer} onChange={setSkipPicked} />
                {needsCover ? <AutoCoverPicker manual={cover} auto={auto} onChange={setCover} /> : <CoverPicker file={cover} onChange={setCover} optional />}
                <ProblemBanner error={localError ?? create.error} />
                <OutcomeNotes outcome={outcome} />
                <Button
                    type="submit"
                    variant="outline"
                    className="w-fit"
                    disabled={
                        !label.trim() ||
                        (!reuse && !picked.files.length) ||
                        report === "busy" ||
                        (!reuse && reportInvalid(report)) ||
                        problems.length > 0 ||
                        auto.busy ||
                        create.isPending
                    }
                >
                    <Upload />
                    {create.isPending ? "Uploading…" : auto.busy ? "Making a cover…" : "Upload variant"}
                </Button>
            </form>
        </details>
    );
}

type Deleting = { scope: "variant" | "unit"; name: string; body: { cosmetic_id: number; permanent: true; whole_group?: true } };

function DangerZone({ unit, variant, onDeleted }: { unit: CosmeticUnit; variant: CatalogCosmetic; onDeleted: () => void }) {
    const [deleting, setDeleting] = useState<Deleting | null>(null);
    const [disabling, setDisabling] = useState(false);
    const setEnabled = useAdminMutation<boolean>((enabled) => ({
        method: "POST",
        path: "/cosmetics/manage/update",
        body: { cosmetic_id: unit.first.id, enabled },
    }));
    const toggle = () =>
        setEnabled.mutate(!unit.enabled, {
            onSuccess: () => {
                setDisabling(false);
                toast.success(unit.enabled ? `${unit.name} disabled` : `${unit.name} enabled`);
            },
        });
    const multi = unit.variants.length > 1;

    return (
        <div className="flex flex-col gap-3">
            <DangerRow
                title={unit.enabled ? "Disable" : "Enable"}
                text={
                    unit.enabled
                        ? "It leaves the store and the client. Owners keep it, and you can enable it again any time."
                        : "Shows it in the store and the client again."
                }
            >
                <Button variant="outline" disabled={setEnabled.isPending} onClick={() => (unit.enabled ? setDisabling(true) : toggle())}>
                    {unit.enabled ? <EyeOff /> : <Eye />}
                    {unit.enabled ? "Disable" : "Enable"}
                </Button>
            </DangerRow>
            {!disabling && <ErrorBanner error={setEnabled.error} />}
            {multi && (
                <DangerRow title={`Delete the “${variantTitle(variant)}” variant`} text="Removes just this variant for good. The other variants stay.">
                    <Button
                        variant="destructive"
                        onClick={() => setDeleting({ scope: "variant", name: variantTitle(variant), body: { cosmetic_id: variant.id, permanent: true } })}
                    >
                        <Trash2 />
                        Delete this variant
                    </Button>
                </DangerRow>
            )}
            <DangerRow
                title="Delete permanently"
                text={`For mistakes. Removes ${multi ? "every variant" : "it"} from every player who owns it; past orders keep their records. A cosmetic that's on sale, or in a bundle, event or product requirement, can't be deleted.`}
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

            <AlertDialog open={disabling} onOpenChange={setDisabling}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Disable {unit.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            It leaves the store and the client. Owners keep it, and it can be enabled again.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <ErrorBanner error={setEnabled.error} />
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <Button onClick={toggle} disabled={setEnabled.isPending}>
                            <EyeOff />
                            {setEnabled.isPending ? "Disabling…" : "Disable"}
                        </Button>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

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
        </div>
    );
}

function DangerRow({ title, text, children }: { title: string; text: string; children: ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-destructive/30 p-4">
            <div className="max-w-md">
                <div className="font-medium">{title}</div>
                <p className="text-sm text-muted-foreground">{text}</p>
            </div>
            {children}
        </div>
    );
}

/** Asks for the name to be typed, since this can't be undone; the backend's refusal (409) shows here. */
function DeleteDialog({ target, onClose, onDeleted }: { target: Deleting; onClose: () => void; onDeleted: () => void }) {
    const [typed, setTyped] = useState("");
    const remove = useAdminMutation<void>(() => ({ method: "POST", path: "/cosmetics/manage/delete", body: target.body }));
    const matches = typed.trim() === target.name.trim();

    return (
        <AlertDialog open onOpenChange={(open) => !open && onClose()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete {target.name} for good?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This can't be undone. Players who own it lose it and it's unequipped everywhere.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <Field label={<>Type <strong className="font-semibold">{target.name}</strong> to confirm</>}>
                    <input value={typed} onChange={(event) => setTyped(event.target.value)} autoFocus autoComplete="off" className={inputClass} />
                </Field>
                <ErrorBanner error={remove.error} />
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                        variant="destructive"
                        disabled={!matches || remove.isPending}
                        onClick={(event) => {
                            // Stays open until the backend answers, so a refusal can be read.
                            event.preventDefault();
                            remove.mutate(undefined, {
                                onSuccess: () => {
                                    toast.success(`${target.name} deleted`);
                                    onDeleted();
                                },
                            });
                        }}
                    >
                        <Trash2 />
                        {remove.isPending ? "Deleting…" : "Delete permanently"}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
