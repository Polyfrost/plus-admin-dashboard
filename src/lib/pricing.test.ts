import { describe, expect, test } from "vitest";
import { dollarsToMinor, percentToBp, regionalMinor } from "./pricing";

describe("regional pricing", () => {
    test("a percentage becomes basis points within the backend's range", () => {
        expect(percentToBp("65")).toEqual({ value: 6500 });
        expect(percentToBp(" 65% ")).toEqual({ value: 6500 });
        expect(percentToBp("0.07")).toEqual({ value: 7 });
        expect(percentToBp("0.01")).toEqual({ value: 1 });
        expect(percentToBp("1000")).toEqual({ value: 100000 });
        expect(percentToBp("1000.01")).toHaveProperty("error");
        expect(percentToBp("0")).toHaveProperty("error");
        expect(percentToBp("12.345")).toHaveProperty("error");
        expect(percentToBp("")).toHaveProperty("error");
        expect(percentToBp("abc")).toHaveProperty("error");
    });

    test("prices round halves up like the backend", () => {
        expect(regionalMinor(999, 10000)).toBe(999);
        expect(regionalMinor(999, 6500)).toBe(649);
        expect(regionalMinor(999, 3500)).toBe(350);
        expect(regionalMinor(10, 2500)).toBe(3);
        expect(regionalMinor(999, 5000, 449)).toBe(449);
        expect(regionalMinor(999, 5000, 0)).toBe(0);
    });

    test("typed dollars as cents", () => {
        expect(dollarsToMinor("6.49")).toEqual({ value: 649 });
        expect(dollarsToMinor("$4")).toEqual({ value: 400 });
        expect(dollarsToMinor("0")).toEqual({ value: 0 });
        expect(dollarsToMinor("1.005")).toHaveProperty("error");
        expect(dollarsToMinor("-1")).toHaveProperty("error");
        expect(dollarsToMinor("")).toHaveProperty("error");
    });
});
