import { expect, test } from "vitest";
import { sortedOrder } from "./table-sort";

const values = [
    ["banana", 2],
    ["Apple", 10],
    ["cherry", null],
    ["apple", 1],
];

test("numbers sort numerically with empty cells last", () => {
    expect(sortedOrder(values, 1, true)).toEqual([1, 0, 3, 2]);
    expect(sortedOrder(values, 1, false)).toEqual([3, 0, 1, 2]);
});

test("text sorts alphabetically, ignoring case and keeping ties in order", () => {
    expect(sortedOrder(values, 0, false)).toEqual([1, 3, 0, 2]);
    expect(sortedOrder(values, 0, true)).toEqual([2, 0, 1, 3]);
});
