import { useEffect, useState } from "react";
import { Renderer } from "@/vendor/plusrenderer/index.js";
import { instantiate } from "@/vendor/plusrenderer/nameplate.js";
import { PreviewPlayer, projectPoint, type Camera, type EmoteSession } from "@/vendor/plusrenderer/preview.js";
import skinUrl from "@/vendor/plusrenderer/skin.png";
import { coverProblems, previewSlot, rendererSlot, skipsPlayer } from "@/lib/cosmetics-api";
import { alphaBounds, captureFitted } from "./capture";
import { petOptions } from "./manifest";
import { coverPng, loadNameplate, nameplateEngine, variantOf } from "./nameplateRaster";
import { previewError } from "./SessionPreview";
import { COSMETIC_ONLY, defaultPreset, frameView, presetById, union, type Rect, type Region } from "./presets";
import { blobOf, bundleFiles, looseFiles, resolveEntries, type Entry, type PreviewSource } from "./source";

const STEP = 1 / 30;
const SIZE = 384;
const COVER_SIDE = 512;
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
    /** A preset id; the type's own when unset. */
    preset?: string | null;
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

export function renderCover(request: CoverRequest): Promise<Blob> {
    const next = queue.then(() => drawCover(request));
    queue = next.catch(() => {});
    return next;
}

export async function makeCoverFile(request: CoverRequest): Promise<File> {
    const file = new File([await renderCover(request)], "auto-cover.png", { type: "image/png" });
    const bitmap = await createImageBitmap(file);
    const problems = coverProblems(file, { width: bitmap.width, height: bitmap.height });
    bitmap.close();
    if (problems.length) throw new Error(problems.join(" "));
    return file;
}

export interface AutoCover {
    file: File | null;
    busy: boolean;
    error: string | null;
}

const IDLE: AutoCover = { file: null, busy: false, error: null };

export function useAutoCover(request: CoverRequest | null, delay = 300): AutoCover {
    const [state, setState] = useState<AutoCover>(() => (request ? { file: null, busy: true, error: null } : IDLE));
    const source = request?.source ?? null;
    const type = request?.type ?? "";
    const variantKey = request?.variantKey ?? null;
    const skipPlayer = request?.skipPlayer;
    const seconds = request?.seconds ?? null;
    const bodySlot = request?.bodySlot ?? null;
    const slim = request?.slim;
    const preset = request?.preset ?? null;

    useEffect(() => {
        if (!source) {
            setState(IDLE);
            return;
        }
        let live = true;
        setState({ file: null, busy: true, error: null });
        const timer = setTimeout(() => {
            makeCoverFile({ source, type, variantKey, skipPlayer, seconds, bodySlot, slim, preset }).then(
                (file) => live && setState({ file, busy: false, error: null }),
                (error: Error) => live && setState({ file: null, busy: false, error: error.message }),
            );
        }, delay);
        return () => {
            live = false;
            clearTimeout(timer);
        };
    }, [source, type, variantKey, skipPlayer, seconds, bodySlot, slim, preset, delay]);

    return state;
}

const GAME_TEXTURE_COVER = "This nameplate draws game textures, which only show as placeholder art here. Upload a cover made in game or in Blockbench instead.";

async function drawCover({ source, type, variantKey = null, seconds = null, skipPlayer, bodySlot, slim = false, preset }: CoverRequest): Promise<Blob> {
    const entries = await resolveEntries(source);
    const files = bundleFiles(entries) ?? (type === "emote" ? looseFiles(entries) : null);
    const skip = skipsPlayer(type, skipPlayer ?? null);
    const framing = { preset: preset ?? defaultPreset(type, bodySlot), skipPlayer: skip };
    if (!files) {
        if (type === "nameplate") throw new Error("Nameplates need a bundle with a manifest.json");
        return drawLegacy(entries, bodySlot ?? previewSlot(type), seconds, framing, slim);
    }
    if (type === "nameplate") {
        const plate = loadNameplate(await nameplateEngine(), files);
        try {
            if (plate.texturesBlank) throw new Error(plate.textureNote ?? "");
            if (plate.standIns.length) throw new Error(GAME_TEXTURE_COVER);
            return await coverPng(plate, variantOf(plate, variantKey));
        } finally {
            plate.free();
        }
    }
    try {
        return await drawScene(files, type, variantKey, seconds, framing, slim);
    } catch (error) {
        throw new Error(previewError(error));
    }
}

