import { expect, test } from "vitest";
import { projectPoint } from "@/vendor/plusrenderer/preview.js";
import { panView } from "./ViewControls";

test("moving the view keeps what's under the pointer with it, from any angle", () => {
    for (const [yaw, pitch] of [[0, 0], [23, 0], [203, 40], [-120, -60]]) {
        const camera = { yaw, pitch, distance: 90, targetX: 2, targetY: 16, targetZ: -3 };
        const grabbed = [2, 16, -3];
        const [x, y] = projectPoint(camera, 600, 600, grabbed);
        panView(camera, 50, -30, 600);
        const [movedX, movedY] = projectPoint(camera, 600, 600, grabbed);
        expect(movedX - x).toBeCloseTo(50);
        expect(movedY - y).toBeCloseTo(-30);
    }
});
