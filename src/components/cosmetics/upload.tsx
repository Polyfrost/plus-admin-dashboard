import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { zipSync } from "fflate";
import { ChevronDown, FileUp, FolderUp, ImagePlus, RefreshCw, X } from "lucide-react";
import { useAdminMutation, type CatalogCosmetic, type CosmeticUnit } from "@/lib/store-api";
import {
    COSMETIC_TYPES,
    DEFAULT_SLOTS,
    MAX_COVER_BYTES,
    MAX_COVER_SIDE,
    SLOT_HINTS,
    bundleProblems,
    canSkipPlayer,
    coverProblems,
    formatBytes,
    hasRootManifest,
    inspectFiles,
    inspectSingle,
    isJunkPath,
    manifestVariantKeys,
    slotOptions,
    type BundleInfo,
    type CosmeticType,
    type EffectContent,
    type Issue,
    type NamedBlob,
} from "@/lib/cosmetics-api";
import { blocksUpload, checkBundle, type BundleReport as EngineReport } from "@/lib/bundle-check";
import { cn } from "@/lib/utils";
import { Field, OptionSelect, Toggle, inputClass } from "@/components/store/shared";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { IssueList } from "@/components/IssueList";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import type { AutoCover } from "@/components/preview/autoCover";
import { CUSTOM, PRESETS, defaultPreset } from "@/components/preview/presets";
import {
    CAPE_FRAME_MS,
    MIN_FRAMES,
    MODEL_FRAME_MS,
    capeSheetName,
    clampCapeMs,
    decodeAnimatedPng,
    isAnimatedPng,
    resample,
    stackFrames,
    suggestedCapeMs,
    type AnimatedPng,
} from "@/lib/sheet";

export const TYPES = COSMETIC_TYPES;

/** What to pick in the Files step, per type. */
export const fileHint = (type: CosmeticType) =>
    type === "cape"
        ? "A cape texture (.png), or a folder with the texture and its animation sheet."
        : type === "emote"
          ? "A folder or .zip with the emote's animation (.json)."
          : type === "nameplate"
            ? "A folder or .zip with manifest.json (format 1) at the root and the textures it uses."
            : type === "effect"
              ? "A folder or .zip with manifest.json (kind: effect) at the root and the files it uses."
              : "A folder or .zip with the model (.geo.json) and its texture (.png); an animation (.json) is optional. A bundle with manifest.json at the root works too.";

export const typeHint = (type: CosmeticType) =>
    type === "emote"
        ? "An animation the player performs"
        : type === "nameplate"
          ? "Shown above the player's name"
          : type === "effect"
            ? "Trails, moments and sounds"
            : `Worn on: ${DEFAULT_SLOTS[type].join(", ")}`;

export { previewSlot } from "@/lib/cosmetics-api";

