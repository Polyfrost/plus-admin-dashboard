import { describe, expect, test } from "vitest";
import { BYTE_UNITS, formatWithUnit, pickUnit, toBase, unitsForKey } from "./unit-input";

describe("unit input", () => {
    test("durations start at the field's own unit", () => {
        expect(unitsForKey("timeout_ms")[1].factor).toBe(1000);
        expect(unitsForKey("retention_days").map((unit) => unit.label)).toEqual(["days"]);
    });

    test("picks the largest exact unit", () => {
        expect(formatWithUnit(5368709120, BYTE_UNITS)).toBe("5 GB");
        expect(formatWithUnit(1.5 * 1024 ** 3, BYTE_UNITS)).toBe("1.5 GB");
        expect(formatWithUnit(16 * 1024 ** 2, BYTE_UNITS)).toBe("16 MB");
        // 1.2 GiB rounded down to a byte has no short exact form.
        expect(pickUnit(1288490188, BYTE_UNITS)).toBe(0);
        expect(pickUnit(0, BYTE_UNITS)).toBe(0);
        const secs = unitsForKey("x_secs");
        expect(formatWithUnit(90 * 86400, secs)).toBe("90 days");
        expect(formatWithUnit(3600, secs)).toBe("1 hour");
        expect(formatWithUnit(90, secs)).toBe("1.5 minutes");
    });

    test("stores whole base units only", () => {
        const [b, , mb, gb] = BYTE_UNITS;
        expect(toBase("5", gb, b)).toEqual({ value: 5368709120 });
        expect(toBase("5", mb, b)).toEqual({ value: 5242880 });
        expect(toBase("1.1", { label: "s", factor: 1000, name: "seconds" }, b)).toEqual({ value: 1100 });
        expect(toBase("0.5", b, b)).toEqual({ error: "Has to be a whole number of bytes" });
        expect(toBase("-1", b, b)).toEqual({ error: "Can't be negative" });
        expect(toBase("", b, b)).toEqual({ error: "Enter a number" });
        expect(toBase("1e30", b, b)).toEqual({ error: "Too large" });
    });
});
