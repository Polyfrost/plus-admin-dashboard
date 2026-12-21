import { useEffect, useRef, useState } from "react";
import { Play, Repeat } from "lucide-react";
import { Renderer, type Camera } from "@/vendor/plusrenderer/index.js";
import skinUrl from "@/vendor/plusrenderer/skin.png";
import { rendererSlot, skipsPlayer } from "@/lib/cosmetics-api";
import { captureSquare } from "./preview/capture";
import { inspectManifest, type ManifestInfo } from "./preview/manifest";
import { NameplatePreview } from "./preview/NameplatePreview";
import { PendingPreview } from "./preview/PendingPreview";
import { SessionPreview } from "./preview/SessionPreview";
import { blobOf, bundleFiles, looseFiles, resolveEntries } from "./preview/source";
import { animationTiming } from "./preview/animation";
import { IconButton, IconToggle, ORBIT_HELP, SPIN_SPEED, SaveCoverButton, ToolbarDivider, ViewToolbar, attachOrbit, canvasClass } from "./preview/ViewControls";
import { cn } from "@/lib/utils";

const PLAYER = 0;
const CAPE = 1;
const COSMETIC = 2;

const HOME: Camera = { yaw: 30, pitch: 10, distance: 60, targetY: 18 };
/** Pause between the end of a one-shot animation and its replay. */
const REPLAY_GAP = 0.6;

// Same clock as the rAF timestamp passed to `draw`.
const now = () => performance.now() / 1000;

/** A URL to an uploaded asset, or files picked for upload. */
export type PreviewSource = string | File[];

export type PreviewMode = "model" | "nameplate" | "session" | "pending";

export interface PreviewInfo extends Partial<ManifestInfo> {
    mode: PreviewMode;
    variantKeys?: string[];
}

/**
 * Draws a cosmetic, cape or emote on a player with plusrenderer, the same
 * renderer the client uses. Drag to orbit, scroll or pinch to zoom; with the
 * canvas focused, arrow keys orbit and +/- zoom.
 */
