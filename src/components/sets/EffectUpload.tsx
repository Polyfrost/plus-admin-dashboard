import { useMemo, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { inputClass } from "@/components/store/shared";
import { Button } from "@/components/ui/button";
import { CosmeticPreview } from "@/components/CosmeticPreview";
import { AnalysisTable, IssueList, OutcomeNotes, ProblemBanner } from "@/components/IssueList";
import { useEffectCheck } from "@/components/sets/useEffectCheck";
import { effectOutcome, useUploadSetEffect, type EffectOutcome, type SetInfo } from "@/lib/sets-api";

export function EffectUpload({ set }: { set: SetInfo }) {
    const upload = useUploadSetEffect();
    const [file, setFile] = useState<File | null>(null);
    const [outcome, setOutcome] = useState<EffectOutcome | null>(null);
    const check = useEffectCheck(file);
    const picked = useMemo(() => (file ? [file] : null), [file]);
    const source = picked ?? set.effect_url ?? null;

    return (
        <div className="grid gap-6 md:grid-cols-[1fr_20rem]">
            <div className="flex flex-col gap-2">
                <div className="font-medium">
                    {set.effect_asset_id == null ? "Upload an effect" : "Replace the effect"}
                </div>
                <p className="text-xs text-muted-foreground">
                    A .zip with manifest.json at the root and kind set to "effect". 4 MiB at most. Players wearing the
                    set get the new effect right away.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                    <input
                        aria-label="Effect bundle"
                        type="file"
                        accept=".zip,application/zip"
                        onChange={(event) => {
                            setFile(event.target.files?.[0] ?? null);
                            setOutcome(null);
                            upload.reset();
                        }}
                        className={`${inputClass} max-w-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground`}
                    />
                    <Button
                        type="button"
                        variant="outline"
                        disabled={!file || check.blocked || upload.isPending}
                        onClick={() =>
                            file &&
                            upload.mutate(
                                { setId: set.id, file },
                                {
                                    onSuccess: (data) => {
                                        setOutcome(effectOutcome(data));
                                        toast.success("Effect uploaded");
                                    },
                                },
                            )
                        }
                    >
                        <Upload />
                        {upload.isPending ? "Uploading…" : "Upload"}
                    </Button>
                </div>
                {check.busy && (
                    <p className="text-xs text-muted-foreground" role="status">
                        Checking the bundle…
                    </p>
                )}
                {check.problem && <p className="text-sm text-amber-400">{check.problem}</p>}
                {check.note && <p className="text-xs text-muted-foreground">{check.note}</p>}
                {check.report?.status === "invalid" && (
                    <p className="text-sm text-destructive">This effect can't be uploaded until the errors below are fixed.</p>
                )}
                <IssueList issues={check.report?.issues ?? []} />
                {check.analysis && !outcome && (
                    <div className="flex flex-col gap-1 text-sm">
                        <span className="text-muted-foreground">Checked in your browser:</span>
                        <AnalysisTable analysis={check.analysis} />
                    </div>
                )}
                <OutcomeNotes outcome={outcome} />
                <ProblemBanner error={upload.error} />
            </div>
            <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">{file ? "Preview of the picked file" : "Preview"}</span>
                {source ? (
                    <CosmeticPreview source={source} type="effect" bodySlot="effect_a" className="h-72 w-full" />
                ) : (
                    <p className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
                        {set.effect_asset_id == null
                            ? "This set has no effect yet. Pick a file to preview it."
                            : "The current effect has no download link, so it can't be shown here."}
                    </p>
                )}
            </div>
        </div>
    );
}
