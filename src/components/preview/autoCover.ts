import { useEffect, useState } from "react";
import { Renderer } from "@/vendor/plusrenderer/index.js";
import { instantiate } from "@/vendor/plusrenderer/nameplate.js";
import { PreviewPlayer, projectPoint, type Camera, type EmoteSession } from "@/vendor/plusrenderer/preview.js";
import skinUrl from "./steve.png";
import { MAX_PREVIEW_BYTES, coverProblems, formatBytes, previewSlot, rendererSlot, skipsPlayer } from "@/lib/cosmetics-api";
import { animationTiming, capeSheetSeconds, modelSheetSeconds } from "./animation";
import { alphaBounds, cut, padded, toPng, type Square } from "./capture";
import { petOptions } from "./manifest";
import { PREVIEW_NAME, coverFrame, coverPng, frameAt, joinBounds, loadNameplate, nameplateEngine, paint, plateBounds, variantOf, type Nameplate } from "./nameplateRaster";
import { previewError } from "./SessionPreview";
import { COSMETIC_ONLY, frameView, presetById, union, type Rect, type Region } from "./presets";
import { allSame, muxWebp, stillWebp } from "./webp";
import { blobOf, bundleFiles, looseFiles, resolveEntries, type Entry, type PreviewSource } from "./source";

const STEP = 1 / 30;
const SIZE = 384;
const COVER_SIDE = 512;
const PREVIEW_SIDE = 384;
// What the game and store already play: one loop at the game's tick rate.
const PREVIEW_FPS = 20;
const MAX_PREVIEW_SECONDS = 8;
/** For bundles with no animation of their own, whose particles or trails may still move. */
const EFFECT_SECONDS = 3;
const MEASURE: Camera = { yaw: 0, pitch: 0, distance: 140, targetY: 16 };
const MIDDLE = [0, 16, 0];
// The player's head and body boxes in model pixels, outer layer included.
const BOXES: Record<"head" | "body", number[][]> = {
    head: [[-4.5, 23.5, -4.5], [4.5, 32.5, 4.5]],
    body: [[-4.25, 11.75, -2.25], [4.25, 24.25, 2.25]],
};
const SETTLE = 0.4;
const AFTER_FIRE = 0.35;
const PET_IDLE = 0.6;
const EMOTE_AT = 1;
const PLAYER = 0;
const COSMETIC = 1;

export interface CoverRequest {
    source: PreviewSource;
    type: string;
    variantKey?: string | null;
    seconds?: number | null;
    skipPlayer?: boolean;
    /** Where a legacy model attaches. */
    bodySlot?: string | null;
    slim?: boolean;
    /** A preset id. */
    preset: string;
    /** An exact view to draw from, instead of the preset's framing. */
    camera?: Camera;
    /** Also draw the animated preview, for cosmetics that move. */
    animate?: boolean;
    signal?: AbortSignal;
}

/** What the interactive preview shows, for drawing from the same perspective. */
export interface PreviewView {
    camera: Camera;
    slim: boolean;
}

interface Shots {
    cover: Blob;
    /** Null when nothing moves, or when `previewError` says why there is none. */
    preview: Blob | null;
    previewError: string | null;
}

export interface Renders extends Shots {
    cover: File;
    preview: File | null;
}

/** A loaded cosmetic, posed for its cover. */
interface Scene {
    canvas: HTMLCanvasElement;
    camera: Camera;
    /** Seconds in one loop, or null when nothing can move. */
    length: number | null;
    draw(view: Camera, hidePlayer?: boolean): void;
    rewind(): void;
    advance(seconds: number): void;
}

let wasm: Promise<WebAssembly.Exports> | null = null;
function sharedWasm() {
    wasm ??= instantiate();
    wasm.catch(() => (wasm = null));
    return wasm;
}

let skin: Promise<ImageBitmap> | null = null;
function sharedSkin() {
    skin ??= fetch(skinUrl).then((r) => r.blob()).then(createImageBitmap);
    skin.catch(() => (skin = null));
    return skin;
}

