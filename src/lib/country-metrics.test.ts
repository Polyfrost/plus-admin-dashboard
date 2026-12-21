import { expect, it } from "vitest";
import type { CountryOrders, EngagementBucket } from "@/lib/analytics";
import { retentionView, revenueView } from "@/lib/country-metrics";
import outlines from "@/lib/world-map.json";

const bucket = (from: string, retained: number, eligible: number): EngagementBucket => {
    const point = (day_offset: number) => ({ day_offset, eligible, retained, rate: eligible ? retained / eligible : null });
    return { from, players: eligible, retention: [point(1), point(7)], week_2: point(0) };
};

it("ranks countries with too few players last, whatever their rate", () => {
    const { values } = retentionView("d7", [bucket("MT", 1, 1), bucket("DE", 20, 100), bucket("US", 30, 100)]);
    expect(values.map((one) => [one.code, one.thin])).toEqual([["US", false], ["DE", false], ["MT", true]]);
});

it("keeps an unknown billing country and sorts by the chosen metric", () => {
    const row = (country: string | null, orders: number, gross_minor: number): CountryOrders =>
        ({ country, orders, buyers: orders, gross_minor, tax_minor: 0 });
    const rows = [row(null, 5, 100), row("de", 1, 900)];
    expect(revenueView("gross", rows).values.map((one) => one.code)).toEqual(["DE", ""]);
    expect(revenueView("orders", rows).rows.map((one) => one.code)).toEqual(["", "DE"]);
});

it("has an outline for countries the source data lacks a code for", () => {
    for (const code of ["US", "FR", "XK", "GF", "RE", "SG", "GI"]) expect(outlines).toHaveProperty(code);
});