async function drawScene(
    files: Record<string, Uint8Array>,
    type: string,
    variantKey: string | null,
    seconds: number | null,
    framing: Framing,
    slim: boolean,
): Promise<Blob> {
    const { skipPlayer } = framing;
    const [exports, image] = await Promise.all([sharedWasm(), sharedSkin()]);
    const canvas = hiddenCanvas();
    let time = 0;
    let player: PreviewPlayer | null = null;
    let asset: { free(): void } | null = null;
    try {
        player = await PreviewPlayer.create(canvas, { wasm: exports, clock: () => time, sounds: false, pixelRatio: 2 });
        const run = (seconds: number) => {
            const end = time + seconds;
            while (time < end) {
                time = Math.min(end, time + STEP);
                player!.render();
            }
        };
        const parsed = player.parse(files);
        asset = parsed;
        const kind = parsed.meta()?.kind;
        if (kind === "pet") {
            player.setPlayers(skipPlayer ? [] : [{ skin: image, slim }]);
            const pets = player.showPet(parsed, petOptions(parsed.meta(), files, variantKey));
            player.focus();
            if (seconds === null) {
                run(PET_IDLE);
            } else {
                pets.seek(seconds);
                player.render();
            }
        } else if (kind === "emote" || type === "emote") {
            player.setPlayers([{ skin: image, slim }]);
            const session: EmoteSession = player.playEmote(parsed, { loop: false, files });
            player.focus();
            player.render();
            if (seconds === null) {
                run(Number.isFinite(session.length) ? Math.min(EMOTE_AT, session.length / 2) : EMOTE_AT);
                session.pause();
            } else {
                session.seek(seconds);
                player.render();
            }
        } else {
            player.setPlayers([{ skin: skipPlayer ? hiddenSkin() : image, slim }]);
            const worn = player.wear(parsed);
            const colorway = variantKey ? worn.colorways.indexOf(variantKey) : -1;
            if (colorway >= 0) worn.setColorway(colorway);
            player.focus();
            player.render();
            if (seconds === null) {
                run(SETTLE);
                const effect = worn.namedEffects[0] ?? worn.moments[0]?.name;
                if (effect && player.fire(effect)) run(AFTER_FIRE);
            } else {
                run(seconds);
            }
        }
        const shown = skipPlayer ? hiddenSkin() : image;
        const camera = frame(canvas, player.camera, framing, (view, hidePlayer) => {
            player!.camera = { ...player!.camera, ...view };
            player!.setSkin(hidePlayer ? hiddenSkin() : shown, { index: 0 });
            player!.render();
        });
        player.camera = { ...player.camera, ...camera };
        player.setSkin(shown, { index: 0 });
        player.render();
        return await captureFitted(canvas, COVER_SIDE);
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
async function drawLegacy(
    entries: Entry[],
    bodySlot: string,
    seconds: number | null,
    framing: Framing,
    slim: boolean,
): Promise<Blob> {
    const { skipPlayer } = framing;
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
        if (animation && !geometry) {
            renderer.loadAnimation(PLAYER, await text(animation));
            renderer.play(PLAYER, 0);
        } else if (geometry) {
            if (!texture) throw new Error("A model needs a .geo.json and a .png");
            renderer.loadCosmetic(COSMETIC, await text(geometry), rendererSlot(bodySlot), await bitmap(texture));
            if (animation) {
                renderer.loadAnimation(COSMETIC, await text(animation));
                renderer.play(COSMETIC, 0);
            }
        } else if (texture) {
            renderer.loadCape(COSMETIC, await bitmap(texture), sheet && (await bitmap(sheet)), sheet?.path ?? "");
        } else {
            throw new Error("Nothing to draw in this file");
        }
        const at = seconds ?? EMOTE_AT;
        const camera = frame(canvas, MEASURE, framing, (view, hidePlayer) => {
            renderer.setVisible(PLAYER, !skipPlayer && !hidePlayer);
            renderer.draw(view, at);
        });
        renderer.setVisible(PLAYER, !skipPlayer);
        renderer.draw(camera, at);
        return await captureFitted(canvas, COVER_SIDE);
    } finally {
        canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
        canvas.remove();
    }
}

interface Framing {
    preset: string;
    skipPlayer: boolean;
}

/** Measures the scene from the preset's side, then frames what the preset fits. */
function frame(canvas: HTMLCanvasElement, from: Camera, { preset: id, skipPlayer }: Framing, draw: (view: Camera, hidePlayer: boolean) => void): Camera {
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
