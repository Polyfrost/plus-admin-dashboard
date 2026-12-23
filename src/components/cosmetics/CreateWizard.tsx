import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Plus, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import {
    UNCHECKED_SALE_HINT,
    catalogCheckedSince,
    findUploadGroup,
    groupAfterPublish,
    groupState,
    publishProblem,
    uploadSaleHint,
    useAdminMutation,
    useCatalog,
    type GroupState,
} from "@/lib/store-api";
import {
    DEFAULT_SLOTS,
    buildCreateForm,
    inferEffectSlots,
    needsVariantKey,
    parseUploadOutcome,
    skipsPlayer,
    uploadVisibility,
    validateSlots,
    variantKeyProblems,
    type BodySlot,
    type CosmeticType,
    type NamedBlob,
    type UploadOutcome,
} from "@/lib/cosmetics-api";
import { groupByKind, kindLabel } from "@/lib/cosmetics";
import { cn } from "@/lib/utils";
import { CosmeticPreview, type PreviewSource } from "@/components/CosmeticPreview";
import { useAutoCover, type AutoCover, type CoverRequest, type PreviewView } from "@/components/preview/autoCover";
import { CUSTOM, defaultPreset } from "@/components/preview/presets";
import { OutcomeNotes, ProblemBanner } from "@/components/IssueList";
import { Badge, CheckList, Field, OptionSelect, Toggle, inputClass } from "@/components/store/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
    GroupCheck,
    NOTHING,
    PresetPicker,
    ProblemList,
    SKIN_MODELS,
    SkipPlayerToggle,
    TYPES,
    VariantKeyField,
    adoptCover,
    fileHint,
    keySuggestions,
    pickedSummary,
    prepareChecked,
    previewSlot,
    reportColorways,
    reportInvalid,
    reportKeys,
    reportProblems,
    slotItems,
    typeHint,
    useBundleReport,
    useCreateCosmetic,
    variantLabel,
    type FileReport,
    type Picked,
    type ReportState,
} from "./upload";

const STEPS = ["Type", "Details", "Files", "Upload"] as const;
/** Every type, in wardrobe order. */
const ORDERED_TYPES = groupByKind(TYPES.map((type) => ({ type }))).map((group) => group.type as CosmeticType);

interface Draft extends Picked {
    key: string;
    label: string;
    model: "" | "slim" | "wide";
    variantKey: string;
    reuse: string;
    cover: File | null;
    /** Where `cover` was captured from, so its animation matches. */
    view: PreviewView | null;
}
const newDraft = (): Draft => ({
    ...NOTHING,
    key: crypto.randomUUID(),
    label: "",
    model: "",
    variantKey: "",
    reuse: "",
    cover: null,
    view: null,
});

type UploadState = "busy" | "done" | Error;

const STEP_FORM = "new-cosmetic-step";

/** The new-cosmetic wizard, in a large dialog. */
export function CreateWizard({ open, onClose }: { open: boolean; onClose: () => void }) {
    return (
        <Dialog open={open}>
            {/* Remounted on every open so a cancelled draft doesn't linger. */}
            {open && <Wizard onClose={onClose} />}
        </Dialog>
    );
}

