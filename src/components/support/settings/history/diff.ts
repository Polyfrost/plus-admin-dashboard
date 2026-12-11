export type DiffLine = { kind: "same" | "add" | "del"; text: string };

export function pretty(value: unknown): string {
    if (value === undefined || value === null) return "(not set)";
    if (typeof value === "string") return value;
    return JSON.stringify(value, null, 2);
}

function primitive(value: unknown): boolean {
    return value === null || ["string", "number", "boolean"].includes(typeof value);
}

export function isPrimitiveList(value: unknown): value is (string | number | boolean | null)[] {
    return Array.isArray(value) && value.every(primitive);
}

export function listChanges(before: unknown, after: unknown): { added: string[]; removed: string[]; merged: DiffLine[] } | null {
    const old = before === null || before === undefined ? [] : before;
    const next = after === null || after === undefined ? [] : after;
    if (!isPrimitiveList(old) || !isPrimitiveList(next)) return null;
    const a = old.map((item) => String(item));
    const b = next.map((item) => String(item));
    const added = b.filter((item) => !a.includes(item));
    const removed = a.filter((item) => !b.includes(item));
    return { added, removed, merged: lineDiff(a, b) };
}

export function lineDiff(a: string[], b: string[]): DiffLine[] {
    if (a.length * b.length > 400_000) {
        return [...a.map((text) => ({ kind: "del" as const, text })), ...b.map((text) => ({ kind: "add" as const, text }))];
    }
    const rows = a.length + 1;
    const cols = b.length + 1;
    const table = new Uint32Array(rows * cols);
    for (let i = a.length - 1; i >= 0; i -= 1) {
        for (let j = b.length - 1; j >= 0; j -= 1) {
            table[i * cols + j] =
                a[i] === b[j] ? table[(i + 1) * cols + j + 1] + 1 : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
        }
    }
    const out: DiffLine[] = [];
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
            out.push({ kind: "same", text: a[i] });
            i += 1;
            j += 1;
        } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
            out.push({ kind: "del", text: a[i] });
            i += 1;
        } else {
            out.push({ kind: "add", text: b[j] });
            j += 1;
        }
    }
    while (i < a.length) out.push({ kind: "del", text: a[i++] });
    while (j < b.length) out.push({ kind: "add", text: b[j++] });
    return out;
}

export function jsonDiff(before: unknown, after: unknown): DiffLine[] {
    const a = before === undefined || before === null ? [] : JSON.stringify(before, null, 2).split("\n");
    const b = after === undefined || after === null ? [] : JSON.stringify(after, null, 2).split("\n");
    return lineDiff(a, b);
}

export function short(value: unknown): string {
    if (value === undefined || value === null) return "not set";
    if (typeof value === "string") return value;
    if (typeof value === "number") return value.toLocaleString();
    if (typeof value === "boolean") return value ? "on" : "off";
    const text = JSON.stringify(value);
    return text.length > 48 ? `${text.slice(0, 47)}…` : text;
}

export type ShownLine = DiffLine | { kind: "gap"; text: string };

export function withContext(lines: DiffLine[], around = 3): ShownLine[] {
    const keep = lines.map(() => false);
    lines.forEach((line, index) => {
        if (line.kind === "same") return;
        for (let near = Math.max(0, index - around); near <= Math.min(lines.length - 1, index + around); near += 1) keep[near] = true;
    });
    if (!keep.some(Boolean)) return lines.slice(0, around * 2);
    const out: ShownLine[] = [];
    let skipped = 0;
    lines.forEach((line, index) => {
        if (keep[index]) {
            if (skipped) out.push({ kind: "gap", text: `${skipped} more` });
            skipped = 0;
            out.push(line);
        } else {
            skipped += 1;
        }
    });
    if (skipped) out.push({ kind: "gap", text: `${skipped} more` });
    return out;
}

export function changeLines(before: unknown, after: unknown): DiffLine[] {
    const list = listChanges(before, after);
    if (list) return list.merged.map((line) => ({ ...line, text: `  ${JSON.stringify(line.text)},` }));
    const structured = (before !== null && typeof before === "object") || (after !== null && typeof after === "object");
    if (structured) return jsonDiff(before, after);
    const lines: DiffLine[] = [];
    if (before !== null && before !== undefined) lines.push({ kind: "del", text: `  ${JSON.stringify(before)}` });
    if (after !== null && after !== undefined) lines.push({ kind: "add", text: `  ${JSON.stringify(after)}` });
    return lines;
}
