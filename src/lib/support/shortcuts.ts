import { useEffect, useRef } from "react";

export function isTyping(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag === "INPUT") {
        const type = (target as HTMLInputElement).type;
        return !["checkbox", "radio", "button", "submit", "reset", "range"].includes(type);
    }
    return target.closest("[role=combobox], [role=listbox], [cmdk-input]") !== null;
}

export function dialogOpen(): boolean {
    return document.querySelector("[role=dialog][data-state=open], [role=alertdialog][data-state=open]") !== null;
}

export function useShortcut(
    key: string,
    handler: (event: KeyboardEvent) => void,
    options: { enabled?: boolean; inDialog?: boolean } = {},
) {
    const latest = useRef(handler);
    latest.current = handler;
    const enabled = options.enabled ?? true;
    const inDialog = options.inDialog ?? false;
    useEffect(() => {
        if (!enabled) return;
        const listener = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
            if (event.key !== key) return;
            if (isTyping(event.target)) return;
            if (!inDialog && dialogOpen()) return;
            event.preventDefault();
            latest.current(event);
        };
        window.addEventListener("keydown", listener);
        return () => window.removeEventListener("keydown", listener);
    }, [key, enabled, inDialog]);
}

export interface ShortcutGroup {
    title: string;
    rows: { label: string; keys: string[] }[];
}

export const SHORTCUT_GROUPS: ShortcutGroup[][] = [
    [
        {
            title: "Queue",
            rows: [
                { label: "Next ticket", keys: ["j"] },
                { label: "Previous ticket", keys: ["k"] },
                { label: "Open the selected ticket", keys: ["Enter"] },
                { label: "Claim", keys: ["c"] },
            ],
        },
        {
            title: "General",
            rows: [
                { label: "Show shortcuts", keys: ["?"] },
                { label: "Close a sheet or dialog", keys: ["Esc"] },
            ],
        },
    ],
    [
        {
            title: "Ticket",
            rows: [
                { label: "Reply", keys: ["r"] },
                { label: "Internal note", keys: ["n"] },
                { label: "Whisper to Frost", keys: ["w"] },
                { label: "Resolve", keys: ["e"] },
                { label: "Claim", keys: ["c"] },
            ],
        },
        {
            title: "In the reply box",
            rows: [
                { label: "Pick a macro", keys: ["/"] },
                { label: "Mention staff in a note", keys: ["@"] },
                { label: "Send", keys: ["Enter"] },
                { label: "New line", keys: ["Shift", "Enter"] },
            ],
        },
    ],
];

export const SHORTCUTS: { keys: string[]; label: string; where: string }[] = SHORTCUT_GROUPS.flat().flatMap((group) =>
    group.rows.map((row) => ({ keys: row.keys, label: row.label, where: group.title })),
);
