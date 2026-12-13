/** Cape sheets name their pace, `cape.120ms.sheet`, within this range. */
export const CAPE_FRAME_MS = { min: 50, max: 5000, default: 100 };
/** Model texture sheets always play at 10 fps. */
export const MODEL_FRAME_MS = 100;
export const MIN_FRAMES = { cape: 2, model: 3 };
export const MAX_SHEET_SIDE = 16384;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** An APNG declares acTL before its first IDAT. */
export function isAnimatedPng(bytes: Uint8Array): boolean {
    if (bytes.length < 8 || PNG_SIGNATURE.some((byte, i) => bytes[i] !== byte)) return false;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let at = 8; at + 8 <= bytes.length; at += 12 + view.getUint32(at)) {
        const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
        if (type === "acTL") return true;
        if (type === "IDAT") return false;
    }
    return false;
}

/** Browsers show delays of 10 ms or less as 100 ms. */
export const frameMs = (ms: number) => (ms > 10 ? ms : 100);

/** Which source frame shows at each `step` ms tick across one loop. */
export function resample(durations: readonly number[], step: number): number[] {
    const total = durations.reduce((sum, ms) => sum + frameMs(ms), 0);
    const ticks = Math.max(1, Math.round(total / step));
    const order: number[] = [];
    let frame = 0;
    let end = frameMs(durations[0] ?? 0);
    for (let tick = 0; tick < ticks; tick++) {
        while (tick * step >= end && frame < durations.length - 1) end += frameMs(durations[++frame]);
        order.push(frame);
    }
    return order;
}

export const clampCapeMs = (ms: number) =>
    Math.min(CAPE_FRAME_MS.max, Math.max(CAPE_FRAME_MS.min, Math.round(ms / 10) * 10 || CAPE_FRAME_MS.default));

/** The source's shortest delay, as a cape pace, so no frame is dropped. */
export const suggestedCapeMs = (durations: readonly number[]) => clampCapeMs(Math.min(...durations.map(frameMs)));

export const capeSheetName = (ms: number) => (ms === CAPE_FRAME_MS.default ? "cape.sheet" : `cape.${ms}ms.sheet`);

export interface AnimatedPng {
    width: number;
    height: number;
    frames: ImageBitmap[];
    durations: number[];
}

export async function decodeAnimatedPng(blob: Blob): Promise<AnimatedPng> {
    if (typeof ImageDecoder === "undefined") throw new Error("This browser can't read animated PNGs. Try Chrome or Edge.");
    const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: "image/png" });
    try {
        await decoder.tracks.ready;
        const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
        const frames: ImageBitmap[] = [];
        const durations: number[] = [];
        for (let i = 0; i < count; i++) {
            const { image } = await decoder.decode({ frameIndex: i });
            frames.push(await createImageBitmap(image));
            durations.push((image.duration ?? 0) / 1000);
            image.close();
        }
        if (!frames.length) throw new Error("The PNG has no frames");
        return { width: frames[0].width, height: frames[0].height, frames, durations };
    } finally {
        decoder.close();
    }
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not save the sheet"))), "image/png"),
    );
}

/** The frames in `order`, stacked top to bottom. */
export function stackFrames(png: AnimatedPng, order: readonly number[]): Promise<Blob> {
    const height = png.height * order.length;
    if (height > MAX_SHEET_SIDE) {
        throw new Error(`The sheet would be ${height} pixels tall, over the ${MAX_SHEET_SIDE} limit. Use fewer frames or a longer frame time.`);
    }
    const canvas = document.createElement("canvas");
    canvas.width = png.width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    order.forEach((frame, i) => ctx.drawImage(png.frames[frame], 0, i * png.height));
    return toPng(canvas);
}
