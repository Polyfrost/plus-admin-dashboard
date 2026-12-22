import { expect, test } from "vitest";
import { defaultPreset, frameView } from "./presets";

test("each type starts on the preset the server used, tails on their own", () => {
    expect(defaultPreset("hat")).toBe("head");
    expect(defaultPreset("cape")).toBe("back");
    expect(defaultPreset("backpack", "tail")).toBe("tail");
    expect(defaultPreset("emote")).toBe("front");
});

test("framing fills the canvas with the fitted rect and re-centres its height", () => {
    const camera = { yaw: 0, pitch: 0, distance: 100, targetY: 16 };
    const centred = frameView(camera, [800, 800], [300, 300, 500, 500], 400, 1);
    expect(centred.targetY).toBe(16);
    expect(centred.distance).toBeCloseTo(25);

    const above = frameView(camera, [800, 800], [300, 100, 500, 300], 200, 1);
    expect(above.targetY).toBeGreaterThan(16);
    expect(above.distance).toBeCloseTo(25);

    const aside = frameView(camera, [800, 800], [500, 300, 700, 500], 400, 1);
    expect(aside.distance).toBeCloseTo(75);
});
