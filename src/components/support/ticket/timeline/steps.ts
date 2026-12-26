export interface AgentStep {
    id: number;
    kind: "thinking" | "text" | "tool";
    text: string;
}

export interface TurnSteps {
    turnId: string | null;
    ended: boolean;
    next: number;
    steps: AgentStep[];
}

export const MAX_STEPS = 200;
export const MAX_STEP_CHARS = 2_000;
export const NO_STEPS: TurnSteps = { turnId: null, ended: false, next: 0, steps: [] };

export function addStep(state: TurnSteps, data: Record<string, unknown>): TurnSteps {
    const { turn_id: turn, kind } = data;
    const text = typeof data.text === "string" ? data.text.trim().slice(0, MAX_STEP_CHARS) : "";
    if ((typeof turn !== "string" && typeof turn !== "number") || !text) return state;
    if (kind !== "thinking" && kind !== "text" && kind !== "tool") return state;
    const turnId = String(turn);
    const same = turnId === state.turnId;
    if (same && state.ended) return state;
    const id = same ? state.next : 0;
    const step: AgentStep = { id, kind, text };
    return { turnId, ended: false, next: id + 1, steps: [...(same ? state.steps : []), step].slice(-MAX_STEPS) };
}

/** Remembers the turn, so an event that arrives after its end doesn't bring it back. */
export function endTurn(state: TurnSteps): TurnSteps {
    return { ...state, ended: true, steps: [] };
}