export const relativePath = (file: File) =>
    (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;

export const slotItems = (type: string) =>
    slotOptions(type).map((slot) => ({ id: slot as string, label: slot, hint: SLOT_HINTS[slot] }));

export const SKIN_MODELS = [
    { value: "", label: "Any" },
    { value: "slim", label: "Slim only" },
    { value: "wide", label: "Wide only" },
];

export const variantLabel = (variant: CatalogCosmetic) =>
    `${variant.variant_name ?? variant.name ?? "Variant"} (#${variant.id})`;

function pickedEntries(files: File[]) {
    return Promise.all(
        files
            .filter((file) => !isJunkPath(relativePath(file)))
            .map(async (file) => {
                const segments = relativePath(file).split("/");
                const inner = segments.length > 1 ? segments.slice(1).join("/") : file.name;
                return { name: inner, bytes: new Uint8Array(await file.arrayBuffer()) };
            }),
    );
}

/** Zips a picked folder in the browser, dropping its top-level directory. */
async function buildBundle(files: File[]) {
    const entries = await pickedEntries(files);
    return { entries, zipped: zipSync(Object.fromEntries(entries.map((entry) => [entry.name, entry.bytes]))) };
}

/** Files picked for one upload: a single file, or a whole folder. */
export interface Picked {
    files: File[];
    folder: boolean;
}
export const NOTHING: Picked = { files: [], folder: false };

interface Prepared {
    file: NamedBlob;
    info: BundleInfo;
}

async function preparePicked(picked: Picked): Promise<Prepared> {
    if (picked.folder) {
        const { entries, zipped } = await buildBundle(picked.files);
        return {
            file: { blob: new Blob([zipped as BlobPart], { type: "application/zip" }), name: "bundle.zip" },
            info: inspectFiles(entries, zipped.length),
        };
    }
    const file = picked.files[0];
    return {
        file: { blob: file, name: file.name },
        info: inspectSingle(file.name, new Uint8Array(await file.arrayBuffer())),
    };
}

export async function prepareChecked(type: string, picked: Picked): Promise<NamedBlob> {
    const prepared = await preparePicked(picked);
    const problems = bundleProblems(type, prepared.info);
    if (problems.length) throw new Error(problems.join(" "));
    return prepared.file;
}

export interface FileReport {
    problems: string[];
    issues: Issue[];
    invalid: boolean;
    unchecked: boolean;
    variantKeys: string[];
    colorways: string[];
    manifest: boolean;
    effectContent?: EffectContent;
}
export type ReportState = FileReport | "busy" | null;

async function reportFor(type: string, picked: Picked): Promise<FileReport> {
    const { file, info } = await preparePicked(picked);
    const manifest = hasRootManifest(info);
    const base: FileReport = {
        problems: bundleProblems(type, info),
        issues: [],
        invalid: false,
        unchecked: false,
        variantKeys: type === "nameplate" && manifest ? manifestVariantKeys(info.manifest) : [],
        colorways: [],
        manifest,
    };
    if (base.problems.length) return base;
    let engine: EngineReport;
    try {
        engine = await checkBundle(type, file.blob);
    } catch {
        return { ...base, unchecked: true };
    }
    return {
        ...base,
        issues: engine.issues,
        invalid: blocksUpload(engine),
        variantKeys: type === "nameplate" && engine.variantKeys?.length ? engine.variantKeys : base.variantKeys,
        colorways: engine.colorways ?? [],
        effectContent: engine.effectContent,
    };
}

export function useBundleReport(type: string, picked: Picked): ReportState {
    const [report, setReport] = useState<ReportState>(null);
    const { files, folder } = picked;

    useEffect(() => {
        if (!files.length) {
            setReport(null);
            return;
        }
        let live = true;
        setReport("busy");
        reportFor(type, { files, folder }).then(
            (next) => live && setReport(next),
            (error: Error) => {
                if (!live) return;
                setReport({
                    problems: [`The files can't be read: ${error.message}`],
                    issues: [],
                    invalid: false,
                    unchecked: false,
                    variantKeys: [],
                    colorways: [],
                    manifest: false,
                });
            },
        );
        return () => {
            live = false;
        };
    }, [type, files, folder]);

    return report;
}

export const reportProblems = (report: ReportState) => (report && report !== "busy" ? report.problems : []);
export const reportKeys = (report: ReportState) => (report && report !== "busy" ? report.variantKeys : []);
export const reportColorways = (report: ReportState) => (report && report !== "busy" ? report.colorways : []);
export const reportInvalid = (report: ReportState) => (report && report !== "busy" ? report.invalid : false);
export const keySuggestions = (keys: string[], report: ReportState) => (keys.length ? keys : reportColorways(report));

const coverFile = (blob: Blob) => new File([blob], "preview-cover.png", { type: "image/png" });

export async function checkCover(file: File): Promise<string[]> {
    try {
        const bitmap = await createImageBitmap(file);
        const size = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        return coverProblems(file, size);
    } catch {
        const problems = coverProblems(file);
        return problems.length ? problems : ["The cover can't be read as an image."];
    }
}

export async function adoptCover(blob: Blob, use: (file: File) => void): Promise<string[]> {
    const file = coverFile(blob);
    const problems = await checkCover(file);
    if (!problems.length) use(file);
    return problems;
}

export function useCreateCosmetic() {
    return useAdminMutation<FormData>((form) => ({
        method: "POST",
        path: "/cosmetics/manage/create",
        body: form,
    }));
}

export function groupSlots(unit: CosmeticUnit): string[] {
    if (unit.variants.every((variant) => variant.slots !== undefined)) {
        const union = [...new Set(unit.variants.flatMap((variant) => variant.slots ?? []))];
        if (union.length || unit.type === "emote") return union;
    }
    return DEFAULT_SLOTS[unit.type as CosmeticType] ?? [];
}

export function pickedSummary({ files, folder }: Picked): string {
    if (!files.length) return "Nothing chosen";
    if (!folder) return files[0].name;
    const count = files.filter((file) => !isJunkPath(relativePath(file))).length;
    return `${relativePath(files[0]).split("/")[0]}/ — ${count} file${count === 1 ? "" : "s"}, zipped on upload`;
}

/** Reads a dropped folder's files, keeping their paths like a folder picker does. */
async function droppedFolder(entry: FileSystemDirectoryEntry): Promise<File[]> {
    const files: File[] = [];
    const walk = async (dir: FileSystemDirectoryEntry, path: string) => {
        const reader = dir.createReader();
        // readEntries hands them over in batches until it returns none.
        for (;;) {
            const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
            if (!batch.length) break;
            for (const child of batch) {
                if (child.isDirectory) await walk(child as FileSystemDirectoryEntry, `${path}/${child.name}`);
                else {
                    const file = await new Promise<File>((resolve, reject) => (child as FileSystemFileEntry).file(resolve, reject));
                    Object.defineProperty(file, "webkitRelativePath", { value: `${path}/${child.name}` });
                    files.push(file);
                }
            }
        }
    };
    await walk(entry, entry.name);
    return files;
}

/** One file or a whole folder, by button or drag and drop; a folder is zipped before it is sent. */
export function FilePicker({ type, picked, onChange }: { type: string; picked: Picked; onChange: (picked: Picked) => void }) {
    const file = useRef<HTMLInputElement>(null);
    const folder = useRef<HTMLInputElement>(null);
    const [over, setOver] = useState(false);
    const pick = (event: React.ChangeEvent<HTMLInputElement>, isFolder: boolean) => {
        const files = Array.from(event.target.files ?? []);
        // Cleared so picking the same thing again still fires.
        event.target.value = "";
        if (files.length) onChange({ files: isFolder ? files : files.slice(0, 1), folder: isFolder });
    };
    const drop = async (event: React.DragEvent) => {
        event.preventDefault();
        setOver(false);
        const entry = event.dataTransfer.items[0]?.webkitGetAsEntry?.();
        if (entry?.isDirectory) {
            const files = await droppedFolder(entry as FileSystemDirectoryEntry);
            if (files.length) onChange({ files, folder: true });
            return;
        }
        const dropped = event.dataTransfer.files[0];
        if (dropped) onChange({ files: [dropped], folder: false });
    };

    return (
        <div
            onDragOver={(event) => {
                event.preventDefault();
                setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => void drop(event)}
            className={cn(
                "flex flex-col items-center gap-2 rounded-xl border border-dashed p-4 text-center transition-colors",
                over && "border-primary bg-primary/5",
            )}
        >
            <p className={cn("max-w-full truncate text-sm", picked.files.length ? "font-medium" : "text-muted-foreground")}>
                {pickedSummary(picked)}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => file.current?.click()}>
                    <FileUp />
                    Choose a file
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => folder.current?.click()}>
                    <FolderUp />
                    Choose a folder
                </Button>
            </div>
            <p className="text-xs text-muted-foreground">or drop a file, .zip or folder here</p>
            <SheetMaker type={type} picked={picked} onChange={onChange} />
            <input ref={file} type="file" hidden onChange={(event) => pick(event, false)} />
            <input
                ref={(el) => {
                    folder.current = el;
                    el?.setAttribute("webkitdirectory", "");
                }}
                type="file"
                multiple
                hidden
                onChange={(event) => pick(event, true)}
            />
        </div>
    );
}

