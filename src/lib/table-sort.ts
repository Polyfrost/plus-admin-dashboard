export type SortValue = string | number | null | undefined;

/** Row indices ordered by `column`; empty cells always go last, ties keep their order. */
export function sortedOrder(
    values: SortValue[][],
    column: number,
    desc: boolean,
): number[] {
    return values
        .map((_, index) => index)
        .sort((a, b) => {
            const x = values[a][column];
            const y = values[b][column];
            if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
            const order =
                typeof x === "number" && typeof y === "number"
                    ? x - y
                    : String(x).localeCompare(String(y), undefined, {
                          sensitivity: "base",
                      });
            return desc ? -order : order;
        });
}
