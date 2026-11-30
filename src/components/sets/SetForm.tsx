import { useState } from "react";
import { Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { Field, PayloadPreview, Toggle, fromLocalInput, inputClass, toLocalInput } from "@/components/store/shared";
import { Advanced } from "@/components/cosmetics/upload";
import { Button } from "@/components/ui/button";
import { RequirementEditor } from "@/components/sets/RequirementEditor";
import { AnalysisTable, IssueList, OutcomeNotes, ProblemBanner } from "@/components/IssueList";
import { useEffectCheck } from "@/components/sets/useEffectCheck";
import {
    MAX_REQUIREMENTS,
    MAX_SET_NAME,
    buildSetBody,
    draftFromSet,
    effectOutcome,
    emptyDraft,
    repeatWarning,
    useSaveSet,
    useUploadSetEffect,
    type CatalogWithKeys,
    type EffectOutcome,
    type SetInfo,
} from "@/lib/sets-api";

export function SetForm({
    initial,
    catalog,
    onSaved,
}: {
    initial?: SetInfo;
    catalog: CatalogWithKeys | undefined;
    onSaved?: () => void;
}) {
    const [draft, setDraft] = useState(() => (initial ? draftFromSet(initial) : emptyDraft()));
    const [attempted, setAttempted] = useState(false);
    const [effect, setEffect] = useState<File | null>(null);
    const [fileKey, setFileKey] = useState(0);
    const save = useSaveSet();
    const upload = useUploadSetEffect();
    const [outcome, setOutcome] = useState<EffectOutcome | null>(null);

    const built = buildSetBody(draft);
    const repeat = repeatWarning(
        catalog,
        draft.requirements.flatMap((requirement) =>
            requirement.kind === "cosmetic" && requirement.cosmeticId != null
                ? [{ cosmetic_id: requirement.cosmeticId }]
                : [],
        ),
    );
    const check = useEffectCheck(effect);
    const patch = (next: Partial<typeof draft>) => setDraft({ ...draft, ...next });

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                setAttempted(true);
                if (!built.ok || check.blocked) return;
                upload.reset();
                setOutcome(null);
                save.mutate(
                    { id: initial?.id, body: built.body },
                    {
                        onSuccess: (result) => {
                            const saved = result as SetInfo;
                            if (!initial) {
                                setDraft(emptyDraft());
                                setEffect(null);
                                setFileKey(fileKey + 1);
                                setAttempted(false);
                            }
                            toast.success(initial ? "Set saved" : `${saved?.name ?? "Set"} created`);
                            if (effect && saved?.id != null) {
                                // Stays open until the effect is in, so a failure or warnings can be read.
                                upload.mutate(
                                    { setId: saved.id, file: effect },
                                    {
                                        onSuccess: (data) => {
                                            const next = effectOutcome(data);
                                            setOutcome(next);
                                            if (!next.warnings.length) onSaved?.();
                                        },
                                    },
                                );
                            } else {
                                onSaved?.();
                            }
                        },
                    },
                );
            }}
            className="flex flex-col gap-4"
        >
            <Field label="Name" help="Players see this when they discover the set.">
                <input
                    value={draft.name}
                    onChange={(event) => patch({ name: event.target.value })}
                    maxLength={MAX_SET_NAME}
                    placeholder="Night Watch"
                    autoFocus={!initial}
                    aria-invalid={attempted && !draft.name.trim()}
                    className={inputClass}
                />
            </Field>
            <Advanced
                summary={`Priority ${draft.priority || 0} · ${draft.activeFrom || draft.activeUntil ? "scheduled" : "no time limit"}`}
                open={!!initial && (!!draft.activeFrom || !!draft.activeUntil)}
            >
              <div className="flex flex-wrap gap-3">
                <Field label="Priority" help="Higher wins when more than two sets match.">
                    <input
                        type="number"
                        step={1}
                        value={draft.priority}
                        onChange={(event) => patch({ priority: event.target.value })}
                        className={inputClass}
                    />
                </Field>
                <Field label="Starts" help="Your local time. Leave empty to start now.">
                    <input
                        type="datetime-local"
                        value={toLocalInput(draft.activeFrom)}
                        onChange={(event) => patch({ activeFrom: fromLocalInput(event.target.value) })}
                        className={inputClass}
                    />
                </Field>
                <Field label="Ends" help="Leave empty to run forever.">
                    <input
                        type="datetime-local"
                        value={toLocalInput(draft.activeUntil)}
                        onChange={(event) => patch({ activeUntil: fromLocalInput(event.target.value) })}
                        className={inputClass}
                    />
                </Field>
              </div>
            </Advanced>

            <div className="flex flex-col gap-2">
                <div>
                    <div className="text-sm font-medium">
                        Requirements <span className="font-normal text-muted-foreground">{draft.requirements.length} of {MAX_REQUIREMENTS}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">The player has to wear all of them at once, each in its own slot.</p>
                </div>
                {draft.requirements.map((requirement, index) => (
                    <RequirementEditor
                        key={index}
                        index={index}
                        value={requirement}
                        catalog={catalog}
                        invalid={attempted}
                        onChange={(next) =>
                            patch({ requirements: draft.requirements.map((item, i) => (i === index ? next : item)) })
                        }
                        onRemove={
                            draft.requirements.length > 1
                                ? () => patch({ requirements: draft.requirements.filter((_, i) => i !== index) })
                                : undefined
                        }
                    />
                ))}
                <Button
                    type="button"
                    variant="outline"
                    className="w-fit"
                    disabled={draft.requirements.length >= MAX_REQUIREMENTS}
                    onClick={() => patch({ requirements: [...draft.requirements, { kind: "cosmetic", cosmeticId: null }] })}
                >
                    <Plus />
                    Add a requirement
                </Button>
                {repeat && <p className="text-sm text-amber-400">{repeat}</p>}
            </div>

            {initial ? (
                initial.effect_asset_id != null && (
                    <Toggle
                        label="Remove the effect"
                        description="The set still counts, but shows nothing."
                        checked={draft.effectAssetId === null}
                        onChange={(remove) => patch({ effectAssetId: remove ? null : initial.effect_asset_id })}
                    />
                )
            ) : (
                <Field label="Effect (optional)" help="A .zip effect bundle, 4 MiB at most. You can add it later too.">
                    <input
                        key={fileKey}
                        type="file"
                        accept=".zip,application/zip"
                        onChange={(event) => {
                            setEffect(event.target.files?.[0] ?? null);
                            setOutcome(null);
                        }}
                        className={`${inputClass} file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground`}
                    />
                </Field>
            )}

            {attempted && !built.ok && (
                <p className="text-sm text-destructive" role="alert">
                    {built.error}
                </p>
            )}
            {check.busy && (
                <p className="text-xs text-muted-foreground" role="status">
                    Checking the effect…
                </p>
            )}
            {check.problem && <p className="text-sm text-amber-400">{check.problem}</p>}
            {check.note && <p className="text-xs text-muted-foreground">{check.note}</p>}
            {check.report?.status === "invalid" && (
                <p className="text-sm text-destructive">The effect has errors, so the set can't be saved with it. Fix them, or pick another file.</p>
            )}
            <IssueList issues={check.report?.issues ?? []} />
            {check.analysis && (
                <div className="flex flex-col gap-1 text-sm">
                    <span className="text-muted-foreground">Checked in your browser:</span>
                    <AnalysisTable analysis={check.analysis} />
                </div>
            )}
            {outcome && (
                <div className="flex flex-col gap-2">
                    <p className="text-sm text-emerald-400">The set was saved and its effect uploaded.</p>
                    <OutcomeNotes outcome={outcome} />
                </div>
            )}
            <ProblemBanner error={save.error} />
            {upload.error && (
                <>
                    <p className="text-sm text-amber-400">
                        The set was saved, but we couldn't confirm its effect uploaded. Check the set's row before trying again.
                    </p>
                    <ProblemBanner error={upload.error} />
                </>
            )}

            {built.ok && <PayloadPreview body={initial ? { id: initial.id, ...built.body } : built.body} />}
            <Button type="submit" className="w-fit" disabled={save.isPending || upload.isPending || check.busy}>
                <Save />
                {save.isPending || upload.isPending ? "Saving…" : initial ? "Save changes" : "Create set"}
            </Button>
        </form>
    );
}