export function CosmeticPreview({
    source,
    type,
    bodySlot,
    className = "h-72 w-full",
    frozenAt = null,
    skipPlayer = skipsPlayer(type),
    colorway,
    customColors,
    variantKey = null,
    signals,
    coverUrl = null,
    onCoverBlob,
    onInfo,
}: {
    source: PreviewSource | null;
    type: string;
    /** Where a model attaches; ignored for capes and emotes. */
    bodySlot: string;
    className?: string;
    /** Holds the animation at this many seconds in, as a cover is captured. */
    frozenAt?: number | null;
    skipPlayer?: boolean;
    colorway?: string | null;
    customColors?: Record<string, number>;
    variantKey?: string | null;
    signals?: Record<string, number>;
    coverUrl?: string | null;
    onCoverBlob?: (blob: Blob) => void;
    onInfo?: (info: PreviewInfo) => void;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [renderer, setRenderer] = useState<Renderer | null>(null);
    const [slim, setSlim] = useState(false);
    const [error, setError] = useState("");
    const [mode, setMode] = useState<PreviewMode>(type === "nameplate" ? "nameplate" : "model");
    const [pendingKind, setPendingKind] = useState("");
    const [bundle, setBundle] = useState<{ kind: string; files: Record<string, Uint8Array> } | null>(null);
    const [spin, setSpin] = useState(false);
    const [repeat, setRepeat] = useState(true);
    const [animated, setAnimated] = useState<{ slot: number; length: number; loops: boolean } | null>(null);
    const camera = useRef<Camera>({ ...HOME });
    // When the current animation started, on the draw clock; capes run from 0.
    const started = useRef(0);
    const live = useRef({ frozenAt, spin, repeat, animated });
    live.current = { frozenAt, spin, repeat, animated };
    const capture = useRef<((canvas: HTMLCanvasElement) => void) | null>(null);
    const infoCallback = useRef(onInfo);
    infoCallback.current = onInfo;

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const [created, skin] = await Promise.all([
                Renderer.create(canvas.current!),
                fetch(skinUrl).then((r) => r.blob()).then(createImageBitmap),
            ]);
            if (cancelled) return;
            created.loadPlayer(PLAYER, false);
            created.setTexture(PLAYER, skin);
            setRenderer(created);
        })().catch((e) => !cancelled && setError(String(e?.message ?? e)));

        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (!renderer || mode !== "model") return;
        let frame = 0;
        let last: number | null = null;
        const draw = (ms: number) => {
            const { frozenAt, spin, repeat, animated } = live.current;
            const view = camera.current;
            if (spin && last !== null) view.yaw = ((view.yaw + ((ms - last) / 1000) * SPIN_SPEED + 540) % 360) - 180;
            last = ms;
            const seconds = ms / 1000;
            // One-shot animations (most emotes) start over after a short pause.
            if (repeat && frozenAt == null && animated && !animated.loops && seconds - started.current > animated.length + REPLAY_GAP) {
                started.current = seconds;
                renderer.play(animated.slot, seconds);
            }
            renderer.draw(view, frozenAt == null ? seconds : started.current + frozenAt);
            const take = capture.current;
            if (take) {
                capture.current = null;
                take(renderer.canvas);
            }
            frame = requestAnimationFrame(draw);
        };
        frame = requestAnimationFrame(draw);
        return () => {
            cancelAnimationFrame(frame);
            capture.current = null;
        };
    }, [renderer, mode]);

    useEffect(() => {
        const nameplate = type === "nameplate";
        setMode(nameplate ? "nameplate" : "model");
        setBundle(null);
        setError("");
        if (nameplate || !renderer) return;
        let cancelled = false;
        // Reloading the player also drops any emote it was playing.
        renderer.loadPlayer(PLAYER, slim);
        renderer.clear(CAPE);
        renderer.clear(COSMETIC);
        started.current = 0;
        setAnimated(null);
        if (!source || (Array.isArray(source) && !source.length)) return;

        (async () => {
            const entries = await resolveEntries(source);
            if (cancelled) return;

            // The engine converts emotes without a manifest, props included.
            const files = bundleFiles(entries) ?? (type === "emote" ? looseFiles(entries) : null);
            if (files) {
                const { kind, rig } = inspectManifest(renderer.wasm, files);
                if (cancelled) return;
                const shown = type === "emote" ? "emote" : kind;
                setPendingKind(kind);
                if (shown !== "emote" && shown !== "pet" && rig !== "player") {
                    setMode("pending");
                    setError(`It attaches to a ${rig}, and this preview can only show cosmetics worn by a player.`);
                    infoCallback.current?.({ mode: "pending", kind });
                    return;
                }
                setBundle({ kind: shown, files });
                setMode("session");
                infoCallback.current?.({ mode: "session", kind });
                return;
            }

            infoCallback.current?.({ mode: "model" });
            const [geometry, animation, texture, sheet] = renderer
                .bundleParts(entries.map((e) => e.path))
                .map((i) => entries[i]);

            const animate = async (slot: number) => {
                const json = await blobOf(animation!.bytes).text();
                renderer.loadAnimation(slot, json);
                started.current = now();
                renderer.play(slot, started.current);
                if (!cancelled) setAnimated({ slot, ...animationTiming(json) });
            };

            if (animation && !geometry) {
                await animate(PLAYER);
            } else if (geometry) {
                if (!texture) throw new Error("A model needs a .geo.json and a .png");
                renderer.loadCosmetic(
                    COSMETIC,
                    await blobOf(geometry.bytes).text(),
                    rendererSlot(bodySlot),
                    await createImageBitmap(blobOf(texture.bytes)),
                );
                if (animation) await animate(COSMETIC);
            } else if (texture) {
                renderer.loadCape(
                    CAPE,
                    await createImageBitmap(blobOf(texture.bytes)),
                    sheet && (await createImageBitmap(blobOf(sheet.bytes))),
                    sheet?.path ?? "",
                );
            } else {
                throw new Error("Nothing previewable in this file");
            }
        })().catch((e) => !cancelled && setError(String(e?.message ?? e)));

        return () => {
            cancelled = true;
        };
    }, [renderer, source, type, bodySlot, slim]);

    useEffect(() => {
        renderer?.setVisible(PLAYER, !skipPlayer);
    }, [renderer, skipPlayer, source, type, bodySlot, slim]);

    useEffect(
        () =>
            attachOrbit(canvas.current!, () => camera.current, {
                minDistance: 22,
                maxDistance: 130,
                reset: () => (camera.current = { ...HOME }),
            }),
        [],
    );

    const replay = () => {
        if (!renderer || !animated) return;
        started.current = now();
        renderer.play(animated.slot, started.current);
    };

    const saveCover = () => {
        if (!onCoverBlob) return;
        capture.current = (target) => {
            captureSquare(target).then(onCoverBlob, (e) => setError(String(e?.message ?? e)));
        };
    };

    return (
        <div className="flex flex-col gap-2">
            {mode === "nameplate" && (
                <NameplatePreview
                    source={source}
                    variantKey={variantKey}
                    className={className}
                    onCoverBlob={onCoverBlob}
                    onVariantKeys={(keys) => infoCallback.current?.({ mode: "nameplate", variantKeys: keys })}
                />
            )}
            {mode === "session" && renderer && bundle && (
                <SessionPreview
                    renderer={renderer}
                    files={bundle.files}
                    kind={bundle.kind}
                    className={className}
                    frozenAt={frozenAt}
                    skipPlayer={skipPlayer}
                    signals={signals}
                    colorway={colorway}
                    customColors={customColors}
                    onCoverBlob={onCoverBlob}
                    onInfo={(info) => infoCallback.current?.({ mode: "session", ...info })}
                    onUnavailable={(message) => {
                        setMode("pending");
                        setError(message);
                        infoCallback.current?.({ mode: "pending", kind: pendingKind });
                    }}
                />
            )}
            {mode === "pending" && <PendingPreview kind={pendingKind} coverUrl={coverUrl} className={className} />}
            <canvas
                ref={canvas}
                tabIndex={mode === "model" ? 0 : -1}
                role="img"
                aria-label={ORBIT_HELP}
                className={cn(className, canvasClass, mode !== "model" && "hidden")}
            />
            {mode === "model" && (
                <ViewToolbar
                    spin={spin}
                    onSpin={setSpin}
                    onZoom={(factor) => (camera.current.distance = Math.min(130, Math.max(22, camera.current.distance * factor)))}
                    onReset={() => (camera.current = { ...HOME })}
                    slim={slim}
                    onSlim={setSlim}
                >
                    {animated && (
                        <>
                            <ToolbarDivider />
                            <IconButton label="Play from the start" onClick={replay} disabled={frozenAt != null}>
                                <Play />
                            </IconButton>
                            {!animated.loops && (
                                <IconToggle label="Repeat" pressed={repeat} onPressedChange={setRepeat}>
                                    <Repeat />
                                </IconToggle>
                            )}
                        </>
                    )}
                    {onCoverBlob && <SaveCoverButton onClick={saveCover} />}
                    {error && <span role="alert" className="text-destructive">{error}</span>}
                </ViewToolbar>
            )}
            {(mode === "nameplate" || mode === "pending") && error && (
                <span role="alert" className="text-xs text-destructive">
                    {error}
                </span>
            )}
        </div>
    );
}