/** A see-through skin, whose texels the shader discards, hides the player but keeps its bones. */
export const hiddenSkin = () => new ImageData(64, 64);

let queue: Promise<unknown> = Promise.resolve();

export async function makeRenders(request: CoverRequest): Promise<Renders> {
    const next = queue.then(() => {
        request.signal?.throwIfAborted();
        return drawShots(request);
    });
    queue = next.catch(() => {});
    const shots = await next;
    const cover = new File([shots.cover], "auto-cover.png", { type: "image/png" });
    const bitmap = await createImageBitmap(cover);
    const problems = coverProblems(cover, { width: bitmap.width, height: bitmap.height });
    bitmap.close();
    if (problems.length) throw new Error(problems.join(" "));
    const preview = shots.preview && new File([shots.preview], "preview.webp", { type: "image/webp" });
    if (preview && preview.size > MAX_PREVIEW_BYTES) {
        const previewError = `The animated preview came out at ${formatBytes(preview.size)}, over the ${formatBytes(MAX_PREVIEW_BYTES)} limit.`;
        return { cover, preview: null, previewError };
    }
    return { cover, preview, previewError: shots.previewError };
}

export interface AutoCover {
    file: File | null;
    preview: File | null;
    previewError: string | null;
    busy: boolean;
    error: string | null;
}

const IDLE: AutoCover = { file: null, preview: null, previewError: null, busy: false, error: null };

export function useAutoCover(request: CoverRequest | null, delay = 300): AutoCover {
    const [state, setState] = useState<AutoCover>(() => (request ? { ...IDLE, busy: true } : IDLE));
    const source = request?.source ?? null;
    const type = request?.type ?? "";
    const variantKey = request?.variantKey ?? null;
    const skipPlayer = request?.skipPlayer;
    const seconds = request?.seconds ?? null;
    const bodySlot = request?.bodySlot ?? null;
    const slim = request?.slim;
    const preset = request?.preset ?? "";
    const camera = request?.camera;

    useEffect(() => {
        if (!source) {
            setState(IDLE);
            return;
        }
        const abort = new AbortController();
        const { signal } = abort;
        setState({ ...IDLE, busy: true });
        const timer = setTimeout(() => {
            makeRenders({ source, type, variantKey, skipPlayer, seconds, bodySlot, slim, preset, camera, animate: true, signal }).then(
                ({ cover, ...rest }) => !signal.aborted && setState({ ...IDLE, ...rest, file: cover }),
                (error: Error) => !signal.aborted && setState({ ...IDLE, error: error.message }),
            );
        }, delay);
        return () => {
            abort.abort();
            clearTimeout(timer);
        };
    }, [source, type, variantKey, skipPlayer, seconds, bodySlot, slim, preset, camera, delay]);

    return state;
}

const GAME_TEXTURE_COVER = "This nameplate draws game textures, which only show as placeholder art here. Upload a cover made in game or in Blockbench instead.";

async function drawShots(request: CoverRequest): Promise<Shots> {
    const { source, type, variantKey = null, skipPlayer } = request;
    const entries = await resolveEntries(source);
    const files = bundleFiles(entries) ?? (type === "emote" ? looseFiles(entries) : null);
    const skip = skipsPlayer(type, skipPlayer ?? null);
    if (!files) {
        if (type === "nameplate") throw new Error("Nameplates need a bundle with a manifest.json");
        return drawLegacy(entries, request, skip);
    }
    if (type === "nameplate") {
        const plate = loadNameplate(await nameplateEngine(), files);
        try {
            if (plate.texturesBlank) throw new Error(plate.textureNote ?? "");
            if (plate.standIns.length) throw new Error(GAME_TEXTURE_COVER);
            const variant = variantOf(plate, variantKey);
            return { cover: await coverPng(plate, variant), ...(await settle(request, () => plateLoop(plate, variant, request.signal))) };
        } finally {
            plate.free();
        }
    }
    try {
        return await drawScene(files, request, skip);
    } catch (error) {
        request.signal?.throwIfAborted();
        throw new Error(previewError(error));
    }
}