const withPath = (blob: Blob, path: string) => {
    const file = new File([blob], path.split("/").pop()!, { type: "image/png" });
    Object.defineProperty(file, "webkitRelativePath", { value: path });
    return file;
};

interface FoundSheet {
    file: File;
    png: AnimatedPng;
    /** The .geo.json's declared texture size, when there is one. */
    geo: [number, number] | null;
}

async function findAnimated(files: File[]): Promise<FoundSheet | null> {
    for (const file of files) {
        if (!file.name.toLowerCase().endsWith(".png") || !isAnimatedPng(new Uint8Array(await file.arrayBuffer()))) continue;
        const geoFile = files.find((other) => other.name.toLowerCase().endsWith(".geo.json"));
        let geo: [number, number] | null = null;
        if (geoFile) {
            try {
                const description = JSON.parse(await geoFile.text())["minecraft:geometry"]?.[0]?.description ?? {};
                geo = [Number(description.texture_width), Number(description.texture_height)];
            } catch {
                geo = null;
            }
        }
        return { file, png: await decodeAnimatedPng(file), geo };
    }
    return null;
}

/** Turns an animated PNG into the sheet a cape or .geo.json model plays. */
function SheetMaker({ type, picked, onChange }: { type: string; picked: Picked; onChange: (picked: Picked) => void }) {
    const [found, setFound] = useState<FoundSheet | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [ms, setMs] = useState(CAPE_FRAME_MS.default);
    const [still, setStill] = useState(1);
    const [busy, setBusy] = useState(false);
    const isCape = type === "cape";
    const usable = !["emote", "nameplate", "effect"].includes(type);

    useEffect(() => {
        setFound(null);
        setError(null);
        if (!usable) return;
        let live = true;
        let decoded: FoundSheet | null = null;
        findAnimated(picked.files).then(
            (next) => {
                decoded = next;
                if (!live) return next?.png.frames.forEach((frame) => frame.close());
                setFound(next);
                setStill(1);
                if (next) setMs(suggestedCapeMs(next.png.durations));
            },
            (e: Error) => live && setError(e.message),
        );
        return () => {
            live = false;
            decoded?.png.frames.forEach((frame) => frame.close());
        };
    }, [picked.files, usable]);

    if (error) return <p className="text-xs text-destructive">{error}</p>;
    if (!found) return null;

    const { png, geo, file } = found;
    const order = resample(png.durations, isCape ? ms : MODEL_FRAME_MS);
    const min = isCape ? MIN_FRAMES.cape : MIN_FRAMES.model;
    const problems = [
        ...(order.length < min ? [`That's ${order.length} frame${order.length === 1 ? "" : "s"}; a sheet needs at least ${min}.`] : []),
        ...(!isCape && !geo ? ["Choose the folder with the .geo.json too, so the sheet can match its texture size."] : []),
        ...(!isCape && geo && (geo[0] !== png.width || geo[1] !== png.height)
            ? [`The model declares a ${geo[0]}×${geo[1]} texture but the frames are ${png.width}×${png.height}. They have to match to animate.`]
            : []),
    ];

    const make = async () => {
        setBusy(true);
        setError(null);
        try {
            const sheet = await stackFrames(png, order);
            if (isCape) {
                const folder = relativePath(file).includes("/") ? relativePath(file).split("/")[0] : "cape";
                const cover = await stackFrames(png, [still - 1]);
                const rest = picked.folder ? picked.files.filter((other) => other !== file && !other.name.endsWith(".sheet")) : [];
                onChange({ files: [withPath(cover, `${folder}/cape.png`), withPath(sheet, `${folder}/${capeSheetName(ms)}`), ...rest], folder: true });
            } else {
                const made = withPath(sheet, relativePath(file));
                onChange({ files: picked.files.map((other) => (other === file ? made : other)), folder: picked.folder });
            }
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="flex w-full flex-col gap-2 rounded-lg border bg-muted/40 p-3 text-left text-xs">
            <p className="font-medium">
                {file.name} is animated: {png.frames.length} frames, {png.width}×{png.height}
            </p>
            {isCape ? (
                <div className="flex flex-wrap gap-3">
                    <Field label="Frame length (ms)" help={`${CAPE_FRAME_MS.min}–${CAPE_FRAME_MS.max} ms. The animation is resampled to it.`}>
                        <input
                            type="number"
                            min={CAPE_FRAME_MS.min}
                            max={CAPE_FRAME_MS.max}
                            step={10}
                            value={ms}
                            onChange={(event) => setMs(Number(event.target.value))}
                            onBlur={() => setMs(clampCapeMs(ms))}
                            className={cn(inputClass, "w-28")}
                        />
                    </Field>
                    <Field label="Still frame" help="Shown where capes don't animate.">
                        <input
                            type="number"
                            min={1}
                            max={png.frames.length}
                            value={still}
                            onChange={(event) => setStill(Math.min(png.frames.length, Math.max(1, Math.round(Number(event.target.value)) || 1)))}
                            className={cn(inputClass, "w-20")}
                        />
                    </Field>
                </div>
            ) : (
                <p className="text-muted-foreground">Model textures play at 10 fps, so the animation is resampled to {MODEL_FRAME_MS} ms frames.</p>
            )}
            <p className="text-muted-foreground">Makes a sheet of {order.length} frames.</p>
            {problems.length > 0 && <ProblemList problems={problems} />}
            <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => void make()} disabled={busy || problems.length > 0}>
                {busy ? "Making the sheet…" : isCape ? "Make a cape sheet" : "Make a texture sheet"}
            </Button>
        </div>
    );
}

