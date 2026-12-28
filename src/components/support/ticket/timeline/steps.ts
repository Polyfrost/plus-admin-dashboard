export interface AgentStep {
    id: number;
    kind: "thinking" | "text" | "tool";
    text: string;
}

export interface TurnSteps {
    turnId: string | null;
    /** When the turn's first step came in. */
    at: number;
    next: number;
    steps: AgentStep[];
}

export const MAX_STEPS = 200;
export const MAX_STEP_CHARS = 2_000;
export const NO_STEPS: TurnSteps = { turnId: null, at: 0, next: 0, steps: [] };

export function addStep(state: TurnSteps, data: Record<string, unknown>): TurnSteps {
    const { turn_id: turn, kind } = data;
    const text = typeof data.text === "string" ? data.text.trim().slice(0, MAX_STEP_CHARS) : "";
    if ((typeof turn !== "string" && typeof turn !== "number") || !text) return state;
    if (kind !== "thinking" && kind !== "text" && kind !== "tool") return state;
    const turnId = String(turn);
    const same = turnId === state.turnId;
    const id = same ? state.next : 0;
    const step: AgentStep = { id, kind, text };
    const at = same ? state.at : new Date(typeof data.at === "string" ? data.at : 0).getTime();
    return { turnId, at, next: id + 1, steps: [...(same ? state.steps : []), step].slice(-MAX_STEPS) };
}

/** Steps from before the running turn started belong to the last one. */
export function currentSteps(state: TurnSteps, startedAt: string | null): AgentStep[] {
    return startedAt && state.at < new Date(startedAt).getTime() ? [] : state.steps;
}
