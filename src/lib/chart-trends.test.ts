import { describe, expect, it } from "vitest";
import { bucketsAhead, fitTrend, type TrendCurve } from "@/lib/chart-trends";

const days = Array.from({ length: 8 }, (_, index) => `2026-12-0${index + 1}`);
const later = Date.parse("2027-01-01T00:00:00Z");

function expectFit(curve: TrendCurve, at: (position: number) => number) {
    const fitted = fitTrend(days, days.slice(0, 6).map((_, index) => at(index + 1)), curve, later)!;
    fitted.forEach((value, index) => expect(value).toBeCloseTo(at(index + 1)));
}

describe("fitTrend", () => {
    it("recovers each curve and carries it past the data", () => {
        expectFit("linear", (n) => 10 + 3 * n);
        expectFit("exponential", (n) => 5 * Math.exp(0.3 * n));
        expectFit("logarithmic", (n) => 2 + 7 * Math.log(n));
        expectFit("power", (n) => 4 * n ** 1.5);
    });

    it("ignores a bucket that is still running", () => {
        const now = Date.parse("2026-12-05T06:00:00Z");
        const fitted = fitTrend(days, [10, 20, 30, 40, 3], "linear", now)!;
        expect(fitted[4]).toBeCloseTo(50);
    });

    it("spaces points by date and starts at the first known one", () => {
        const gappy = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05"];
        expect(fitTrend(gappy, [null, 20, 30, 50], "linear", later)).toEqual([
            null,
            expect.closeTo(20),
            expect.closeTo(30),
            expect.closeTo(50),
        ]);
    });

    it("stays finite on zeros and negatives, and never dips below a non-negative series", () => {
        for (const values of [[0, 0, 0, 0], [0, 4, 0, 9], [-5, 3, -2, 8], [-5, -5, -5]]) {
            for (const curve of ["exponential", "power"] as const) {
                expect(fitTrend(days, values, curve, later)!.every(Number.isFinite)).toBe(true);
            }
        }
        expect(Math.min(...(fitTrend(days, [9, 5, 1], "linear", later) as number[]))).toBe(0);
    });

    it("needs three points", () => {
        expect(fitTrend(days, [1, null, 2], "linear", later)).toBeNull();
        expect(fitTrend([], [], "linear", later)).toBeNull();
    });
});

describe("bucketsAhead", () => {
    it("continues daily and hourly keys", () => {
        expect(bucketsAhead(["2026-12-30", "2026-12-31"]).map((one) => one.x)).toEqual(["2027-01-01"]);
        expect(bucketsAhead(["2026-12-02T22:00:00Z", "2026-12-02T23:00:00Z"]).map((one) => one.x)).toEqual([
            "2026-12-03T00:00:00.000Z",
        ]);
        expect(bucketsAhead([])).toEqual([]);
    });
});