function Wizard({ onClose }: { onClose: () => void }) {
    const catalog = useCatalog();
    const [step, setStep] = useState(0);
    const [type, setType] = useState<CosmeticType | null>(null);
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [slots, setSlots] = useState<BodySlot[]>([]);
    const [slotsPicked, setSlotsPicked] = useState(false);
    const [withVariants, setWithVariants] = useState(false);
    const [publishNow, setPublishNow] = useState(false);
    const [drafts, setDrafts] = useState<Draft[]>([newDraft()]);
    const [previewKey, setPreviewKey] = useState(drafts[0].key);
    const [states, setStates] = useState<Record<string, UploadState>>({});
    const [outcomes, setOutcomes] = useState<Record<string, UploadOutcome>>({});
    const [createdIds, setCreatedIds] = useState<Record<string, number>>({});
    const [reports, setReports] = useState<Record<string, ReportState>>({});
    const [coverSeconds, setCoverSeconds] = useState<number | null>(null);
    const [skipPicked, setSkipPicked] = useState<boolean | null>(null);
    const skipPlayer = skipsPlayer(type ?? "", skipPicked);
    const [presetPicked, setPreset] = useState<string | null>(null);
    const preset = presetPicked ?? defaultPreset(type ?? "", slots[0]);
    const [captureProblems, setCaptureProblems] = useState<string[]>([]);
    const [autoCovers, setAutoCovers] = useState<Record<string, AutoCover>>({});
    const [joined, setJoined] = useState<GroupState | null>(null);
    const [groupPublish, setGroupPublish] = useState<UploadState | null>(null);
    const [publishFailed, setPublishFailed] = useState(false);
    const [uploadFailed, setUploadFailed] = useState(false);
    const [afterPublish, setAfterPublish] = useState<GroupState | null | undefined>(undefined);
    const [catalogSince, setCatalogSince] = useState(0);
    const create = useCreateCosmetic();
    const [confirmClose, setConfirmClose] = useState(false);
    const publishGroup = useAdminMutation<number>((id) => ({
        method: "POST",
        path: "/cosmetics/manage/update",
        body: { cosmetic_id: id, enabled: true },
    }));

    const isEmote = type === "emote";
    const isNameplate = type === "nameplate";
    const grouped = withVariants && !isEmote;
    const shownDrafts = grouped ? drafts : drafts.slice(0, 1);
    const allDone = shownDrafts.every((draft) => states[draft.key] === "done");
    const anyDone = shownDrafts.some((draft) => states[draft.key] === "done");
    const groupUnknown = grouped && type !== null && !anyDone && !catalogCheckedSince(catalog, catalogSince);
    // The backend finds groups by name and type, so a taken name adds to it.
    const found = grouped && type && catalog.data ? findUploadGroup(catalog.data, type, name) : null;
    const existingVariants = found?.unit?.variants ?? [];
    const uploading = Object.values(states).includes("busy") || groupPublish === "busy";
    const liveGroup = found ? groupState(found) : null;
    const targetGroup = anyDone ? joined : liveGroup;
    const visibility = uploadVisibility(type ?? "", targetGroup, publishNow);
    const shownGroup = afterPublish === undefined ? targetGroup : afterPublish;
    const saleHint = groupUnknown
        ? "Checking the library to see whether this group is already on sale."
        : grouped && afterPublish === null
          ? UNCHECKED_SALE_HINT
          : uploadSaleHint(
                grouped ? shownGroup : null,
                allDone,
                !shownGroup || shownGroup.enabled || (!allDone && !uploadFailed && visibility.publishGroup),
                allDone && publishFailed,
            );
    const finished = allDone && (!visibility.publishGroup || groupPublish === "done");
    const slotError = type ? validateSlots(type, isEmote ? [] : slots) : null;
    const effectGuess = useMemo(() => {
        if (type !== "effect") return null;
        const ready = shownDrafts.map((draft) => reports[draft.key]);
        if (ready.some((report) => report === null || report === undefined || report === "busy")) return null;
        const checked = ready as FileReport[];
        const readable = checked.every((report) => report.effectContent !== undefined && !report.invalid && report.problems.length === 0);
        return inferEffectSlots(
            readable
                ? {
                      trails: checked.some((report) => report.effectContent?.trails),
                      moments: checked.some((report) => report.effectContent?.moments),
                  }
                : null,
        );
    }, [type, shownDrafts, reports]);
    const guessedSlots = effectGuess ? effectGuess.slots.join(",") : null;
    useEffect(() => {
        if (type !== "effect" || slotsPicked) return;
        setSlots(guessedSlots ? (guessedSlots.split(",") as BodySlot[]) : []);
    }, [type, guessedSlots, slotsPicked]);

    const onReport = useCallback(
        (key: string, report: ReportState) => setReports((all) => (all[key] === report ? all : { ...all, [key]: report })),
        [],
    );
    const onAutoCover = useCallback(
        (key: string, cover: AutoCover) => setAutoCovers((all) => (all[key] === cover ? all : { ...all, [key]: cover })),
        [],
    );

    const sourceDraft = (draft: Draft) =>
        draft.reuse.startsWith("draft:") ? drafts.find((other) => other.key === draft.reuse.slice(6)) : undefined;
    const sourceCosmetic = (draft: Draft) =>
        draft.reuse.startsWith("cosmetic:")
            ? existingVariants.find((variant) => variant.id === Number(draft.reuse.slice(9)))
            : undefined;
    const bundleKeysFor = (draft: Draft) => reportKeys(reports[sourceDraft(draft)?.key ?? draft.key]);
    const sourceOf = (draft: Draft): PreviewSource | null => {
        const files = sourceDraft(draft)?.files ?? draft.files;
        return files.length ? files : (sourceCosmetic(draft)?.url ?? null);
    };
    const coverRequest = (draft: Draft): CoverRequest | null => {
        const source = sourceOf(draft);
        if (!type || !source || (preset === CUSTOM && !draft.view) || states[draft.key] === "done") return null;
        return {
            source,
            type,
            variantKey: draft.variantKey.trim() || null,
            skipPlayer,
            seconds: isNameplate ? null : coverSeconds,
            bodySlot: slots[0] ?? null,
            slim: draft.view?.slim ?? draft.model === "slim",
            preset,
            camera: draft.view?.camera,
        };
    };
    const coverFor = (draft: Draft) => draft.cover ?? autoCovers[draft.key]?.file ?? null;
    const makingCovers = shownDrafts.some((draft) => coverRequest(draft) && autoCovers[draft.key]?.busy !== false);
    const missingCover = shownDrafts.some((draft) => states[draft.key] !== "done" && !coverFor(draft));

    const draftProblems = (draft: Draft) => {
        const others = shownDrafts.filter((other) => other.key !== draft.key).map((other) => other.variantKey.trim());
        const taken = [...others, ...existingVariants.map((variant) => variant.variant_key)];
        return [
            ...(draft.reuse ? [] : reportProblems(reports[draft.key])),
            ...variantKeyProblems(type ?? "", draft.variantKey, bundleKeysFor(draft), grouped ? taken : []),
        ];
    };

    const stepValid = [
        type !== null,
        name.trim() !== "" && (type === "effect" || slotError === null) && !groupUnknown,
        shownDrafts.every(
            (draft) =>
                (type !== "effect" || slotError === null) &&
                (draft.reuse || draft.files.length > 0) &&
                (!grouped || draft.label.trim()) &&
                reports[draft.key] !== "busy" &&
                (draft.reuse !== "" || !reportInvalid(reports[draft.key])) &&
                draftProblems(draft).length === 0,
        ),
        true,
    ];

    const goTo = (next: number) => {
        if (next === 1 || next === 3) {
            setCatalogSince(Date.now());
            void catalog.refetch();
        }
        setStep(next);
    };

    // The footer's Next submits the step's form, so Enter in a field advances too.
    const submitStep = (event: FormEvent) => {
        event.preventDefault();
        if (stepValid[step]) goTo(step + 1);
    };

    const patchDraft = (key: string, patch: Partial<Draft>) =>
        setDrafts((all) => all.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));

    const uploadAll = async () => {
        if (groupUnknown) return;
        const group = targetGroup;
        if (!anyDone) setJoined(liveGroup);
        const plan = uploadVisibility(type!, group, publishNow);
        const baseOrder = existingVariants.length ? Math.max(...existingVariants.map((v) => v.variant_order)) + 1 : 0;
        const created = { ...createdIds };
        for (const [index, draft] of shownDrafts.entries()) {
            if (states[draft.key] === "done") continue;
            setStates((all) => ({ ...all, [draft.key]: "busy" }));
            try {
                let file: NamedBlob | null = null;
                let assetFrom: number | undefined;
                if (draft.reuse.startsWith("draft:")) {
                    assetFrom = created[draft.reuse.slice(6)];
                    if (assetFrom === undefined) throw new Error("The variant it shares a file with hasn't uploaded yet.");
                } else if (draft.reuse.startsWith("cosmetic:")) {
                    assetFrom = Number(draft.reuse.slice(9));
                } else {
                    file = await prepareChecked(type!, draft);
                }
                const cover = coverFor(draft);
                const preview = autoCovers[draft.key]?.preview;
                const form = buildCreateForm(
                    {
                        type: type!,
                        name,
                        description,
                        slots: isEmote ? [] : slots,
                        group: grouped ? name : undefined,
                        variantName: draft.label,
                        variantOrder: baseOrder + index,
                        modelVariant: draft.model,
                        variantKey: draft.variantKey,
                        enabled: plan.enabled,
                        assetFrom,
                    },
                    file,
                    cover ? { blob: cover, name: cover.name } : null,
                    preview ? { blob: preview, name: preview.name } : null,
                );
                const outcome = parseUploadOutcome(await create.mutateAsync(form));
                if (outcome.cosmeticId !== null) created[draft.key] = outcome.cosmeticId;
                setCreatedIds({ ...created });
                setOutcomes((all) => ({ ...all, [draft.key]: outcome }));
                setStates((all) => ({ ...all, [draft.key]: "done" }));
            } catch (error) {
                setStates((all) => ({ ...all, [draft.key]: error as Error }));
                setUploadFailed(true);
                return;
            }
        }
        toast.success(shownDrafts.length > 1 ? `${shownDrafts.length} variants uploaded` : `${name.trim()} uploaded`);
        const publishId = group?.id ?? Object.values(created)[0];
        if (plan.publishGroup && group && publishId !== undefined && groupPublish !== "done") {
            setGroupPublish("busy");
            let result: UploadState;
            try {
                await publishGroup.mutateAsync(publishId);
                result = "done";
            } catch (error) {
                result = error as Error;
            }
            setAfterPublish(groupAfterPublish(await catalog.refetch(), publishId, group, result === "done"));
            setGroupPublish(result);
            setPublishFailed(result !== "done");
        }
    };

    // Once files are picked, closing asks first so a stray click doesn't lose them.
    const started = drafts.some((draft) => draft.files.length || draft.cover) && !allDone;
    const requestClose = () => (started && !uploading ? setConfirmClose(true) : !uploading && onClose());

    const preview = shownDrafts.find((draft) => draft.key === previewKey) ?? shownDrafts[0];
    const previewSource = sourceOf(preview);
    const shownKey = preview.variantKey.trim();
    const previewColorways = reportColorways(reports[sourceDraft(preview)?.key ?? preview.key]);

    const draftSummary = (draft: Draft) => {
        const source = sourceDraft(draft);
        if (source) return `Same file as ${source.label.trim() || "an earlier variant"}`;
        const cosmetic = sourceCosmetic(draft);
        if (cosmetic) return `Same file as ${variantLabel(cosmetic)}`;
        return pickedSummary(draft);
    };

    const reuseOptions = (draft: Draft, index: number) => [
        ...shownDrafts
            .slice(0, index)
            .filter((other) => !other.reuse && other.files.length)
            .map((other) => ({ value: `draft:${other.key}`, label: `Same file as ${other.label.trim() || "an earlier variant"}` })),
        ...existingVariants.map((variant) => ({
            value: `cosmetic:${variant.id}`,
            label: `Same file as ${variantLabel(variant)}`,
        })),
    ].filter((option) => option.value !== `draft:${draft.key}`);

    const uploadLabel = uploading
        ? "Uploading…"
        : allDone
          ? afterPublish?.enabled
              ? "Try the store update again"
              : "Make the group live"
          : makingCovers
            ? "Making covers…"
            : missingCover
              ? "Add the missing covers"
              : Object.keys(states).length
              ? "Retry the rest"
              : `Upload ${shownDrafts.length > 1 ? `${shownDrafts.length} variants` : isEmote ? "emote" : "cosmetic"}`;

    return (
        <DialogContent
            className="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-5xl"
            onEscapeKeyDown={(event) => {
                event.preventDefault();
                requestClose();
            }}
            onInteractOutside={(event) => {
                event.preventDefault();
                requestClose();
            }}
            showCloseButton={false}
        >
            <Button variant="ghost" size="icon-sm" className="absolute top-3 right-3" onClick={requestClose} disabled={uploading} aria-label="Close">
                <X />
            </Button>
            <DialogHeader className="border-b p-4 pr-12">
                <DialogTitle>New cosmetic</DialogTitle>
                <DialogDescription>
                    A new cosmetic isn't on sale until you price it from Store → Products, but a variant added to a group that's already on sale
                    is sold with it.
                </DialogDescription>
                <ol className="mt-2 flex flex-wrap items-center gap-2 text-sm" aria-label="Steps">
                    {STEPS.map((label, index) => (
                        <li key={label} className="flex items-center gap-2">
                            {index > 0 && <span className="h-px w-6 bg-border" aria-hidden />}
                            <button
                                type="button"
                                // Only steps already reached can be jumped back to.
                                disabled={index >= step || uploading || anyDone}
                                onClick={() => goTo(index)}
                                aria-current={index === step ? "step" : undefined}
                                className={cn(
                                    "flex items-center gap-1.5 rounded-full px-3 py-1 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                                    index === step
                                        ? "bg-primary font-medium text-primary-foreground"
                                        : index < step
                                          ? "bg-muted hover:bg-accent"
                                          : "text-muted-foreground",
                                )}
                            >
                                {index < step ? <Check className="size-3.5" aria-label="Done:" /> : <span>{index + 1}</span>}
                                {label}
                            </button>
                        </li>
                    ))}
                </ol>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto p-4">
                {step === 0 && (
                    <Step title="What are you making?" hint="Pick a type; the next steps adapt to it.">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                            {ORDERED_TYPES.map((t) => (
                                <button
                                    key={t}
                                    type="button"
                                    aria-pressed={t === type}
                                    onClick={() => {
                                        if (t !== type) {
                                            setSlots(t === "effect" ? [] : DEFAULT_SLOTS[t]);
                                            setSlotsPicked(false);
                                            setDrafts(drafts.map((draft) => ({ ...draft, reuse: "" })));
                                        }
                                        setType(t);
                                        goTo(1);
                                    }}
                                    className={cn(
                                        "rounded-xl border p-4 text-left transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                                        t === type ? "border-primary bg-primary/10" : "hover:border-foreground/30",
                                    )}
                                >
                                    <div className="font-medium">{kindLabel(t)}</div>
                                    <div className="mt-1 text-xs text-muted-foreground">{typeHint(t)}</div>
                                </button>
                            ))}
                        </div>
                    </Step>
                )}

                {step === 1 && type && (
                    <Step title="Name it" hint="Players see the name and description in the store and wardrobe.">
                        <form id={STEP_FORM} onSubmit={submitStep} className="flex max-w-2xl flex-col gap-4">
                            <Field label="Name">
                                <input
                                    value={name}
                                    onChange={(event) => setName(event.target.value)}
                                    placeholder={isNameplate ? "Gold Nameplate" : type === "effect" ? "Spark Trail" : "Pride Cape"}
                                    autoFocus
                                    className={inputClass}
                                />
                            </Field>
                            <Field label="Description (optional)">
                                <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} className={inputClass} />
                            </Field>
                            {!isEmote && (
                                <>
                                    <fieldset className="flex flex-col gap-2 text-sm">
                                        <legend className="mb-2 font-medium">Does it come in variants?</legend>
                                        <div className="grid gap-2 sm:grid-cols-2">
                                            <Choice active={!withVariants} onClick={() => setWithVariants(false)} title="No, just one" hint="A single file." />
                                            <Choice
                                                active={withVariants}
                                                onClick={() => setWithVariants(true)}
                                                title="Yes, several variants"
                                                hint={
                                                    isNameplate
                                                        ? "E.g. colorways from one bundle. Players buy it once and pick a variant."
                                                        : "E.g. colors, or slim/wide arms. Players buy it once and pick a variant."
                                                }
                                            />
                                        </div>
                                    </fieldset>
                                    {found && (
                                        <p className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm" role="status">
                                            {existingVariants.length
                                                ? `A ${type} called “${found.group.name}” already has ${existingVariants.length} variant(s). The ones you add here join it.`
                                                : `A ${type} group called “${found.group.name}” already exists. The variants you add here join it.`}
                                        </p>
                                    )}
                                    {groupUnknown && (
                                        <GroupCheck
                                            type={type}
                                            error={catalog.isError ? catalog.error : null}
                                            retrying={catalog.isFetching}
                                            onRetry={() => void catalog.refetch()}
                                        />
                                    )}
                                    {type !== "effect" && (
                                        <Advanced summary={`Body slots: ${slots.join(", ") || "none"}`} hint={`The defaults for ${type}; change only if needed.`}>
                                            <CheckList items={slotItems(type)} selected={slots as string[]} onChange={(next) => setSlots(next as BodySlot[])} />
                                            {slotError && <p className="text-sm text-destructive">{slotError}</p>}
                                        </Advanced>
                                    )}
                                </>
                            )}
                            {visibility.hint && !groupUnknown && (
                                <div className="flex flex-col gap-1">
                                    {visibility.toggle && <Toggle label={visibility.toggle} checked={publishNow} onChange={setPublishNow} />}
                                    <p className="text-xs text-muted-foreground">{visibility.hint}</p>
                                </div>
                            )}
                        </form>
                    </Step>
                )}

                {step === 2 && type && (
                    <Step title={grouped ? "Add the variants" : "Pick the file"} hint={fileHint(type)}>
                        <div className="grid gap-6 md:grid-cols-[1fr_22rem]">
                            <form id={STEP_FORM} onSubmit={submitStep} className="flex flex-col gap-3">
                                {type === "effect" && (
                                    <fieldset className="flex flex-col gap-2 rounded-xl border p-3 text-sm">
                                        <legend className="px-1 font-medium">Body slots: {slots.join(", ") || "none"}</legend>
                                        <CheckList
                                            items={slotItems(type)}
                                            selected={slots as string[]}
                                            onChange={(next) => {
                                                setSlotsPicked(true);
                                                setSlots(next as BodySlot[]);
                                            }}
                                        />
                                        {effectGuess === null && (
                                            <p className="text-xs text-muted-foreground">Add the file and the slot is picked from what's in it.</p>
                                        )}
                                        {effectGuess?.hint && !slotsPicked && (
                                            <p className={cn("text-xs", effectGuess.needsChoice ? "text-amber-400" : "text-muted-foreground")}>{effectGuess.hint}</p>
                                        )}
                                        {slotError && <p className="text-sm text-destructive">{slotError}</p>}
                                    </fieldset>
                                )}
                                {shownDrafts.map((draft, index) => (
                                    <DraftCard
                                        key={draft.key}
                                        type={type}
                                        draft={draft}
                                        index={index}
                                        grouped={grouped}
                                        selected={preview.key === draft.key}
                                        removable={grouped && drafts.length > 1}
                                        reuseOptions={isNameplate && grouped ? reuseOptions(draft, index) : []}
                                        bundleKeys={bundleKeysFor(draft)}
                                        suggestions={keySuggestions(bundleKeysFor(draft), reports[sourceDraft(draft)?.key ?? draft.key])}
                                        problems={draftProblems(draft)}
                                        onSelect={() => setPreviewKey(draft.key)}
                                        onPatch={(patch) => patchDraft(draft.key, patch)}
                                        onRemove={() =>
                                            setDrafts(
                                                drafts
                                                    .filter((d) => d.key !== draft.key)
                                                    .map((d) => (d.reuse === `draft:${draft.key}` ? { ...d, reuse: "" } : d)),
                                            )
                                        }
                                        onReport={onReport}
                                    />
                                ))}
                                {grouped && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="w-fit"
                                        onClick={() => {
                                            const next = newDraft();
                                            setDrafts([...drafts, next]);
                                            setPreviewKey(next.key);
                                        }}
                                    >
                                        <Plus />
                                        Add another variant
                                    </Button>
                                )}
                            </form>
                            <div className="flex flex-col gap-3">
                                <span className="text-sm font-medium">Preview{grouped && preview.label ? `: ${preview.label}` : ""}</span>
                                <CosmeticPreview
                                    source={previewSource}
                                    type={type}
                                    bodySlot={slots[0] ?? previewSlot(type)}
                                    className="aspect-square w-full"
                                    preset={preset}
                                    frozenAt={isNameplate ? null : coverSeconds}
                                    skipPlayer={skipPlayer}
                                    variantKey={isNameplate ? shownKey || null : null}
                                    colorway={shownKey && previewColorways.includes(shownKey) ? shownKey : undefined}
                                    onCoverBlob={(blob, view) => void adoptCover(blob, (cover) => patchDraft(preview.key, { cover, view: view ?? null })).then(setCaptureProblems)}
                                />
                                {captureProblems.length > 0 && <ProblemList problems={captureProblems} />}
                                <SkipPlayerToggle type={type} value={skipPlayer} onChange={setSkipPicked} />
                                <PresetPicker type={type} slot={slots[0]} value={preset} onChange={setPreset} />
                                <p className="text-xs text-muted-foreground">
                                    A cover is made from the preview and shown on the next step. To pick the frame yourself, press Save as cover
                                    {grouped ? ` for ${preview.label.trim() || "this variant"}` : ""} or add a PNG.
                                </p>
                                {!isNameplate && <FramePicker value={coverSeconds} onChange={setCoverSeconds} />}
                            </div>
                        </div>
                    </Step>
                )}

                {step === 3 && type && (
                    <Step title={allDone ? "Uploaded" : "Review and upload"} hint={saleHint}>
                        <div className="flex max-w-3xl flex-col gap-4">
                            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
                                <dt className="text-muted-foreground">Type</dt>
                                <dd>{kindLabel(type)}</dd>
                                <dt className="text-muted-foreground">Name</dt>
                                <dd>{name.trim()}</dd>
                                {!isEmote && (
                                    <>
                                        <dt className="text-muted-foreground">Slots</dt>
                                        <dd>{slots.join(", ")}</dd>
                                    </>
                                )}
                                {visibility.summary && (
                                    <>
                                        <dt className="text-muted-foreground">Visibility</dt>
                                        <dd>{visibility.summary}</dd>
                                    </>
                                )}
                            </dl>
                            <ul className="flex flex-col divide-y rounded-xl border">
                                {shownDrafts.map((draft) => (
                                    <ReviewRow
                                        key={draft.key}
                                        draft={draft}
                                        title={grouped ? draft.label : name.trim()}
                                        summary={draftSummary(draft)}
                                        state={states[draft.key]}
                                        outcome={outcomes[draft.key] ?? null}
                                        showCover={states[draft.key] !== "done"}
                                        request={coverRequest(draft)}
                                        onAutoCover={onAutoCover}
                                        onCover={(cover) => patchDraft(draft.key, { cover, view: null })}
                                    />
                                ))}
                            </ul>
                            {groupUnknown && (
                                <GroupCheck
                                    type={type}
                                    error={catalog.isError ? catalog.error : null}
                                    retrying={catalog.isFetching}
                                    onRetry={() => void catalog.refetch()}
                                />
                            )}
                            {allDone && groupPublish instanceof Error && (
                                <div className="flex flex-col gap-2">
                                    <p className="text-sm text-amber-400">{publishProblem(afterPublish ?? null)}</p>
                                    <ProblemBanner error={groupPublish} />
                                </div>
                            )}
                        </div>
                    </Step>
                )}
            </div>

            <div className="flex justify-between gap-2 border-t p-4">
                {step > 0 && !uploading && !anyDone ? (
                    <Button variant="outline" onClick={() => goTo(step - 1)}>
                        <ArrowLeft />
                        Back
                    </Button>
                ) : (
                    <span />
                )}
                {step === 3 ? (
                    finished ? (
                        <Button onClick={onClose}>
                            <Check />
                            Done
                        </Button>
                    ) : (
                        <Button onClick={() => void uploadAll()} disabled={uploading || makingCovers || (missingCover && !allDone) || groupUnknown}>
                            <Upload />
                            {uploadLabel}
                        </Button>
                    )
                ) : (
                    step > 0 && (
                        <Button type="submit" form={STEP_FORM} disabled={!stepValid[step]}>
                            Next
                            <ArrowRight />
                        </Button>
                    )
                )}
            </div>

            <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Discard this cosmetic?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {anyDone ? "What was already uploaded stays in the library; the rest is lost." : "The files you picked aren't kept."}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Keep editing</AlertDialogCancel>
                        <AlertDialogAction variant="destructive" onClick={onClose}>
                            Discard
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </DialogContent>
    );
}

