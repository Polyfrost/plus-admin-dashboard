export interface MarkerGroup {
    /** What a chart's marker filter toggles. */
    key: string;
    label: string;
    color: string;
}

export const EVENT_MARKERS: MarkerGroup = { key: "event", label: "Events", color: "var(--primary)" };
export const NOTE_MARKERS: MarkerGroup = { key: "note", label: "Notes", color: "#c98500" };
export const RELEASE_MARKERS: MarkerGroup = { key: "release", label: "Releases", color: "var(--muted-foreground)" };

export interface ChartMarker {
    group: MarkerGroup;
    /** Defaults to the group's. */
    color?: string;
    name: string;
    /** Shown on hover. */
    detail?: string;
    /** A `YYYY-MM-DD` UTC day or an ISO timestamp. */
    start: string;
    /** Exclusive. Left out for a single moment. */
    end?: string | null;
}

export interface PlacedMarker {
    marker: ChartMarker;
    /** Indexes into the chart's x keys, both inclusive. */
    from: number;
    to: number;
}

/** Mirrors the backend's `v1::analytics::notes`. */
export interface AnalyticsNote {
    id: number;
    starts_at: string;
    ends_at: string | null;
    title: string;
    body: string | null;
    tag_id: number | null;
    /** `#rrggbb`, or null for the tag's. */
    color: string | null;
    author: string | null;
    created_at: string;
}

export interface NoteTag {
    id: number;
    name: string;
    color: string;
}

export interface MarkersResponse {
    notes: AnalyticsNote[];
    events: { id: number; name: string; starts_at: string; ends_at: string }[];
    tags: NoteTag[];
}

export function chartMarkers(data: MarkersResponse | undefined): ChartMarker[] {
    if (!data) return [];
    const tagGroups = new Map(
        data.tags.map((tag) => [tag.id, { key: `tag:${tag.id}`, label: tag.name, color: tag.color }]),
    );
    return [
        ...data.events.map((event): ChartMarker => ({
            group: EVENT_MARKERS,
            name: event.name,
            start: event.starts_at,
            end: event.ends_at,
        })),
        ...data.notes.map((note): ChartMarker => ({
            group: (note.tag_id != null && tagGroups.get(note.tag_id)) || NOTE_MARKERS,
            color: note.color ?? undefined,
            name: note.title,
            detail: note.body ?? undefined,
            start: note.starts_at,
            end: note.ends_at,
        })),
    ];
}

const DAY_MS = 86_400_000;

/** A chart x key, day or ISO timestamp, as epoch milliseconds. */
export function toMs(key: string): number {
    return Date.parse(key.length === 10 ? `${key}T00:00:00Z` : key);
}

/** Where the bucket after the last one would start. */
function endOf(xs: number[]): number {
    const last = xs[xs.length - 1];
    return last + (xs.length > 1 ? last - xs[xs.length - 2] : DAY_MS);
}

export interface NoteSpan {
    starts_at: string;
    /** Exclusive. Null for a single moment. */
    ends_at: string | null;
}

/** The time behind buckets `from`..`to`, both inclusive; the inverse of `placeMarkers`. */
export function noteSpan(x: string[], from: number, to: number): NoteSpan {
    const xs = x.map(toMs);
    return {
        starts_at: new Date(xs[from]).toISOString(),
        ends_at: from === to ? null : new Date(xs[to + 1] ?? endOf(xs)).toISOString(),
    };
}

/**
 * Puts each marker on the buckets it covers, given the chart's x keys in
 * ascending order. Markers entirely outside the chart are dropped.
 */
export function placeMarkers(markers: ChartMarker[], x: string[]): PlacedMarker[] {
    if (x.length === 0) return [];
    const xs = x.map(toMs);
    const first = xs[0];
    const after = endOf(xs);
    const bucket = (ms: number) => {
        let index = xs.length - 1;
        while (index > 0 && xs[index] > ms) index--;
        return index;
    };

    const placed: PlacedMarker[] = [];
    for (const marker of markers) {
        const start = toMs(marker.start);
        const end = marker.end ? toMs(marker.end) : start + 1;
        if (Number.isNaN(start) || end <= first || start >= after) continue;
        placed.push({
            marker,
            from: bucket(Math.max(start, first)),
            to: bucket(Math.min(end, after) - 1),
        });
    }
    return placed;
}