/** A preview that can't be made doesn't cost the cover. */
async function settle({ animate, signal }: CoverRequest, make: () => Promise<Blob | null>): Promise<Omit<Shots, "cover">> {
    if (!animate) return { preview: null, previewError: null };
    try {
        return { preview: await make(), previewError: null };
    } catch (error) {
        signal?.throwIfAborted();
        return { preview: null, previewError: previewError(error) };
    }
}

const looped = (frames: Uint8Array[], width: number, height: number, frameMs: number) =>
    allSame(frames) ? null : blobOf(muxWebp(frames, width, height, frameMs), "image/webp");

async function plateLoop(plate: Nameplate, variant: number, signal?: AbortSignal): Promise<Blob | null> {
    const fps = plate.meta.fps || 1;
    const stride = Math.max(1, Math.ceil(fps / PREVIEW_FPS));
    const count = Math.ceil(Math.min(plate.meta.loop_frames ?? 1, MAX_PREVIEW_SECONDS * fps) / stride);
    if (count < 2) return null;
    const shot = (i: number) => frameAt(plate, variant, PREVIEW_NAME, coverFrame(plate) + i * stride);
    let bounds = plateBounds(shot(0));
    for (let i = 1; i < count; i++) bounds = joinBounds(bounds, plateBounds(shot(i)));
    const scale = Math.max(1, Math.floor(PREVIEW_SIDE / (bounds.x1 - bounds.x0)));
    const canvas = document.createElement("canvas");
    const frames: Uint8Array[] = [];
    for (let i = 0; i < count; i++) {
        signal?.throwIfAborted();
        paint(canvas, shot(i), PREVIEW_NAME, scale, bounds);
        frames.push(await stillWebp(canvas));
    }
    return looped(frames, canvas.width, canvas.height, Math.round((1000 * stride) / fps));
}

/** Draws the cover and the loop from one view, cut the same way so neither jumps when they swap. */
async function shoot(scene: Scene, request: CoverRequest, skipPlayer: boolean): Promise<Shots> {
    const { canvas } = scene;
    const { animate, camera, preset, signal } = request;
    const seconds = animate && scene.length ? Math.min(scene.length, MAX_PREVIEW_SECONDS) : 0;
    const count = seconds && Math.max(2, Math.round(seconds * PREVIEW_FPS));
    const view = camera ?? presetCamera(canvas, scene.camera, preset, skipPlayer, scene.draw);
    // Room for what moves out of the pose it was framed in; the crop takes back what goes unused.
    if (!camera && count && (skipPlayer || presetById(preset).fit.includes("all"))) view.distance *= 1.6;
    scene.draw(view);
    // Read after drawing, which is what sizes the canvas.
    const whole: Square = { x: 0, y: 0, side: canvas.width };
    const still = cut(canvas, whole, canvas.width);
    let bounds = alphaBounds(still);
    if (!bounds) throw new Error("The preview came out empty");

    const play = async (each: () => void | Promise<void>) => {
        scene.rewind();
        for (let i = 0; i < count; i++) {
            signal?.throwIfAborted();
            if (i) scene.advance(1 / PREVIEW_FPS);
            scene.draw(view);
            await each();
        }
    };
    if (!camera && count) {
        const shrink = 4;
        await play(() => {
            const found = alphaBounds(cut(canvas, whole, canvas.width / shrink));
            if (found) bounds = union(bounds!, found.map((edge) => edge * shrink) as Rect);
        });
    }
    const square = camera ? whole : padded(bounds);
    const cover = await toPng(cut(still, square, COVER_SIDE));
    const side = Math.min(PREVIEW_SIDE, square.side);
    const rest = await settle(request, async () => {
        if (!count) return null;
        const frames: Uint8Array[] = [];
        await play(async () => void frames.push(await stillWebp(cut(canvas, square, side))));
        return looped(frames, side, side, 1000 / PREVIEW_FPS);
    });
    return { cover, ...rest };
}

