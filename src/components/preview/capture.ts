import type { Rect } from "./presets";

export function captureSquare(source: HTMLCanvasElement): Promise<Blob> {
    const side = Math.min(source.width, source.height);
    return toPng(cut(source, { x: (source.width - side) / 2, y: (source.height - side) / 2, side }, side));
}

export const toPng = (canvas: HTMLCanvasElement): Promise<Blob> =>
    new Promise((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not save the picture"))), "image/png"),
    );

export function alphaBounds(source: HTMLCanvasElement): Rect | null {
    const copy = document.createElement("canvas");
    copy.width = source.width;
    copy.height = source.height;
    const ctx = copy.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(source, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, copy.width, copy.height);
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (data[(y * width + x) * 4 + 3] === 0) continue;
            if (x < left) left = x;
            if (x > right) right = x;
            if (y < top) top = y;
            if (y > bottom) bottom = y;
        }
    }
    return right < 0 ? null : [left, top, right + 1, bottom + 1];
}

export interface Square {
    x: number;
    y: number;
    side: number;
}

export function padded([left, top, right, bottom]: Rect, padding = 0.08): Square {
    const side = Math.ceil(Math.max(right - left, bottom - top) * (1 + padding * 2));
    return { x: (left + right) / 2 - side / 2, y: (top + bottom) / 2 - side / 2, side };
}

/** A copy of `square`, shrunk to `size` when it's larger. */
export function cut(source: HTMLCanvasElement, { x, y, side }: Square, size: number): HTMLCanvasElement {
    const out = Math.min(size, side);
    const target = document.createElement("canvas");
    target.width = out;
    target.height = out;
    const draw = target.getContext("2d")!;
    draw.imageSmoothingQuality = "high";
    draw.drawImage(source, x, y, side, side, 0, 0, out, out);
    return target;
}
