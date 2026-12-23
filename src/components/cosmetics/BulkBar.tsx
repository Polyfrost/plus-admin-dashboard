import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, ImageOff, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { STORE_KEY, useAdminMutation, type CosmeticUnit } from "@/lib/store-api";
import { isAnimated } from "@/lib/cosmetics";
import { useCoverMaker, useCoverUpload, type MakeOptions } from "@/components/preview/coverMaker";
import { PRESETS, defaultPreset } from "@/components/preview/presets";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, OptionSelect } from "@/components/store/shared";
import { Button } from "@/components/ui/button";
import { variantLabel } from "./upload";

/** Matches no query: a run refreshes the catalogue once, at its end. */
const LATER = ["bulk"];

type Asking = "disable" | "rerender" | "clear";
type Parts = NonNullable<MakeOptions["parts"]>;

interface Job {
    name: string;
    work: (signal: AbortSignal) => Promise<unknown>;
}

interface Run {
    label: string;
    done: number;
    total: number;
    failed: string[];
    running: boolean;
}

const PARTS: { value: Parts; label: string }[] = [
    { value: "both", label: "Covers and animated previews" },
    { value: "preview", label: "Animated previews only" },
    { value: "cover", label: "Covers only" },
];

/** Acts on every selected cosmetic, one at a time. */
export function BulkBar({
    units,
    total,
    onSelectAll,
    onClear,
    onClose,
}: {
    units: CosmeticUnit[];
    total: number;
    onSelectAll: () => void;
    onClear: () => void;
    onClose: () => void;
}) {
    const queryClient = useQueryClient();
    const update = useAdminMutation<{ cosmetic_id: number; enabled: boolean }>(
        (body) => ({ method: "POST", path: "/cosmetics/manage/update", body }),
        LATER,
    );
    const upload = useCoverUpload(LATER);
    const make = useCoverMaker(LATER);
    const [asking, setAsking] = useState<Asking | null>(null);
    const [parts, setParts] = useState<Parts>("both");
    const [preset, setPreset] = useState("");
    const [run, setRun] = useState<Run | null>(null);
    const abort = useRef<AbortController | null>(null);
    useEffect(() => () => abort.current?.abort(), []);

    const start = async (label: string, jobs: Job[]) => {
        setAsking(null);
        if (!jobs.length) {
            toast.info("Nothing to change");
            return;
        }
        const { signal } = (abort.current = new AbortController());
        const state: Run = { label, done: 0, total: jobs.length, failed: [], running: true };
        setRun({ ...state });
        for (const job of jobs) {
            if (signal.aborted) break;
            try {
                await job.work(signal);
            } catch (error) {
                if (signal.aborted) break;
                state.failed = [...state.failed, `${job.name}: ${(error as Error).message}`];
            }
            state.done++;
            setRun({ ...state });
        }
        setRun({ ...state, running: false });
        void queryClient.invalidateQueries({ queryKey: [STORE_KEY] });
        const summary = `${label}: ${state.done - state.failed.length} of ${state.total} done`;
        if (state.failed.length || signal.aborted) toast.warning(summary);
        else toast.success(summary);
    };

    const setEnabled = (enabled: boolean) =>
        start(
            enabled ? "Enabling" : "Disabling",
            units
                .filter((unit) => unit.enabled !== enabled)
                .map((unit) => ({ name: unit.name, work: () => update.mutateAsync({ cosmetic_id: unit.first.id, enabled }) })),
        );
    const variants = units.flatMap((unit) =>
        unit.variants.map((variant) => ({ variant, name: unit.variants.length > 1 ? `${unit.name}, ${variantLabel(variant)}` : unit.name })),
    );
    const rerender = () =>
        start(
            "Rerendering",
            variants.map(({ variant, name }) => ({
                name,
                work: (signal) => make(variant, { preset: preset || defaultPreset(variant.type, variant.slots?.[0]), parts, signal }),
            })),
        );
    const clearPreviews = () =>
        start(
            "Removing animated previews",
            variants
                .filter(({ variant }) => variant.preview_url)
                .map(({ variant, name }) => ({ name, work: () => upload.mutateAsync({ id: variant.id, clearPreview: true }) })),
        );

    const count = units.length;
    const busy = run?.running ?? false;
    const off = busy || !count;
    const cancel = () => setAsking(null);

    return (
        <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm" role="region" aria-label="Bulk actions">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium" aria-live="polite">
                    {count} selected
                </span>
                <Button size="sm" variant="ghost" disabled={busy || count === total} onClick={onSelectAll}>
                    Select all shown ({total})
                </Button>
                <Button size="sm" variant="ghost" disabled={off} onClick={onClear}>
                    Clear
                </Button>
                <Button size="sm" variant="outline" disabled={off} onClick={() => void setEnabled(true)}>
                    <Eye />
                    Enable selected ({count})
                </Button>
                <Button size="sm" variant="outline" disabled={off} onClick={() => setAsking("disable")}>
                    <EyeOff />
                    Disable selected ({count})
                </Button>
                <Button size="sm" variant="outline" disabled={off} onClick={() => setAsking("rerender")}>
                    <RefreshCw />
                    Rerender selected ({count})
                </Button>
                <Button size="sm" variant="outline" disabled={off || !units.some(isAnimated)} onClick={() => setAsking("clear")}>
                    <ImageOff />
                    Remove animations ({units.filter(isAnimated).length})
                </Button>
                <Button size="sm" variant="ghost" className="ml-auto" disabled={busy} onClick={onClose}>
                    <X />
                    Done
                </Button>
            </div>

            {run && (
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-3">
                        <progress value={run.done} max={run.total} aria-label={run.label} className="h-1.5 flex-1 accent-primary" />
                        <span className="text-xs text-muted-foreground tabular-nums" role="status">
                            {run.label}: {run.done} of {run.total}
                            {run.failed.length > 0 && `, ${run.failed.length} with problems`}
                        </span>
                        {run.running && (
                            <Button size="sm" variant="ghost" onClick={() => abort.current?.abort()}>
                                Stop
                            </Button>
                        )}
                    </div>
                    {run.failed.length > 0 && (
                        <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-xs text-destructive">
                            {run.failed.map((line, i) => (
                                <li key={i}>{line}</li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            <ConfirmDialog
                open={asking === "disable"}
                onCancel={cancel}
                onConfirm={() => void setEnabled(false)}
                title={`Disable ${count} selected?`}
                description="They leave the store and the client, every variant included. Owners keep them, and you can enable them again any time."
                action="Disable"
            />
            <ConfirmDialog
                open={asking === "clear"}
                onCancel={cancel}
                onConfirm={() => void clearPreviews()}
                title="Remove the animated previews?"
                description="Covers stay. You can render the animations again any time."
                action="Remove"
            />
            <ConfirmDialog
                open={asking === "rerender"}
                onCancel={cancel}
                onConfirm={() => void rerender()}
                title={`Rerender ${count} selected?`}
                description={`Draws ${variants.length} ${variants.length === 1 ? "variant" : "variants"} here in your browser and replaces what's stored, hand-made covers included. Keep this page open until it's done.`}
                action="Rerender"
                destructive={false}
            >
                <Field label="Render">
                    <OptionSelect<Parts> value={parts} onChange={setParts} options={PARTS} />
                </Field>
                <Field label="Camera preset">
                    <OptionSelect
                        value={preset}
                        onChange={setPreset}
                        options={[{ value: "", label: "Suggested for each kind" }, ...PRESETS.map(({ id, label }) => ({ value: id, label }))]}
                    />
                </Field>
            </ConfirmDialog>
        </div>
    );
}