const longestClip = (meta: { clips?: { length: number }[] } | null) => Math.max(0, ...(meta?.clips ?? []).map((clip) => clip.length)) || null;

async function drawScene(files: Record<string, Uint8Array>, request: CoverRequest, skipPlayer: boolean): Promise<Shots> {
    const { type, variantKey = null, seconds = null, slim = false } = request;
    const [exports, image] = await Promise.all([sharedWasm(), sharedSkin()]);
    const canvas = hiddenCanvas();
    let time = 0;
    let player: PreviewPlayer | null = null;
    let asset: { free(): void } | null = null;
    try {
        player = await PreviewPlayer.create(canvas, { wasm: exports, clock: () => time, sounds: false, pixelRatio: 2 });
        const stage = player;
        const run = (seconds: number) => {
            const end = time + seconds;
            while (time < end) {
                time = Math.min(end, time + STEP);
                stage.render();
            }
        };
        const parsed = stage.parse(files);
        asset = parsed;
        const kind = parsed.meta()?.kind;
        let rewind: () => void;
        let length = longestClip(parsed.meta()) ?? EFFECT_SECONDS;
        if (kind === "pet") {
            stage.setPlayers(skipPlayer ? [] : [{ skin: image, slim }]);
            const pets = stage.showPet(parsed, petOptions(parsed.meta(), files, variantKey));
            stage.focus();
            if (seconds === null) {
                run(PET_IDLE);
            } else {
                pets.seek(seconds);
                stage.render();
            }
            rewind = () => pets.restart();
        } else if (kind === "emote" || type === "emote") {
            stage.setPlayers([{ skin: image, slim }]);
            const session: EmoteSession = stage.playEmote(parsed, { loop: false, files });
            if (Number.isFinite(session.length)) length = session.length;
            stage.focus();
            stage.render();
            if (seconds === null) {
                run(Number.isFinite(session.length) ? Math.min(EMOTE_AT, session.length / 2) : EMOTE_AT);
                session.pause();
            } else {
                session.seek(seconds);
                stage.render();
            }
            rewind = () => session.restart();
        } else {
            stage.setPlayers([{ skin: skipPlayer ? hiddenSkin() : image, slim }]);
            const worn = stage.wear(parsed);
            const colorway = variantKey ? worn.colorways.indexOf(variantKey) : -1;
            if (colorway >= 0) worn.setColorway(colorway);
            const effect = worn.namedEffects[0] ?? worn.moments[0]?.name;
            stage.focus();
            stage.render();
            if (seconds === null) {
                run(SETTLE);
                if (effect && stage.fire(effect)) run(AFTER_FIRE);
            } else {
                run(seconds);
            }
            rewind = () => void (effect && stage.fire(effect));
        }
        const shown = skipPlayer ? hiddenSkin() : image;
        let hidden = false;
        const scene: Scene = {
            canvas,
            camera: stage.camera,
            length,
            draw: (view, hidePlayer = false) => {
                stage.camera = { ...stage.camera, ...view };
                if (hidePlayer !== hidden) stage.setSkin(hidePlayer ? hiddenSkin() : shown, { index: 0 });
                hidden = hidePlayer;
                stage.render();
            },
            rewind,
            advance: run,
        };
        return await shoot(scene, request, skipPlayer);
    } finally {
        player?.dispose();
        asset?.free();
        canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
        canvas.remove();
    }
}

function hiddenCanvas() {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = `position:fixed;left:-${SIZE * 4}px;top:0;width:${SIZE}px;height:${SIZE}px;pointer-events:none;`;
    document.body.appendChild(canvas);
    return canvas;
}

