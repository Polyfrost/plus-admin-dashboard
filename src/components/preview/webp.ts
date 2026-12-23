const fourcc = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

function chunk(id: string, ...parts: Uint8Array[]): Uint8Array {
    const size = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(8 + size + (size & 1));
    for (let i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
    new DataView(out.buffer).setUint32(4, size, true);
    let at = 8;
    for (const part of parts) {
        out.set(part, at);
        at += part.length;
    }
    return out;
}

const u24 = (value: number) => [value & 255, (value >> 8) & 255, (value >> 16) & 255];

/** The image chunks of a still WebP, which is what an animation frame holds. */
function imageChunks(webp: Uint8Array): Uint8Array[] {
    const view = new DataView(webp.buffer, webp.byteOffset, webp.byteLength);
    const found: Uint8Array[] = [];
    for (let at = 12; at + 8 <= webp.length; ) {
        const size = view.getUint32(at + 4, true);
        const end = at + 8 + size + (size & 1);
        if (["ALPH", "VP8 ", "VP8L"].includes(fourcc(webp, at))) found.push(webp.subarray(at, end));
        at = end;
    }
    return found;
}

/** Joins still WebPs of one size into an endlessly looping one. */
export function muxWebp(frames: Uint8Array[], width: number, height: number, frameMs: number): Uint8Array {
    const size = [...u24(width - 1), ...u24(height - 1)];
    // 0x12 is animation and alpha; a frame's 2 replaces the last frame instead of blending over it.
    const head = new Uint8Array([0x12, 0, 0, 0, ...size]);
    const frameHead = new Uint8Array([0, 0, 0, 0, 0, 0, ...size, ...u24(frameMs), 2]);
    return chunk(
        "RIFF",
        new TextEncoder().encode("WEBP"),
        chunk("VP8X", head),
        chunk("ANIM", new Uint8Array(6)),
        ...frames.map((frame) => chunk("ANMF", frameHead, ...imageChunks(frame))),
    );
}

export async function stillWebp(canvas: HTMLCanvasElement): Promise<Uint8Array> {
    // Quality 1 is lossless in Chrome, which keeps pixel art sharp.
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 1));
    if (blob?.type !== "image/webp") throw new Error("This browser can't make animated previews. Use Chrome, Edge or Firefox.");
    return new Uint8Array(await blob.arrayBuffer());
}

export const allSame = (frames: Uint8Array[]) =>
    frames.every((frame) => frame.length === frames[0].length && frame.every((byte, i) => byte === frames[0][i]));
