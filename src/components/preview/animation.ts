import { CAPE_FRAME_MS, MIN_FRAMES, MODEL_FRAME_MS } from "@/lib/sheet";

/**
 * How long a Bedrock animation file runs and whether it loops by itself: the
 * longest `animation_length`, else its last keyframe. Used to replay one-shot
 * animations, since the renderer doesn't say when they end.
 */
export function animationTiming(json: string): { length: number; loops: boolean } {
    try {
        const animations = Object.values(JSON.parse(json).animations ?? {}) as Record<string, unknown>[];
        let length = 0;
        let loops = false;
        for (const animation of animations) {
            if (animation.loop === true || animation.loop === "true") loops = true;
            if (typeof animation.animation_length === "number") {
                length = Math.max(length, animation.animation_length);
                continue;
            }
            for (const bone of Object.values((animation.bones ?? {}) as Record<string, Record<string, unknown>>)) {
                for (const channel of Object.values(bone ?? {})) {
                    if (!channel || typeof channel !== "object" || Array.isArray(channel)) continue;
                    for (const key of Object.keys(channel)) {
                        const time = Number(key);
                        if (Number.isFinite(time)) length = Math.max(length, time);
                    }
                }
            }
        }
        return { length: length || 3, loops };
    } catch {
        return { length: 3, loops: false };
    }
}

interface Size {
    width: number;
    height: number;
}

const stacked = (still: Size, sheet: Size, least: number) => {
    const frames = still.width === sheet.width ? sheet.height / still.height : 0;
    return Number.isInteger(frames) && frames >= least ? frames : 0;
};

/** One loop of an animated cape, paced by its sheet's name as the renderer does. */
export function capeSheetSeconds(still: Size, sheet: Size, name: string): number | null {
    const named = Number(/(?:^|\.)(\d+)ms\.sheet$/i.exec(name)?.[1]);
    const ms = named >= CAPE_FRAME_MS.min && named <= CAPE_FRAME_MS.max ? named : CAPE_FRAME_MS.default;
    const frames = stacked(still, sheet, MIN_FRAMES.cape);
    return frames ? (frames * ms) / 1000 : null;
}

/** One loop of a model whose texture stacks frames, or null when it holds one. */
export function modelSheetSeconds(geometry: string, texture: Size): number | null {
    try {
        const { texture_width: width, texture_height: height } = JSON.parse(geometry)["minecraft:geometry"][0].description;
        return (stacked({ width, height }, texture, MIN_FRAMES.model) * MODEL_FRAME_MS) / 1000 || null;
    } catch {
        return null;
    }
}
