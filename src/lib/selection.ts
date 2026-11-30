/**
 * Toggles `id` the way file managers and Gmail do: a plain click flips one
 * item, a shift-click sets every item between the last click (`anchor`) and
 * this one, in `order`, to the clicked item's new state.
 */
export function toggleRange<K>(
    order: readonly K[],
    selected: readonly K[],
    id: K,
    shift: boolean,
    anchor: K | null,
): K[] {
    const on = !selected.includes(id);
    let ids = [id];
    if (shift && anchor !== null) {
        const from = order.indexOf(anchor);
        const to = order.indexOf(id);
        if (from >= 0 && to >= 0) ids = order.slice(Math.min(from, to), Math.max(from, to) + 1);
    }
    const next = new Set(selected);
    for (const key of ids) {
        if (on) next.add(key);
        else next.delete(key);
    }
    return [...next];
}
