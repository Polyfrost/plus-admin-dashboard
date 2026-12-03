import { describe, expect, it } from "vitest";
import { NOTE_MARKERS, placeMarkers, type ChartMarker } from "@/lib/chart-markers";

const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
const marker = (start: string, end?: string): ChartMarker => ({ group: NOTE_MARKERS, name: "n", start, end });
const spans = (markers: ChartMarker[], x = days) =>
    placeMarkers(markers, x).map(({ from, to }) => [from, to]);

describe("placeMarkers", () => {
    it("puts a moment on the day it falls in", () => {
        expect(spans([marker("2026-12-02T15:30:00Z"), marker("2026-12-04")])).toEqual([[1, 1], [3, 3]]);
    });

    it("drops markers outside the chart", () => {
        expect(spans([marker("2026-11-30T23:59:00Z"), marker("2026-12-05T00:00:00Z")])).toEqual([]);
        expect(spans([marker("2026-11-01", "2026-12-01")])).toEqual([]);
    });

    it("treats a span's end as exclusive and clamps it to the chart", () => {
        expect(spans([marker("2026-12-02T00:00:00Z", "2026-12-04T00:00:00Z")])).toEqual([[1, 2]]);
        expect(spans([marker("2026-11-20", "2027-01-01")])).toEqual([[0, 3]]);
    });

    it("works on hourly keys", () => {
        const hours = ["2026-12-02T10:00:00Z", "2026-12-02T11:00:00Z", "2026-12-02T12:00:00Z"];
        expect(spans([marker("2026-12-02T11:45:00Z"), marker("2026-12-01", "2026-12-03")], hours)).toEqual([[1, 1], [0, 2]]);
    });
});
