import type { ComponentType } from "react";
import { dailyRewards } from "./DailyRewards";
import { luckyDrop } from "./LuckyDrop";

/**
 * One kind of event, mirroring a variant of the backend's `EventKind`. The
 * config is the kind's own fields, sent flattened next to `"kind": <id>`.
 */
export interface KindDef<C> {
    label: string;
    description: string;
    defaults: () => C;
    Editor: ComponentType<{ config: C; onChange: (next: C) => void }>;
    /** One line for the event list. `name` names a cosmetic variant id. */
    summary: (config: C, name: (id: number) => string) => string;
    /** Claim slot keys, for the claims filter. */
    slots: (config: C) => string[];
    /** Why it can't be saved yet, or null. */
    problem: (config: C) => string | null;
}

/** A new kind of event is one entry here (and its module). */
export const EVENT_KINDS: Record<string, KindDef<any>> = {
    daily_rewards: dailyRewards,
    lucky_drop: luckyDrop,
};
