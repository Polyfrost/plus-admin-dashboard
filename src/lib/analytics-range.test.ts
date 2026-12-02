import { describe, expect, it } from "vitest";
import { correlation, linearFit } from "@/lib/analytics";
import { previousRange } from "@/lib/analytics-range";

describe("analytics ranges", () => {
    it("compares with the period of the same length just before", () => {
        expect(previousRange({ start: "2026-12-01", end: "2026-12-07" })).toEqual({
            start: "2026-11-24",
            end: "2026-11-30",
        });
        expect(previousRange({ start: "2026-12-02", end: "2026-12-02" })).toEqual({
            start: "2026-12-01",
            end: "2026-12-01",
        });
        expect(previousRange({ start: null, end: null })).toBeNull();
        expect(previousRange({ start: "2026-12-01", end: "2026-12-07" }, "2026-11-25")).toBeNull();
    });
});

describe("analytics math", () => {
    it("fits and correlates", () => {
        expect(correlation([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1);
        expect(correlation([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1);
        expect(correlation([1, 1, 1], [1, 2, 3])).toBeNull();
        expect(linearFit([0, 1, 2], [1, 3, 5])).toEqual({ slope: 2, intercept: 1 });
    });
});
