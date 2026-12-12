export type Os = "windows" | "macos" | "linux";
export type Launcher = "oneclient" | "vanilla";

export const OS_LABELS: Record<Os, string> = {
    windows: "Windows",
    macos: "macOS",
    linux: "Linux",
};

export const LAUNCHER_LABELS: Record<Launcher, string> = {
    oneclient: "OneClient",
    vanilla: "Minecraft Launcher",
};

const ALL_OS: Os[] = ["windows", "macos", "linux"];

type Piece = { text: string } | { tag: string };

type Node =
    | { kind: "text"; text: string }
    | { kind: "player" }
    | { kind: "ticket" }
    | { kind: "unknown"; tag: string }
    | { kind: "block"; block: Block };

interface Section {
    os: Os | null;
    launcher: Launcher | null;
    nodes: Node[];
}

interface Block {
    intro: Node[];
    sections: Section[];
}

function pieces(body: string): Piece[] {
    const out: Piece[] = [];
    let rest = body;
    for (;;) {
        const start = rest.indexOf("{{");
        if (start < 0) break;
        const after = rest.slice(start + 2);
        const end = after.indexOf("}}");
        if (end < 0) break;
        if (start > 0) out.push({ text: rest.slice(0, start) });
        out.push({ tag: after.slice(0, end).trim() });
        rest = after.slice(end + 2);
    }
    if (rest) out.push({ text: rest });
    return out;
}

function variant(tag: string): { os: Os | null; launcher: Launcher | null } | null {
    let os: Os | null = null;
    let launcher: Launcher | null = null;
    let words = 0;
    for (const word of tag.split(/\s+/).filter(Boolean)) {
        words += 1;
        if (word === "windows" || word === "macos" || word === "linux") {
            if (os) return null;
            os = word;
        } else if (word === "oneclient" || word === "vanilla") {
            if (launcher) return null;
            launcher = word;
        } else {
            return null;
        }
    }
    return words > 0 ? { os, launcher } : null;
}

function parse(body: string): { nodes: Node[] } | { error: string } {
    const top: Node[] = [];
    let block: Block | null = null;
    for (const piece of pieces(body)) {
        let node: Node;
        if ("text" in piece) {
            node = { kind: "text", text: piece.text };
        } else if (piece.tag === "os") {
            if (block) return { error: "An {{os}} block can't hold another {{os}} block." };
            block = { intro: [], sections: [] };
            continue;
        } else if (piece.tag === "/os") {
            if (!block) return { error: "{{/os}} has no {{os}} to close." };
            if (block.sections.length === 0) {
                return { error: "An {{os}} block needs at least one variant, such as {{windows}}." };
            }
            top.push({ kind: "block", block });
            block = null;
            continue;
        } else if (piece.tag === "player") {
            node = { kind: "player" };
        } else if (piece.tag === "ticket") {
            node = { kind: "ticket" };
        } else {
            const found = variant(piece.tag);
            if (found) {
                if (!block) return { error: `{{${piece.tag}}} only works inside an {{os}} block.` };
                block.sections.push({ ...found, nodes: [] });
                continue;
            }
            node = { kind: "unknown", tag: piece.tag };
        }
        if (block) {
            const last = block.sections[block.sections.length - 1];
            if (last) last.nodes.push(node);
            else block.intro.push(node);
        } else {
            top.push(node);
        }
    }
    if (block) return { error: "An {{os}} block is missing its {{/os}}." };
    return { nodes: top };
}

function unknownIn(nodes: Node[]): string | null {
    for (const node of nodes) {
        if (node.kind === "unknown") return node.tag;
        if (node.kind === "block") {
            const found =
                unknownIn(node.block.intro) ??
                node.block.sections.map((section) => unknownIn(section.nodes)).find((tag) => tag !== null);
            if (found !== null && found !== undefined) return found;
        }
    }
    return null;
}

export function checkTemplate(body: string): string | null {
    const parsed = parse(body);
    if ("error" in parsed) return parsed.error;
    const unknown = unknownIn(parsed.nodes);
    return unknown === null ? null : `Unknown placeholder {{${unknown}}}.`;
}

export interface SampleSetup {
    os: Os | null;
    oneclient: boolean;
}

export interface SampleValues {
    player: string;
    ticket: string;
    setup: SampleSetup;
}

function trimLines(text: string): string {
    return text.replace(/^[\r\n]+|[\r\n]+$/g, "");
}

function renderNodes(nodes: Node[], values: SampleValues): string {
    let out = "";
    for (const node of nodes) {
        if (node.kind === "text") out += node.text;
        else if (node.kind === "player") out += values.player;
        else if (node.kind === "ticket") out += values.ticket;
        else if (node.kind === "unknown") out += `{{${node.tag}}}`;
        else out += renderBlock(node.block, values);
    }
    return out;
}

function renderBlock(block: Block, values: SampleValues): string {
    const { setup } = values;
    const systems = setup.os ? [setup.os] : ALL_OS;
    const launchers: Launcher[] = setup.oneclient ? ["oneclient"] : ["oneclient", "vanilla"];
    const parts: string[] = [];
    let labelled = false;
    const intro = trimLines(renderNodes(block.intro, values));
    if (intro) parts.push(intro);
    for (const section of block.sections) {
        if ((section.os && !systems.includes(section.os)) || (section.launcher && !launchers.includes(section.launcher))) {
            continue;
        }
        const text = trimLines(renderNodes(section.nodes, values));
        const os = section.os && !setup.os ? OS_LABELS[section.os] : null;
        const launcher = section.launcher && !setup.oneclient ? LAUNCHER_LABELS[section.launcher] : null;
        const label = os && launcher ? `${os} (${launcher})` : (os ?? launcher);
        if (label) {
            labelled = true;
            parts.push(`**${label}**\n${text}`);
        } else {
            parts.push(text);
        }
    }
    return parts.join(labelled ? "\n\n" : "\n");
}

export function renderSample(body: string, values: SampleValues): string {
    const parsed = parse(body);
    if ("error" in parsed) return body;
    return renderNodes(parsed.nodes, values);
}

export const OS_BLOCK = [
    "{{os}}",
    "{{windows}}",
    "...",
    "{{macos}}",
    "...",
    "{{linux}}",
    "...",
    "{{oneclient}}",
    "...",
    "{{vanilla}}",
    "...",
    "{{/os}}",
].join("\n");
