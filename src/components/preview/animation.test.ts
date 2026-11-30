import { expect, test } from "vitest";
import { animationTiming } from "./animation";

test("animation length comes from animation_length, else the last keyframe", () => {
    const json = (animations: unknown) => JSON.stringify({ format_version: "1.8.0", animations });
    expect(animationTiming(json({ a: { animation_length: 2.5 } }))).toEqual({ length: 2.5, loops: false });
    expect(animationTiming(json({ a: { bones: { head: { rotation: { "0.0": [0, 0, 0], "1.75": [0, 9, 0] }, scale: [1, 1, 1] } } } })).length).toBe(1.75);
    expect(animationTiming(json({ a: { loop: true, animation_length: 1 } })).loops).toBe(true);
    expect(animationTiming("not json")).toEqual({ length: 3, loops: false });
});
