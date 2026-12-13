import { describe, expect, test } from "vitest";
import { capeSheetName, isAnimatedPng, resample, suggestedCapeMs } from "./sheet";

const chunk = (type: string, length = 0) => [0, 0, 0, length, ...[...type].map((c) => c.charCodeAt(0)), ...Array(length + 4).fill(0)];
const png = (...types: string[]) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...types.flatMap((type) => chunk(type, type === "IHDR" ? 13 : 0))]);

describe("animation sheets", () => {
    test("only PNGs with acTL before their image data are animated", () => {
        expect(isAnimatedPng(png("IHDR", "acTL", "IDAT", "IEND"))).toBe(true);
        expect(isAnimatedPng(png("IHDR", "IDAT", "acTL", "IEND"))).toBe(false);
        expect(isAnimatedPng(png("IHDR", "IDAT", "IEND"))).toBe(false);
        expect(isAnimatedPng(new TextEncoder().encode("GIF89a"))).toBe(false);
    });

    test("frames are held for their delay on a fixed step", () => {
        expect(resample([100, 300, 100], 100)).toEqual([0, 1, 1, 1, 2]);
        expect(resample([50, 50, 50, 50], 100)).toEqual([0, 2]);
        expect(resample([0, 0], 100)).toEqual([0, 1]);
        expect(resample([30], 100)).toEqual([0]);
    });

    test("cape paces come from the source and name the sheet", () => {
        expect(suggestedCapeMs([120, 120])).toBe(120);
        expect(suggestedCapeMs([100, 300, 120])).toBe(100);
        expect(suggestedCapeMs([10, 10])).toBe(100);
        expect(suggestedCapeMs([20, 20])).toBe(50);
        expect(suggestedCapeMs([9000])).toBe(5000);
        expect(capeSheetName(100)).toBe("cape.sheet");
        expect(capeSheetName(40 + 80)).toBe("cape.120ms.sheet");
    });
});
