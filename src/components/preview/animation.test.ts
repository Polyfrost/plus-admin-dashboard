import { expect, test } from "vitest";
import { animationTiming, capeSheetSeconds, modelSheetSeconds } from "./animation";

test("animation length comes from animation_length, else the last keyframe", () => {
    const json = (animations: unknown) => JSON.stringify({ format_version: "1.8.0", animations });
    expect(animationTiming(json({ a: { animation_length: 2.5 } }))).toEqual({ length: 2.5, loops: false });
    expect(animationTiming(json({ a: { bones: { head: { rotation: { "0.0": [0, 0, 0], "1.75": [0, 9, 0] }, scale: [1, 1, 1] } } } })).length).toBe(1.75);
    expect(animationTiming(json({ a: { loop: true, animation_length: 1 } })).loops).toBe(true);
    expect(animationTiming("not json")).toEqual({ length: 3, loops: false });
});

test("sheets loop over their stacked frames", () => {
    const still = { width: 128, height: 64 };
    const sheet = { width: 128, height: 1024 };
    expect(capeSheetSeconds(still, sheet, "cape.sheet")).toBeCloseTo(1.6);
    expect(capeSheetSeconds(still, sheet, "Cape.250MS.sheet")).toBeCloseTo(4);
    expect(capeSheetSeconds(still, sheet, "cape.40ms.sheet")).toBeCloseTo(1.6);
    expect(capeSheetSeconds(still, { width: 128, height: 100 }, "cape.sheet")).toBeNull();

    const geometry = JSON.stringify({ "minecraft:geometry": [{ description: { texture_width: 32, texture_height: 32 } }] });
    expect(modelSheetSeconds(geometry, { width: 32, height: 128 })).toBeCloseTo(0.4);
    expect(modelSheetSeconds(geometry, { width: 64, height: 64 })).toBeNull();
    expect(modelSheetSeconds("{}", { width: 32, height: 128 })).toBeNull();
});
