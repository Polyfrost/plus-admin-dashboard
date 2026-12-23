import { expect, test } from "vitest";
import { allSame, muxWebp } from "./webp";

const bytes = (text: string) => new TextEncoder().encode(text);
const still = (id: string, data: number[]) =>
    new Uint8Array([...bytes("RIFF"), 0, 0, 0, 0, ...bytes("WEBP"), ...bytes("EXIF"), 1, 0, 0, 0, 9, 0, ...bytes(id), data.length, 0, 0, 0, ...data, ...(data.length & 1 ? [0] : [])]);

test("frames are joined into one looping animation, keeping only their image data", () => {
    const out = muxWebp([still("VP8L", [1, 2, 3]), still("VP8L", [4, 5])], 384, 300, 50);
    const view = new DataView(out.buffer);
    const text = String.fromCharCode(...out);
    expect(view.getUint32(4, true)).toBe(out.length - 8);
    expect(text.slice(8, 16)).toBe("WEBPVP8X");
    expect(out[20]).toBe(0x12);
    expect(view.getUint16(24, true) + 1).toBe(384);
    expect(view.getUint16(27, true) + 1).toBe(300);
    expect(text.match(/ANMF/g)).toHaveLength(2);
    expect(text).not.toContain("EXIF");
    const frame = text.indexOf("ANMF");
    expect(view.getUint32(frame + 4, true)).toBe(16 + 12);
    expect(out[frame + 8 + 12]).toBe(50);
    expect(out[frame + 8 + 15]).toBe(2);
    expect(text.slice(frame + 24, frame + 28)).toBe("VP8L");
});

test("a loop where nothing moves is told apart", () => {
    expect(allSame([new Uint8Array([1, 2]), new Uint8Array([1, 2])])).toBe(true);
    expect(allSame([new Uint8Array([1, 2]), new Uint8Array([1, 3])])).toBe(false);
});