/** Plain capes and .geo.json models. */
async function drawLegacy(entries: Entry[], request: CoverRequest, skipPlayer: boolean): Promise<Shots> {
    const { type, slim = false, seconds = null } = request;
    const image = await sharedSkin();
    const canvas = hiddenCanvas();
    try {
        const renderer = await Renderer.create(canvas);
        renderer.loadPlayer(PLAYER, slim);
        renderer.setTexture(PLAYER, image);
        renderer.setVisible(PLAYER, !skipPlayer);
        const [geometry, animation, texture, sheet] = renderer.bundleParts(entries.map((entry) => entry.path)).map((i) => entries[i]);
        const text = (entry: Entry) => blobOf(entry.bytes).text();
        const bitmap = (entry: Entry) => createImageBitmap(blobOf(entry.bytes));
        let length: number | null = null;
        const animated = async (slot: number) => {
            const json = await text(animation);
            renderer.loadAnimation(slot, json);
            renderer.play(slot, 0);
            length = animationTiming(json).length;
        };
        if (animation && !geometry) {
            await animated(PLAYER);
        } else if (geometry) {
            if (!texture) throw new Error("A model needs a .geo.json and a .png");
            const model = await text(geometry);
            const image = await bitmap(texture);
            renderer.loadCosmetic(COSMETIC, model, rendererSlot(request.bodySlot ?? previewSlot(type)), image);
            if (animation) await animated(COSMETIC);
            length ??= modelSheetSeconds(model, image);
        } else if (texture) {
            const still = await bitmap(texture);
            const frames = sheet && (await bitmap(sheet));
            renderer.loadCape(COSMETIC, still, frames, sheet?.path ?? "");
            if (frames) length = capeSheetSeconds(still, frames, sheet.path);
        } else {
            throw new Error("Nothing to draw in this file");
        }
        let time = seconds ?? EMOTE_AT;
        const scene: Scene = {
            canvas,
            camera: MEASURE,
            length,
            draw: (view, hidePlayer = false) => {
                renderer.setVisible(PLAYER, !skipPlayer && !hidePlayer);
                renderer.draw(view, time);
            },
            rewind: () => (time = 0),
            advance: (by) => (time += by),
        };
        return await shoot(scene, request, skipPlayer);
    } finally {
        canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
        canvas.remove();
    }
}

/** Measures the scene from the preset's side, then frames what the preset fits. */
export function presetCamera(canvas: HTMLCanvasElement, from: Camera, id: string, skipPlayer: boolean, draw: (view: Camera, hidePlayer: boolean) => void): Camera {
    const preset = presetById(id);
    const { fit, margin } = skipPlayer ? COSMETIC_ONLY : preset;
    const view: Camera = { ...from, yaw: preset.yaw, pitch: 0, distance: Math.max(from.distance, MEASURE.distance) };
    draw(view, false);
    const size: [number, number] = [canvas.width, canvas.height];
    const project = (point: number[]) => projectPoint(view, ...size, point);
    const measure = (region: Region): Rect | null => {
        if (region === "head" || region === "body") {
            if (skipPlayer) return null;
            const [[x0, y0, z0], [x1, y1, z1]] = BOXES[region];
            const corners = [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z) => project([x, y, z]))));
            return corners.map(([x, y]): Rect => [x, y, x, y]).reduce(union);
        }
        draw(view, region === "cosmetic");
        return alphaBounds(canvas);
    };
    const rect = (regions: Region[]) => regions.map(measure).reduce<Rect | null>((all, next) => (all && next ? union(all, next) : (all ?? next)), null);
    const fitted = rect(fit) ?? rect(["all"]);
    if (!fitted) throw new Error("The preview came out empty");
    const center = skipPlayer || !preset.center ? fitted : preset.center === "middle" ? null : rect(preset.center);
    const centerY = center ? (center[1] + center[3]) / 2 : project(MIDDLE)[1];
    return frameView(view, size, fitted, centerY, margin);
}
