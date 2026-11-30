import { expect, test } from "vitest";
import { toggleRange } from "./selection";

const order = ["a", "b", "c", "d", "e"];

test("plain click toggles one", () => {
    expect(toggleRange(order, [], "b", false, null)).toEqual(["b"]);
    expect(toggleRange(order, ["b"], "b", false, "b")).toEqual([]);
});

test("shift-click selects the range from the anchor, either direction", () => {
    expect(toggleRange(order, ["b"], "d", true, "b").sort()).toEqual(["b", "c", "d"]);
    expect(toggleRange(order, ["d"], "b", true, "d").sort()).toEqual(["b", "c", "d"]);
});

test("shift-click on a selected item clears the range", () => {
    expect(toggleRange(order, ["a", "b", "c", "d"], "c", true, "a")).toEqual(["d"]);
});

test("unknown anchor falls back to a single toggle", () => {
    expect(toggleRange(order, [], "c", true, "zzz")).toEqual(["c"]);
});
