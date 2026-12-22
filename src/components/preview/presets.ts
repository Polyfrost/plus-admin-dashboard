import type { Camera } from "@/vendor/plusrenderer/preview.js";

export type Region = "cosmetic" | "head" | "body" | "all";
/** `[left, top, right, bottom]` in canvas pixels. */
export type Rect = [number, number, number, number];

export interface RenderPreset {
    id: string;
    label: string;
    yaw: number;
    fit: Region[];
    /** Centred on the fitted regions unless set. */
    center?: Region[] | "middle";
    margin: number;
}

export const CUSTOM = "custom";

// The server renderer's placements: level, turned 0.4 rad, back-worn ones from behind.
const FRONT = 23;
const BACK = 203;

export const PRESETS: RenderPreset[] = [
    { id: "front", label: "Full body, front", yaw: FRONT, fit: ["all"], margin: 1.1 },
    { id: "back", label: "Full body, back", yaw: BACK, fit: ["all"], margin: 1.1 },
    { id: "head", label: "Head", yaw: FRONT, fit: ["head", "cosmetic"], margin: 1.3 },
    { id: "feet", label: "Feet", yaw: FRONT, fit: ["cosmetic"], margin: 1.6 },
    { id: "shoulder", label: "Shoulder", yaw: FRONT, center: ["cosmetic"], fit: ["cosmetic", "head"], margin: 1.35 },
    { id: "wings", label: "Wings", yaw: BACK, center: "middle", fit: ["cosmetic", "body"], margin: 1.6 },
    { id: "backpack", label: "Backpack", yaw: BACK, fit: ["cosmetic", "body", "head"], margin: 1.4 },
    { id: "tail", label: "Tail", yaw: 235, fit: ["cosmetic", "body"], margin: 1.5 },
];

export const COSMETIC_ONLY: Pick<RenderPreset, "fit" | "margin"> = { fit: ["cosmetic"], margin: 1.6 };

const BY_TYPE: Record<string, string> = {
    hat: "head",
    glasses: "head",
    boots: "feet",
    shoulder: "shoulder",
    wings: "wings",
    backpack: "backpack",
    cape: "back",
};

export const defaultPreset = (type: string, slot?: string | null) => (slot === "tail" ? "tail" : (BY_TYPE[type] ?? "front"));

export const presetById = (id: string) => PRESETS.find((preset) => preset.id === id) ?? PRESETS[0];

export const union = (a: Rect, b: Rect): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

const TAN = Math.tan((45 / 2) * (Math.PI / 180));

/** Fills the canvas with `fit` times `margin`, measured at `camera`. Only the height is re-centred, so sideways offsets widen the frame. */
export function frameView(camera: Camera, [width, height]: [number, number], fit: Rect, centerY: number, margin: number): Camera {
    const perPixel = (2 * camera.distance * TAN) / height;
    const halfHeight = ((fit[3] - fit[1]) / 2) * margin + Math.abs(centerY - (fit[1] + fit[3]) / 2);
    const halfWidth = ((fit[2] - fit[0]) / 2) * margin + Math.abs((fit[0] + fit[2]) / 2 - width / 2);
    const half = Math.max(halfHeight, (halfWidth * height) / width) * perPixel;
    return {
        ...camera,
        targetY: camera.targetY + (height / 2 - centerY) * perPixel,
        distance: Math.min(400, Math.max(12, half / TAN)),
    };
}
