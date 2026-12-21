import { formatDayLabel, linearFit } from "@/lib/analytics";
import { toMs } from "@/lib/chart-markers";

/** Every curve is a straight line once the marked axes are on a log scale. */
export const TREND_CURVES = {
    linear: { label: "Linear", logX: false, logY: false },
    exponential: { label: "Exponential", logX: false, logY: true },
    logarithmic: { label: "Logarithmic", logX: true, logY: false },
    power: { label: "Power", logX: true, logY: true },
} as const;

export type TrendCurve = keyof typeof TREND_CURVES;

const HOUR_MS = 3_600_000;
const MIN_POINTS = 3;
const MAX_AHEAD = 30;

const stepOf = (x: string[]) => (x[0]?.length === 10 ? 24 * HOUR_MS : HOUR_MS);

/** The buckets after the chart's last one: a quarter of its length, at most 30. */
export function bucketsAhead(x: string[]): { x: string; label: string }[] {
    if (x.length === 0) return [];
    const step = stepOf(x);
    const last = toMs(x[x.length - 1]);
    const count = Math.min(MAX_AHEAD, Math.ceil(x.length / 4));
    return Array.from({ length: count }, (_, index) => {
        const iso = new Date(last + (index + 1) * step).toISOString();
        const day = iso.slice(0, 10);
        return x[0].length === 10
            ? { x: day, label: formatDayLabel(day) }
            : { x: iso, label: `${formatDayLabel(day)} ${iso.slice(11, 16)}` };
    });
}

/**
 * The fitted curve at every one of `x`, which may run past the end of `values`.
 * Buckets still running at `now` are left out of the fit, so a half-finished
 * day does not drag it down. Null with too few points to fit.
 */
export function fitTrend(
    x: string[],
    values: (number | null)[],
    curve: TrendCurve,
    now = Date.now(),
): (number | null)[] | null {
    const step = stepOf(x);
    const times = x.map(toMs);
    const known = times.flatMap((time, index) => {
        const value = values[index];
        return value != null && time + step <= now ? [{ time, value }] : [];
    });
    if (known.length < MIN_POINTS) return null;

    const { logX, logY } = TREND_CURVES[curve];
    const min = Math.min(...known.map((one) => one.value));
    // Zeros and negatives have no logarithm, so those series are lifted by their own scale first.
    const mean = known.reduce((sum, one) => sum + one.value, 0) / known.length;
    const lift = logY && min <= 0 ? (mean - min || 1) - min : 0;

    const start = known[0].time;
    const toX = (time: number) => {
        const position = (time - start) / step + 1;
        return logX ? Math.log(position) : position;
    };
    const fit = linearFit(
        known.map((one) => toX(one.time)),
        known.map((one) => (logY ? Math.log(one.value + lift) : one.value)),
    );
    if (!fit) return null;

    return times.map((time) => {
        if (time < start) return null;
        const y = fit.intercept + fit.slope * toX(time);
        const value = logY ? Math.exp(y) - lift : y;
        return min >= 0 ? Math.max(0, value) : value;
    });
}