function ReviewRow({
    draft,
    title,
    summary,
    state,
    outcome,
    showCover,
    request,
    onAutoCover,
    onCover,
}: {
    draft: Draft;
    title: string;
    summary: string;
    state: UploadState | undefined;
    outcome: UploadOutcome | null;
    showCover: boolean;
    request: CoverRequest | null;
    onAutoCover: (key: string, cover: AutoCover) => void;
    onCover: (cover: File | null) => void;
}) {
    const auto = useAutoCover(request);
    useEffect(() => onAutoCover(draft.key, auto), [draft.key, auto, onAutoCover]);

    return (
        <li className="flex flex-col gap-2 px-4 py-3 text-sm">
            <div className="flex items-center gap-3">
                <span className="font-medium">{title}</span>
                {draft.model && <Badge>{draft.model}</Badge>}
                {draft.variantKey.trim() && <Badge tone="blue">{draft.variantKey.trim()}</Badge>}
                <span className="truncate text-xs text-muted-foreground">{summary}</span>
                <span className="ml-auto shrink-0" aria-live="polite">
                    {state === "done" ? (
                        <Badge tone="green">Uploaded</Badge>
                    ) : state === "busy" ? (
                        <Badge tone="blue">Uploading…</Badge>
                    ) : state instanceof Error ? (
                        <Badge tone="red">Failed</Badge>
                    ) : (
                        <Badge>Ready</Badge>
                    )}
                </span>
            </div>
            {showCover && <AutoCoverPicker manual={draft.cover} auto={auto} onChange={onCover} />}
            {state instanceof Error && <ProblemBanner error={state} />}
            <OutcomeNotes outcome={outcome} />
        </li>
    );
}

