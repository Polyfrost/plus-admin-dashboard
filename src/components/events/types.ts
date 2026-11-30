import type { Targets } from "@/components/store/DiscountsPanel";

/* Shapes mirroring the backend's `v1::events`. */

export interface CouponReward {
    type: "coupon";
    name: string;
    prefix: string;
    percent_off: number | null;
    amount_off_minor: number | null;
    currency: string | null;
    applies_to_all: boolean;
    apply_individually: boolean;
    targets: Targets;
    min_subtotal_minor: number | null;
    valid_days: number | null;
}

export type Reward =
    | { type: "cosmetic"; cosmetic_id: number }
    | CouponReward
    | { type: "external"; name: string; message: string; preview_url: string | null };

export type Granted =
    | { type: "cosmetic"; cosmetic_ids: number[]; emote_ids: number[] }
    | { type: "coupon"; code: string; discount_id: number; expires_at: string | null }
    | { type: "external"; name: string; message: string; preview_url: string | null };

/** A null side follows the rewards. */
export interface Schedule {
    starts_at: string | null;
    ends_at: string | null;
}

/**
 * What the backend sends: the shared fields, plus the kind's own fields
 * flattened in next to `kind`.
 */
export interface EventView {
    id: number;
    name: string;
    slug: string | null;
    /** The scheduled start, or when the first reward opens. */
    starts_at: string;
    /** The scheduled end, or when the last reward closes. */
    ends_at: string;
    schedule: Schedule;
    kind: string;
    [field: string]: unknown;
}

export interface Claim {
    player: string;
    username: string | null;
    slot: string;
    granted: Granted;
    claimed_at: string;
}

export const NO_TARGETS: Targets = { collections: [], tags: [], cosmetics: [], cosmetic_groups: [], bundles: [] };

/** The kind's own fields of an event, without the shared ones. */
export function kindFields(event: EventView): Record<string, unknown> {
    const { id: _id, name: _name, slug: _slug, starts_at: _s, ends_at: _e, schedule: _sc, kind: _k, ...rest } = event;
    return rest;
}