function useObjectUrl(file: File | null): string | null {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!file) {
            setUrl(null);
            return;
        }
        const next = URL.createObjectURL(file);
        setUrl(next);
        return () => URL.revokeObjectURL(next);
    }, [file]);
    return url;
}

/** A PNG cover, by button or drag and drop, checked for size before it's accepted. */
export function CoverPicker({
    file,
    onChange,
    optional = false,
    auto = false,
    pending = false,
}: {
    file: File | null;
    onChange: (file: File | null) => void;
    optional?: boolean;
    auto?: boolean;
    pending?: boolean;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [checking, setChecking] = useState(false);
    const [problems, setProblems] = useState<string[]>([]);
    const [over, setOver] = useState(false);
    const thumb = useObjectUrl(file);

    const accept = async (picked: File | undefined) => {
        if (!picked) return;
        setChecking(true);
        const found = await checkCover(picked);
        setChecking(false);
        setProblems(found);
        onChange(found.length ? null : picked);
    };

    return (
        <div className="flex flex-col gap-1">
            <div
                onDragOver={(event) => {
                    event.preventDefault();
                    setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(event) => {
                    event.preventDefault();
                    setOver(false);
                    void accept(event.dataTransfer.files[0]);
                }}
                className={cn("flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-2", over && "border-primary bg-primary/5")}
            >
                <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-artwork">
                    {thumb && <img src={thumb} alt="Chosen cover" className="size-full object-contain" />}
                </span>
                <span className={cn("min-w-0 flex-1 truncate text-sm", !file && "text-muted-foreground")}>
                    {checking
                        ? "Checking…"
                        : auto
                          ? "Made from the preview"
                          : file
                            ? file.name
                            : pending
                              ? "Making one from the preview…"
                              : "No cover chosen. Drop a PNG here"}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
                    <ImagePlus />
                    {auto ? "Replace cover" : file ? "Change cover" : optional ? "Add a cover" : "Choose cover"}
                </Button>
                {file && !auto && (
                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => onChange(null)} aria-label="Remove cover">
                        <X />
                    </Button>
                )}
                <input
                    ref={input}
                    type="file"
                    accept="image/png"
                    hidden
                    onChange={(event) => {
                        const picked = event.target.files?.[0];
                        event.target.value = "";
                        void accept(picked);
                    }}
                />
            </div>
            {problems.length > 0 && <ProblemList problems={problems} />}
            <span className="text-xs text-muted-foreground">
                PNG, up to {formatBytes(MAX_COVER_BYTES)} and {MAX_COVER_SIDE}×{MAX_COVER_SIDE}.
            </span>
        </div>
    );
}

export function AutoCoverPicker({ manual, auto, onChange }: { manual: File | null; auto: AutoCover; onChange: (file: File | null) => void }) {
    return (
        <div className="flex flex-col gap-1">
            <CoverPicker file={manual ?? auto.file} auto={!manual && auto.file !== null} pending={!manual && auto.busy} onChange={onChange} optional />
            {!manual && auto.error && (
                <p className="text-xs text-amber-400">
                    Couldn't make a cover from the preview ({auto.error}). Add one yourself to upload.
                </p>
            )}
            {auto.previewError && <p className="text-xs text-amber-400">It'll have no animated preview: {auto.previewError}</p>}
            {auto.preview && <p className="text-xs text-muted-foreground">An animated preview is uploaded with it.</p>}
        </div>
    );
}

export function VariantKeyField({
    type,
    value,
    onChange,
    suggestions,
    unknown = false,
}: {
    type: string;
    value: string;
    onChange: (value: string) => void;
    suggestions: string[];
    unknown?: boolean;
}) {
    const listId = useId();
    const help = unknown
        ? "The catalogue doesn't list this variant's key. Leave it empty to keep it."
        : type === "nameplate"
          ? "Must be a variant in the bundle's manifest, or “default” if the manifest lists no variants."
          : "Optional. Unique in the group, so sets can ask for this exact variant.";

    return (
        <Field label="Variant key" help={help}>
            <input
                value={value}
                onChange={(event) => onChange(event.target.value)}
                list={suggestions.length ? listId : undefined}
                placeholder={suggestions[0] ?? (type === "nameplate" ? "default" : "gold")}
                className={cn(inputClass, "font-mono")}
            />
            {suggestions.length > 0 && (
                <datalist id={listId}>
                    {suggestions.map((suggestion) => (
                        <option key={suggestion} value={suggestion} />
                    ))}
                </datalist>
            )}
        </Field>
    );
}

export function BundleNotes({ report, problems, keys }: { report: ReportState; problems: string[]; keys: string[] }) {
    const checked = report && report !== "busy" ? report : null;
    return (
        <>
            {report === "busy" && (
                <p className="text-xs text-muted-foreground" role="status">
                    Checking the files…
                </p>
            )}
            {problems.length > 0 && <ProblemList problems={problems} />}
            {checked?.invalid && <p className="text-sm text-destructive">This bundle can't be uploaded until the errors below are fixed.</p>}
            {checked && <IssueList issues={checked.issues} />}
            {checked?.unchecked && (
                <p className="text-xs text-muted-foreground">The bundle checker didn't load, so only the size and manifest were checked.</p>
            )}
            {keys.length > 0 && (
                <p className="text-xs text-muted-foreground">
                    Variants in this bundle: <span className="font-mono">{keys.join(", ")}</span>
                </p>
            )}
        </>
    );
}

export function ProblemList({ problems }: { problems: string[] }) {
    return (
        <ul className="list-disc pl-5 text-sm text-destructive" role="alert">
            {problems.map((problem) => (
                <li key={problem}>{problem}</li>
            ))}
        </ul>
    );
}

/** Seconds into the animation the cover is captured at; holds the live preview there. */
export function FramePicker({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
    return (
        <div className="flex flex-col gap-2">
            <Toggle
                label="Choose the cover frame"
                description="For emotes and animated cosmetics. Otherwise the cover is taken 1s in."
                checked={value !== null}
                onChange={(on) => onChange(on ? 1 : null)}
            />
            {value !== null && (
                <div className="flex items-center gap-3">
                    <Slider
                        min={0}
                        max={8}
                        step={0.05}
                        value={[value]}
                        onValueChange={([next]) => onChange(next)}
                        aria-label="Cover frame, in seconds"
                        className="flex-1"
                    />
                    <span className="w-12 text-right font-mono text-xs tabular-nums">{value.toFixed(2)}s</span>
                </div>
            )}
        </div>
    );
}

export function SkipPlayerToggle({ type, value, onChange }: { type: string; value: boolean; onChange: (value: boolean) => void }) {
    if (!canSkipPlayer(type)) return null;
    return <Toggle label="Hide the player in the cover and preview" checked={value} onChange={onChange} />;
}

/** The camera a cover is rendered with; Custom covers are framed by hand. */
export function PresetPicker({
    type,
    slot,
    value,
    onChange,
    custom = true,
}: {
    type: string;
    slot?: string | null;
    value: string;
    onChange: (value: string) => void;
    custom?: boolean;
}) {
    const [asking, setAsking] = useState(false);
    if (type === "nameplate") return null;
    const suggested = defaultPreset(type, slot);
    const options = PRESETS.map((preset) => ({ value: preset.id, label: preset.id === suggested ? `${preset.label} (suggested)` : preset.label }));
    return (
        <>
            <Field label="Camera preset" help={value === CUSTOM ? "Frame it in the preview and press Save as cover, or add a PNG." : undefined}>
                <OptionSelect
                    value={value}
                    onChange={(next) => (next === CUSTOM ? setAsking(true) : onChange(next))}
                    options={custom ? [...options, { value: CUSTOM, label: "Custom" }] : options}
                />
            </Field>
            <ConfirmDialog
                open={asking}
                onCancel={() => setAsking(false)}
                onConfirm={() => {
                    setAsking(false);
                    onChange(CUSTOM);
                }}
                title="Continue with a custom preset?"
                description="Presets frame covers the same way across the store. With Custom, no cover is made for you: frame it yourself in the preview and press Save as cover, or add a PNG."
                action="Use custom"
                destructive={false}
            />
        </>
    );
}

export function GroupCheck({ type, error, retrying, onRetry }: { type: string; error: unknown; retrying: boolean; onRetry: () => void }) {
    if (!error) {
        return (
            <p className="text-sm text-muted-foreground" role="status">
                Checking the library for an existing {type} with this name…
            </p>
        );
    }
    return (
        <div className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm" role="alert">
            <p>
                The library didn't load, so we can't check whether a {type} with this name already exists. If it does, these variants join it
                and go on sale with it. Try again to continue.
            </p>
            <p className="text-xs text-destructive">{(error as Error).message}</p>
            <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={retrying} className="w-fit">
                <RefreshCw />
                {retrying ? "Retrying…" : "Retry"}
            </Button>
        </div>
    );
}

/** A collapsed section for options most uploads don't need. */
export function Advanced({ summary, hint, open, children }: { summary: string; hint?: string; open?: boolean; children: ReactNode }) {
    return (
        <details open={open} className="group/advanced text-sm">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded text-muted-foreground select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                <ChevronDown className="size-3.5 -rotate-90 transition-transform group-open/advanced:rotate-0" aria-hidden />
                {summary}
            </summary>
            <div className="mt-2 flex flex-col gap-2 pl-4">
                {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
                {children}
            </div>
        </details>
    );
}