function DraftCard({
    type,
    draft,
    index,
    grouped,
    selected,
    removable,
    reuseOptions,
    bundleKeys,
    suggestions,
    problems,
    onSelect,
    onPatch,
    onRemove,
    onReport,
}: {
    type: CosmeticType;
    draft: Draft;
    index: number;
    grouped: boolean;
    selected: boolean;
    removable: boolean;
    reuseOptions: { value: string; label: string }[];
    bundleKeys: string[];
    suggestions: string[];
    problems: string[];
    onSelect: () => void;
    onPatch: (patch: Partial<Draft>) => void;
    onRemove: () => void;
    onReport: (key: string, report: ReportState) => void;
}) {
    const report = useBundleReport(type, draft.reuse ? NOTHING : draft);
    useEffect(() => onReport(draft.key, report), [draft.key, report, onReport]);
    const skinned = type !== "nameplate" && type !== "effect";

    return (
        <div
            onFocusCapture={onSelect}
            onClick={onSelect}
            className={cn("flex flex-col gap-3 rounded-xl border p-3", selected && "border-primary/60")}
        >
            {(grouped || needsVariantKey(type, grouped)) && (
                <div className="flex flex-wrap items-end gap-3">
                    {grouped && (
                        <Field label={`Variant ${index + 1} label`}>
                            <input
                                value={draft.label}
                                onChange={(event) => onPatch({ label: event.target.value })}
                                placeholder={["Red", "Blue", "Green"][index % 3]}
                                className={inputClass}
                            />
                        </Field>
                    )}
                    {needsVariantKey(type, grouped) && (
                        <VariantKeyField type={type} value={draft.variantKey} onChange={(variantKey) => onPatch({ variantKey })} suggestions={suggestions} />
                    )}
                    {grouped && skinned && (
                        <Field label="Skin model">
                            <OptionSelect value={draft.model} onChange={(model) => onPatch({ model: model as Draft["model"] })} options={SKIN_MODELS} />
                        </Field>
                    )}
                    {removable && (
                        <Button type="button" variant="ghost" size="icon" onClick={onRemove} aria-label={`Remove variant ${index + 1}`} className="mb-0.5">
                            <Trash2 />
                        </Button>
                    )}
                </div>
            )}
            {reuseOptions.length > 0 && (
                <Field label="File">
                    <OptionSelect value={draft.reuse} onChange={(reuse) => onPatch({ reuse })} options={[{ value: "", label: "Its own file" }, ...reuseOptions]} />
                </Field>
            )}
            {!draft.reuse && <FilePicker type={type} picked={draft} onChange={(picked) => onPatch(picked)} />}
            <BundleNotes report={draft.reuse ? null : report} problems={problems} keys={draft.reuse ? [] : bundleKeys} />
            <Advanced summary={draft.cover ? "Cover: your own PNG" : "Cover"} hint="Otherwise it's made from the preview.">
                <CoverPicker file={draft.cover} onChange={(cover) => onPatch({ cover, view: null })} optional />
            </Advanced>
        </div>
    );
}

function Step({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-4">
            <div>
                <h2 className="text-lg font-semibold">{title}</h2>
                <p className="text-sm text-muted-foreground">{hint}</p>
            </div>
            {children}
        </div>
    );
}

function Choice({ active, onClick, title, hint }: { active: boolean; onClick: () => void; title: string; hint: string }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                "rounded-xl border p-3 text-left transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                active ? "border-primary bg-primary/10" : "hover:border-foreground/30",
            )}
        >
            <div className="font-medium">{title}</div>
            <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
        </button>
    );
}
