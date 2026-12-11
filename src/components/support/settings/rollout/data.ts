import { supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";

export interface EvalShare {
    key: string;
    label: string;
    correct: number;
}

export interface TierShare {
    model: string;
    label: string;
    correct: number;
}

export interface PreLaunchEval {
    ran_at: string | null;
    graded: number | null;
    correct: number | null;
    harmful: number | null;
    dev_needed: number | null;
    dev_covered: number | null;
    cost_per_ticket_usd: number | null;
    by_category: EvalShare[];
    by_tier: TierShare[];
}

export interface Arm {
    arm: string;
    personas: string[];
    tickets: number | null;
    human_requests: number | null;
    thumbs_down: number | null;
    reopened: number | null;
    stopped_before_fix: number | null;
    resolved: number | null;
    flagged: number | null;
}

export interface PersonaResults {
    started_at: string | null;
    ends_at: string | null;
    window_ends_at: string | null;
    day: number | null;
    days: number;
    picked: string | null;
    arms: Arm[];
}

export interface Blocked {
    version: string;
    score: number | null;
    live_version: string | null;
    live_score: number | null;
    results_url: string | null;
}

export interface Regression {
    enabled: boolean;
    last_run_at: string | null;
    last_version: string | null;
    last_passed: boolean | null;
    live_version: string | null;
    blocked: Blocked | null;
}

export interface Rollout {
    launched_at: string | null;
    pre_launch_eval: PreLaunchEval | null;
    persona_test: PersonaResults | null;
    regression: Regression | null;
}

type Loose = Record<string, unknown>;

function obj(value: unknown): Loose | null {
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : null;
}

function num(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
    return typeof value === "string" && value ? value : null;
}

function list(value: unknown): Loose[] {
    return Array.isArray(value) ? value.map(obj).filter((entry): entry is Loose => entry !== null) : [];
}

function share(value: unknown): number | null {
    const n = num(value);
    if (n === null) return null;
    return n > 1 ? n / 100 : n;
}

function readEval(raw: unknown): PreLaunchEval | null {
    const data = obj(raw);
    if (!data) return null;
    return {
        ran_at: str(data.ran_at),
        graded: num(data.graded),
        correct: share(data.correct ?? data.correct_share),
        harmful: num(data.harmful),
        dev_needed: num(data.dev_needed),
        dev_covered: num(data.dev_covered),
        cost_per_ticket_usd: num(data.cost_per_ticket_usd),
        by_category: list(data.by_category)
            .map((entry) => ({
                key: str(entry.category) ?? str(entry.label) ?? "",
                label: str(entry.label) ?? "",
                correct: share(entry.correct ?? entry.correct_share) ?? 0,
            }))
            .filter((entry) => entry.key),
        by_tier: list(data.by_tier)
            .map((entry) => ({
                model: str(entry.model) ?? "",
                label: str(entry.label) ?? str(entry.category) ?? "",
                correct: share(entry.correct ?? entry.correct_share) ?? 0,
            }))
            .filter((entry) => entry.model),
    };
}

function readPersona(raw: unknown, windowEnds: unknown): PersonaResults | null {
    const data = obj(raw);
    if (!data) return null;
    return {
        started_at: str(data.started_at),
        ends_at: str(data.ends_at),
        window_ends_at: str(data.window_ends_at) ?? str(windowEnds),
        day: num(data.day),
        days: num(data.days) ?? 14,
        picked: str(data.picked),
        arms: list(data.arms).map((entry) => ({
            arm: str(entry.arm) ?? "?",
            personas: Array.isArray(entry.personas) ? entry.personas.filter((name): name is string => typeof name === "string") : [],
            tickets: num(entry.tickets),
            human_requests: share(entry.human_requests),
            thumbs_down: share(entry.thumbs_down),
            reopened: share(entry.reopened),
            stopped_before_fix: share(entry.stopped_before_fix),
            resolved: share(entry.resolved),
            flagged: share(entry.flagged),
        })),
    };
}

function readRegression(raw: unknown): Regression | null {
    const data = obj(raw);
    if (!data) return null;
    const blocked = obj(data.blocked);
    return {
        enabled: data.enabled !== false,
        last_run_at: str(data.last_run_at),
        last_version: str(data.last_version),
        last_passed: typeof data.last_passed === "boolean" ? data.last_passed : null,
        live_version: str(data.live_version),
        blocked: blocked
            ? {
                  version: str(blocked.version) ?? "",
                  score: share(blocked.score),
                  live_version: str(blocked.live_version) ?? str(data.live_version),
                  live_score: share(blocked.live_score),
                  results_url: str(blocked.results_url),
              }
            : null,
    };
}

export function readRollout(raw: unknown): Rollout {
    const data = obj(raw) ?? {};
    return {
        launched_at: str(data.launched_at),
        pre_launch_eval: readEval(data.pre_launch_eval),
        persona_test: readPersona(data.persona_test, data.window_ends_at),
        regression: readRegression(data.regression),
    };
}

export function useRollout() {
    return useSupportQuery<Rollout>(["rollout"], "/admin/support/agent/rollout", {
        staleTime: 60_000,
        select: (raw) => readRollout(raw),
    });
}

export function usePickArm() {
    return useSupportMutation<string, unknown>(
        (session, arm) => supportRequest(session, "POST", "/admin/support/agent/rollout/persona-test/pick", { arm }),
        [["rollout"], ["agent-settings"]],
    );
}
