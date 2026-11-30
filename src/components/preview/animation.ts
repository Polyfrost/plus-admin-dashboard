/**
 * How long a Bedrock animation file runs and whether it loops by itself: the
 * longest `animation_length`, else its last keyframe. Used to replay one-shot
 * animations, since the renderer doesn't say when they end.
 */
export function animationTiming(json: string): { length: number; loops: boolean } {
    try {
        const animations = Object.values(JSON.parse(json).animations ?? {}) as Record<string, unknown>[];
        let length = 0;
        let loops = false;
        for (const animation of animations) {
            if (animation.loop === true || animation.loop === "true") loops = true;
            if (typeof animation.animation_length === "number") {
                length = Math.max(length, animation.animation_length);
                continue;
            }
            for (const bone of Object.values((animation.bones ?? {}) as Record<string, Record<string, unknown>>)) {
                for (const channel of Object.values(bone ?? {})) {
                    if (!channel || typeof channel !== "object" || Array.isArray(channel)) continue;
                    for (const key of Object.keys(channel)) {
                        const time = Number(key);
                        if (Number.isFinite(time)) length = Math.max(length, time);
                    }
                }
            }
        }
        return { length: length || 3, loops };
    } catch {
        return { length: 3, loops: false };
    }
}
