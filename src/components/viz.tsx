import { createContext, useContext, useState, type MouseEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Flag, Info, NotebookPen, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Legend,
    Line,
    LineChart as RechartsLineChart,
    Pie,
    PieChart as RechartsPieChart,
    ReferenceArea,
    ReferenceLine,
    ResponsiveContainer,
    Scatter,
    ScatterChart as RechartsScatterChart,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { formatCompact, linearFit } from "@/lib/analytics";
import { csvFilename, downloadCsv } from "@/lib/csv";
import { adaptColor } from "@/lib/theme";
import { sortedOrder, type SortValue } from "@/lib/table-sort";
import {
    noteSpan,
    placeMarkers,
    type ChartMarker,
    type NoteSpan,
    type PlacedMarker,
} from "@/lib/chart-markers";
import { bucketsAhead, fitTrend, TREND_CURVES, type TrendCurve } from "@/lib/chart-trends";

/** Categorical slots, assigned in order and never cycled. */
export const SERIES_COLORS = [
    "var(--primary)", // 1 brand blue
    "light-dark(#b04110, #d95926)", // 2 orange
    "light-dark(#006b44, #199e70)", // 3 aqua
    "light-dark(#814800, #c98500)", // 4 yellow
    "light-dark(#af3c67, #d55181)", // 5 magenta
    "light-dark(#278723, #008300)", // 6 green
    "light-dark(#574b9f, #9085e9)", // 7 violet
    "light-dark(#9f3337, #e66767)", // 8 red
] as const;

/** Sequential blue ramp for magnitude on the heatmap, starting near the surface color. */
const SEQUENTIAL = [
    "light-dark(#c5dafa, #0d366b)",
    "light-dark(#a7c8f7, #104281)",
    "light-dark(#8cb5ef, #184f95)",
    "light-dark(#72a4e9, #1c5cab)",
    "light-dark(#5992e2, #256abf)",
    "light-dark(#4282da, #2a78d6)",
    "light-dark(#246bc7, #3987e5)",
    "light-dark(#1c5db2, #5598e7)",
    "light-dark(#1652a0, #6da7ec)",
    "light-dark(#10478e, #86b6ef)",
    "light-dark(#123e78, #9ec5f4)",
    "light-dark(#153560, #b7d3f6)",
    "light-dark(#162b48, #cde2fb)",
] as const;

/** Chart chrome follows the theme tokens, so it reads in light and dark. */
const INK = {
    empty: "light-dark(#e6e9eb, var(--muted))", // a heat cell holding zero
    grid: "var(--border)",
    axis: "var(--border)",
    muted: "var(--muted-foreground)",
};

export interface ChartSeries {
    key: string;
    name: string;
    color: string;
    values: (number | null)[];
}

/** A 0..1 magnitude as a step of the sequential ramp. */
export function heatFill(ratio: number): string {
    if (!Number.isFinite(ratio) || ratio <= 0) return INK.empty;
    const step = Math.min(
        SEQUENTIAL.length - 1,
        Math.floor(ratio * (SEQUENTIAL.length - 1)),
    );
    return SEQUENTIAL[step];
}

/** Ink for a label sitting inside a heat cell, flipped to clear its fill. */
export function heatInk(ratio: number): string {
    const dark = !Number.isFinite(ratio) || ratio < 0.55 ? "#e5e7eb" : "#0b1220";
    const light = !Number.isFinite(ratio) || ratio < 0.5 ? "#0b1220" : "#ffffff";
    return `light-dark(${light}, ${dark})`;
}

/* ------------------------------------------------------------------ charts */

/** `labels` + `series` as the row-per-x-value shape Recharts reads. */
function toRows(labels: string[], series: ChartSeries[]) {
    return labels.map((label, index) => {
        const row: Record<string, string | number | null> = { label };
        for (const one of series) row[one.key] = one.values[index] ?? null;
        return row;
    });
}

/**
 * The entrance animation is off deliberately: under StrictMode's
 * mount-unmount-remount it gets cancelled and never restarts, leaving every
 * series clipped to a few pixels of its own width.
 */
const STATIC = { isAnimationActive: false } as const;

const tooltipStyle = {
    background: "var(--popover)",
    color: "var(--popover-foreground)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    fontSize: 12,
};

const axisProps = {
    stroke: INK.axis,
    tick: { fill: INK.muted, fontSize: 11 },
    tickLine: false,
} as const;

/**
 * Grid, axes, tooltip and legend, shared by both chart types. Returns a
 * fragment rather than a component because Recharts discovers these by
 * inspecting its own children, and it does not look inside custom ones.
 */
function chrome({
    formatValue,
    formatTick,
    seriesCount,
    cursor = { stroke: "var(--foreground)" },
}: {
    formatValue: (value: number) => string;
    formatTick: (value: number) => string;
    seriesCount: number;
    cursor?: object;
}) {
    return (
        <>
            <CartesianGrid stroke={INK.grid} vertical={false} />
            <XAxis dataKey="label" interval="preserveStartEnd" {...axisProps} />
            <YAxis tickFormatter={formatTick} width={56} {...axisProps} />
            <Tooltip
                cursor={cursor}
                formatter={(value, _name, item) =>
                    String(item.dataKey).startsWith(TREND_KEY)
                        ? `≈ ${formatValue(roundEstimate(Number(value)))}`
                        : formatValue(Number(value))
                }
                contentStyle={tooltipStyle}
                labelStyle={{ color: INK.muted }}
            />
            {seriesCount > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
        </>
    );
}

const TREND_KEY = "trend:";

const roundEstimate = (value: number) =>
    Math.abs(value) < 100 ? Math.round(value * 10) / 10 : Math.round(value);

function PlotTools({ children }: { children: ReactNode }) {
    return <div className="absolute top-0 right-0 z-10 flex gap-1">{children}</div>;
}

function EmptyPlot({ height }: { height: number }) {
    return (
        <div
            className="flex items-center justify-center text-sm text-muted-foreground"
            style={{ height }}
        >
            No data in this range.
        </div>
    );
}

interface PlotProps {
    labels: string[];
    series: ChartSeries[];
    height?: number;
    /** Full precision, used by the tooltip. */
    formatValue?: (value: number) => string;
    /** Terse, used by the y-axis ticks. */
    formatTick?: (value: number) => string;
    /** Days or ISO hours behind `labels`; given, the chart shows markers and offers trends. */
    x?: string[];
    markers?: ChartMarker[];
}

type ChartPointer = { activeLabel?: string | number };

/** Drag across the plot to compare two points, like a stock chart. */
function useMeasure(labels: string[], series: ChartSeries[], formatValue: (value: number) => string) {
    const key = `${labels.length}:${labels[0]}`;
    const [span, setSpan] = useState<{ key: string; from: number; to: number; dragging: boolean } | null>(null);
    const current = span?.key === key ? span : null;
    const at = (state: ChartPointer) => labels.indexOf(String(state.activeLabel));
    const finish = () =>
        setSpan((last) => (last && last.from !== last.to ? { ...last, dragging: false } : null));

    const handlers = {
        onMouseDown: (state: ChartPointer, event: MouseEvent) => {
            // A right click, or ctrl+click on macOS, keeps the range for the context menu.
            if (event.button !== 0 || event.ctrlKey) return;
            const index = at(state);
            setSpan(index < 0 ? null : { key, from: index, to: index, dragging: true });
        },
        onMouseMove: (state: ChartPointer) => {
            const index = at(state);
            if (current?.dragging && index >= 0 && index !== current.to) setSpan({ ...current, to: index });
        },
        onMouseUp: finish,
        onMouseLeave: finish,
    };
    if (!current || current.from === current.to) return { handlers, layer: null, readout: null, range: null };

    const from = Math.min(current.from, current.to);
    const to = Math.max(current.from, current.to);
    const layer = (
        <ReferenceArea x1={labels[from]} x2={labels[to]} fill="var(--foreground)" fillOpacity={0.08} />
    );
    const readout = (
        <div className="pointer-events-none absolute top-0 left-14 z-10 flex flex-col gap-0.5 rounded-lg border bg-popover/95 px-2.5 py-1.5 text-xs shadow-sm">
            <span className="text-muted-foreground">
                {labels[from]} → {labels[to]}
            </span>
            {series.map((one) => {
                const start = one.values[from];
                const end = one.values[to];
                if (start == null || end == null) return null;
                return (
                    <span key={one.key} className="flex items-center gap-1.5 tabular-nums">
                        <span className="size-2 rounded-full" style={{ background: one.color }} />
                        {series.length > 1 && <span className="text-muted-foreground">{one.name}</span>}
                        {end - start >= 0 ? "+" : "−"}
                        {formatValue(Math.abs(end - start))}
                        {start !== 0 && <Delta change={(end - start) / Math.abs(start)} />}
                    </span>
                );
            })}
        </div>
    );
    return { handlers, layer, readout, range: { from, to } };
}

const MarkersContext = createContext<ChartMarker[]>([]);
const AddNoteContext = createContext<((span: NoteSpan) => void) | undefined>(undefined);

/** Notes and events every chart with `x` keys below it marks. */
export function ChartMarkersProvider({
    markers,
    onAddNote,
    children,
}: {
    markers: ChartMarker[];
    /** Given, right clicking a chart offers to add a note there. */
    onAddNote?: (span: NoteSpan) => void;
    children: ReactNode;
}) {
    return (
        <MarkersContext value={markers}>
            <AddNoteContext value={onAddNote}>{children}</AddNoteContext>
        </MarkersContext>
    );
}

/** Right click for a note on that point, or on the measured range when inside it. */
function useNoteMenu(labels: string[], x: string[] | undefined, range: { from: number; to: number } | null) {
    const onAddNote = useContext(AddNoteContext);
    const [open, setOpen] = useState(false);
    const [target, setTarget] = useState<{ left: number; top: number; label: string; span: NoteSpan } | null>(null);
    if (!x || !onAddNote) return { handlers: {}, menu: null };

    const handlers = {
        onContextMenu: (state: ChartPointer, event: MouseEvent) => {
            const index = labels.indexOf(String(state.activeLabel));
            if (index < 0) return;
            event.preventDefault();
            const { from, to } = range && index >= range.from && index <= range.to ? range : { from: index, to: index };
            const box = event.currentTarget.getBoundingClientRect();
            setTarget({
                left: event.clientX - box.left,
                top: event.clientY - box.top,
                label: from === to ? labels[from] : `${labels[from]} → ${labels[to]}`,
                span: noteSpan(x, from, to),
            });
            setOpen(true);
        },
    };
    const menu = target && (
        <DropdownMenu open={open} onOpenChange={setOpen}>
            <DropdownMenuTrigger asChild>
                <span
                    aria-hidden
                    className="pointer-events-none absolute size-0"
                    style={{ left: target.left, top: target.top }}
                />
            </DropdownMenuTrigger>
            {/* Focus belongs to the dialog the item opens, not the invisible trigger. */}
            <DropdownMenuContent className="w-auto" sideOffset={2} onCloseAutoFocus={(event) => event.preventDefault()}>
                <DropdownMenuLabel>{target.label}</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => onAddNote(target.span)}>
                    <NotebookPen />
                    Add note
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
    return { handlers, menu };
}

function markerLayer({ marker, from, to }: PlacedMarker, labels: string[], index: number) {
    const color = adaptColor(marker.color ?? marker.group.color);
    const hover = marker.detail ? `${marker.name}\n${marker.detail}` : marker.name;
    // Staggered so neighbouring markers' names do not print over each other.
    const label = ({ viewBox }: { viewBox?: { x?: number; y?: number } }) => (
        <text
            x={(viewBox?.x ?? 0) + 4}
            y={(viewBox?.y ?? 0) + 12 + (index % 3) * 12}
            fill={color}
            fontSize={10}
        >
            <title>{hover}</title>
            {marker.name}
        </text>
    );
    const key = `${marker.group.key}:${marker.start}:${marker.name}`;
    if (from === to) {
        return (
            <ReferenceLine
                key={key}
                x={labels[from]}
                stroke={color}
                strokeDasharray="3 3"
                label={label}
            />
        );
    }
    return (
        <ReferenceArea
            key={key}
            x1={labels[from]}
            x2={labels[to]}
            fill={color}
            fillOpacity={0.08}
            label={label}
        />
    );
}

function useMarkers(labels: string[], x?: string[], own: ChartMarker[] = []) {
    const shared = useContext(MarkersContext);
    const [hidden, setHidden] = useState<string[]>([]);
    const [off, setOff] = useState(false);
    if (!x) return { layers: null, control: null };

    const placed = placeMarkers([...shared, ...own], x);
    const groups = [...new Map(placed.map(({ marker }) => [marker.group.key, marker.group])).values()];
    if (groups.length === 0) return { layers: null, control: null };

    const layers = off
        ? null
        : placed
              .filter((one) => !hidden.includes(one.marker.group.key))
              .map((one, index) => markerLayer(one, labels, index));
    const control = (
        <Popover>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-label="Chart markers"
                    className={off ? "text-muted-foreground" : undefined}
                >
                    <Flag />
                    {off ? "Hidden" : placed.length}
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-48 flex-col gap-2 p-3 text-sm">
                {groups.map((group) => (
                    <label key={group.key} className="flex items-center gap-2">
                        <Checkbox
                            checked={!off && !hidden.includes(group.key)}
                            disabled={off}
                            onCheckedChange={(checked) =>
                                setHidden((current) =>
                                    checked
                                        ? current.filter((one) => one !== group.key)
                                        : [...current, group.key],
                                )
                            }
                        />
                        <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ background: adaptColor(group.color) }}
                        />
                        <span className="truncate">{group.label}</span>
                        <span className="ml-auto text-muted-foreground">
                            {placed.filter((one) => one.marker.group.key === group.key).length}
                        </span>
                    </label>
                ))}
                <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setOff(!off)}
                >
                    {off ? "Show markers" : "Hide all"}
                </Button>
            </PopoverContent>
        </Popover>
    );
    return { layers, control };
}

/** An estimated curve per series, carried a little past the end of the chart. */
function useTrend(labels: string[], series: ChartSeries[], x?: string[]) {
    const [curve, setCurve] = useState<TrendCurve | null>(null);
    if (!x || !series.some((one) => fitTrend(x, one.values, "linear"))) {
        return { labels, lines: [], control: null };
    }

    const ahead = curve ? bucketsAhead(x) : [];
    const keys = [...x, ...ahead.map((one) => one.x)];
    const lines = curve
        ? series.flatMap((one): ChartSeries[] => {
              const values = fitTrend(keys, one.values, curve);
              if (!values) return [];
              const name = `${one.name} (${TREND_CURVES[curve].label.toLowerCase()} estimate)`;
              return [{ ...one, key: TREND_KEY + one.key, name, values }];
          })
        : [];
    const control = (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-label="Trend estimate"
                    className={curve ? undefined : "text-muted-foreground"}
                >
                    <TrendingUp />
                    {curve ? TREND_CURVES[curve].label : "Trend"}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup
                    value={curve ?? "off"}
                    onValueChange={(value) => setCurve(value === "off" ? null : (value as TrendCurve))}
                >
                    <DropdownMenuRadioItem value="off">Off</DropdownMenuRadioItem>
                    {Object.entries(TREND_CURVES).map(([key, { label }]) => (
                        <DropdownMenuRadioItem key={key} value={key}>
                            {label}
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
    return { labels: [...labels, ...ahead.map((one) => one.label)], lines, control };
}

/** Keeps the end of a rising estimate out from under the plot tools. */
const TREND_MARGIN = { top: 32, right: 5, bottom: 5, left: 5 };

function trendLayer(lines: ChartSeries[]) {
    return lines.map((one) => (
        <Line
            key={one.key}
            dataKey={one.key}
            name={one.name}
            stroke={one.color}
            strokeWidth={1.5}
            strokeDasharray="6 4"
            strokeOpacity={0.8}
            legendType="none"
            dot={false}
            activeDot={false}
            {...STATIC}
        />
    ));
}

export function LineChart({
    labels,
    series,
    height = 240,
    formatValue = (value) => value.toLocaleString(),
    formatTick = formatCompact,
    /** Wash the area under a single series. Ignored for multi-series charts. */
    area = false,
    x,
    markers,
}: PlotProps & {
    area?: boolean;
}) {
    const marked = useMarkers(labels, x, markers);
    const measure = useMeasure(labels, series, formatValue);
    const noteMenu = useNoteMenu(labels, x, measure.range);
    const trend = useTrend(labels, series, x);
    if (labels.length === 0) return <EmptyPlot height={height} />;

    // A line needs two points; anything shorter is drawn as dots.
    const dot = labels.length <= 2 ? { r: 3 } : false;

    const rows = toRows(trend.labels, [...series, ...trend.lines]);
    const parts = chrome({
        formatValue,
        formatTick,
        seriesCount: series.length,
    });
    const rules = (
        <>
            {marked.layers}
            {measure.layer}
        </>
    );

    return (
        <div className="relative select-none">
            {measure.readout}
            {noteMenu.menu}
            <PlotTools>
                {trend.control}
                {marked.control}
            </PlotTools>
            <ResponsiveContainer width="100%" height={height}>
                {area && series.length === 1 ? (
                    <AreaChart data={rows} margin={trend.lines.length > 0 ? TREND_MARGIN : undefined} {...measure.handlers} {...noteMenu.handlers}>
                        {parts}
                        {rules}
                        <Area
                            dataKey={series[0].key}
                            name={series[0].name}
                            stroke={series[0].color}
                            fill={series[0].color}
                            fillOpacity={0.15}
                            strokeWidth={2}
                            dot={dot}
                            connectNulls={false}
                            {...STATIC}
                        />
                        {trendLayer(trend.lines)}
                    </AreaChart>
                ) : (
                    <RechartsLineChart data={rows} margin={trend.lines.length > 0 ? TREND_MARGIN : undefined} {...measure.handlers} {...noteMenu.handlers}>
                        {parts}
                        {rules}
                        {series.map((one) => (
                            <Line
                                key={one.key}
                                dataKey={one.key}
                                name={one.name}
                                stroke={one.color}
                                strokeWidth={2}
                                dot={dot}
                                connectNulls={false}
                                {...STATIC}
                            />
                        ))}
                        {trendLayer(trend.lines)}
                    </RechartsLineChart>
                )}
            </ResponsiveContainer>
        </div>
    );
}

/** A trend in the bars' own colour would vanish against them. */
const overBars = (one: ChartSeries): ChartSeries => ({ ...one, color: "var(--foreground)" });

/** What a stack adds up to; its parts sit on each other, so only the total has a height to follow. */
function stackTotal(series: ChartSeries[]): ChartSeries {
    return overBars({
        key: "total",
        name: "Total",
        color: "",
        values: series[0].values.map((_, index) =>
            series.every((one) => one.values[index] == null)
                ? null
                : series.reduce((sum, one) => sum + (one.values[index] ?? 0), 0),
        ),
    });
}

export function ColumnChart({
    labels,
    series,
    stacked = false,
    height = 240,
    formatValue = (value) => value.toLocaleString(),
    formatTick = formatCompact,
    x,
    markers,
}: PlotProps & { stacked?: boolean }) {
    const marked = useMarkers(labels, x, markers);
    const measure = useMeasure(labels, series, formatValue);
    const noteMenu = useNoteMenu(labels, x, measure.range);
    const trend = useTrend(labels, stacked && series.length > 1 ? [stackTotal(series)] : series.map(overBars), x);
    if (labels.length === 0) return <EmptyPlot height={height} />;

    return (
        <div className="relative select-none">
            {measure.readout}
            {noteMenu.menu}
            <PlotTools>
                {trend.control}
                {marked.control}
            </PlotTools>
            <ResponsiveContainer width="100%" height={height}>
                <BarChart data={toRows(trend.labels, [...series, ...trend.lines])} margin={trend.lines.length > 0 ? TREND_MARGIN : undefined} {...measure.handlers} {...noteMenu.handlers}>
                    {chrome({
                        formatValue,
                        formatTick,
                        seriesCount: series.length,
                        cursor: { fill: "var(--foreground)", fillOpacity: 0.05 },
                    })}
                    {marked.layers}
                    {measure.layer}
                    {series.map((one) => (
                        <Bar
                            key={one.key}
                            dataKey={one.key}
                            name={one.name}
                            fill={one.color}
                            stackId={stacked ? "stack" : undefined}
                            radius={stacked ? undefined : [4, 4, 0, 0]}
                            maxBarSize={24}
                            {...STATIC}
                        />
                    ))}
                    {trendLayer(trend.lines)}
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
}

interface PieSlice {
    key: string;
    label: string;
    value: number;
}

const PIE_SIZE = 200;

/** A donut beside its legend; slices past the palette fold into "Other". */
export function PieChart({
    items,
    formatValue = (value) => value.toLocaleString(),
}: {
    items: PieSlice[];
    formatValue?: (value: number) => string;
}) {
    const cap = SERIES_COLORS.length - 1;
    const slices: (PieSlice & { color: string })[] = items.slice(0, cap).map((item, index) => ({
        ...item,
        color: SERIES_COLORS[index],
    }));
    const rest = items.slice(cap).reduce((sum, item) => sum + item.value, 0);
    if (rest > 0) {
        slices.push({ key: "__other", label: "Other", value: rest, color: INK.muted });
    }
    const total = slices.reduce((sum, slice) => sum + Math.max(0, slice.value), 0);
    if (total <= 0) {
        return <div className="text-sm text-muted-foreground">Nothing reported in this range.</div>;
    }

    return (
        <div className="flex flex-wrap items-center gap-6">
            <div className="shrink-0" style={{ width: PIE_SIZE, height: PIE_SIZE }}>
                <ResponsiveContainer width="100%" height="100%">
                    <RechartsPieChart>
                        <Pie
                            data={slices.filter((slice) => slice.value > 0)}
                            dataKey="value"
                            nameKey="label"
                            innerRadius="58%"
                            outerRadius="100%"
                            stroke="var(--card)"
                            strokeWidth={2}
                            {...STATIC}
                        >
                            {slices
                                .filter((slice) => slice.value > 0)
                                .map((slice) => (
                                    <Cell key={slice.key} fill={slice.color} />
                                ))}
                        </Pie>
                        <Tooltip
                            formatter={(value) =>
                                `${formatValue(Number(value))} (${((Number(value) / total) * 100).toFixed(1)}%)`
                            }
                            contentStyle={tooltipStyle}
                            itemStyle={{ color: "var(--popover-foreground)" }}
                        />
                    </RechartsPieChart>
                </ResponsiveContainer>
            </div>
            <ul className="flex min-w-48 flex-1 flex-col gap-1.5 text-sm">
                {slices.map((slice) => (
                    <li key={slice.key} className="flex items-center gap-2">
                        <span
                            aria-hidden
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ background: slice.color }}
                        />
                        <span className="truncate">{slice.label}</span>
                        <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">
                            {formatValue(slice.value)}
                            <span className="ml-1 text-muted-foreground/70">
                                ({((Math.max(0, slice.value) / total) * 100).toFixed(1)}%)
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

interface ScatterPoint {
    key: string;
    label: string;
    x: number;
    y: number;
}

/** One dot per point, with a least-squares trend line for correlations. */
export function ScatterChart({
    points,
    xLabel,
    yLabel,
    formatX = (value) => value.toLocaleString(),
    formatY = (value) => value.toLocaleString(),
}: {
    points: ScatterPoint[];
    xLabel: string;
    yLabel: string;
    formatX?: (value: number) => string;
    formatY?: (value: number) => string;
}) {
    const height = 280;
    if (points.length === 0) return <EmptyPlot height={height} />;

    const xs = points.map((point) => point.x);
    const fit = linearFit(xs, points.map((point) => point.y));
    const low = Math.min(...xs);
    const high = Math.max(...xs);

    return (
        <ResponsiveContainer width="100%" height={height}>
            <RechartsScatterChart margin={{ top: 8, right: 16, bottom: 20, left: 8 }}>
                <CartesianGrid stroke={INK.grid} />
                <XAxis
                    type="number"
                    dataKey="x"
                    name={xLabel}
                    tickFormatter={(value) => formatX(Number(value))}
                    label={{
                        value: xLabel,
                        position: "insideBottom",
                        offset: -12,
                        fill: INK.muted,
                        fontSize: 11,
                    }}
                    {...axisProps}
                />
                <YAxis
                    type="number"
                    dataKey="y"
                    name={yLabel}
                    width={64}
                    tickFormatter={(value) => formatY(Number(value))}
                    label={{
                        value: yLabel,
                        angle: -90,
                        position: "insideLeft",
                        fill: INK.muted,
                        fontSize: 11,
                        style: { textAnchor: "middle" },
                    }}
                    {...axisProps}
                />
                <Tooltip
                    cursor={{ strokeDasharray: "3 3", stroke: INK.axis }}
                    content={({ active, payload }) => {
                        const point = payload?.[0]?.payload as ScatterPoint | undefined;
                        if (!active || !point) return null;
                        return (
                            <div style={tooltipStyle} className="px-2.5 py-1.5">
                                <div className="font-medium">{point.label}</div>
                                <div className="text-muted-foreground">
                                    {xLabel}: {formatX(point.x)}
                                </div>
                                <div className="text-muted-foreground">
                                    {yLabel}: {formatY(point.y)}
                                </div>
                            </div>
                        );
                    }}
                />
                {fit && high > low && (
                    <ReferenceLine
                        segment={[
                            { x: low, y: fit.intercept + fit.slope * low },
                            { x: high, y: fit.intercept + fit.slope * high },
                        ]}
                        stroke={INK.muted}
                        strokeDasharray="4 4"
                        ifOverflow="extendDomain"
                    />
                )}
                <Scatter data={points} fill={SERIES_COLORS[0]} fillOpacity={0.8} {...STATIC} />
            </RechartsScatterChart>
        </ResponsiveContainer>
    );
}

/* -------------------------------------------------------------- bar lists */

interface BarItem {
    key: string;
    label: string;
    value: number;
    sub?: string;
}

export function HBarList({
    items,
    formatValue = (value) => value.toLocaleString(),
    color = SERIES_COLORS[0],
    empty = "Nothing reported in this range.",
    limit = 10,
}: {
    items: BarItem[];
    formatValue?: (value: number) => string;
    color?: string;
    empty?: string;
    /** Rows past this are left to the card's table view. */
    limit?: number;
}) {
    if (items.length === 0) {
        return <div className="text-sm text-muted-foreground">{empty}</div>;
    }

    const shown = items.slice(0, limit);
    const hidden = items.length - shown.length;
    const max = Math.max(1, ...shown.map((item) => item.value));

    return (
        <div className="flex flex-col gap-2.5">
            {shown.map((item) => (
                <div key={item.key} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="truncate">
                            {item.label}
                        </span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                            {formatValue(item.value)}
                            {item.sub && (
                                <span className="ml-1 text-muted-foreground/70">
                                    {item.sub}
                                </span>
                            )}
                        </span>
                    </div>
                    <div className="h-2 rounded-sm bg-muted">
                        <div
                            className="h-full rounded-r-sm"
                            style={{
                                width: `${Math.max((item.value / max) * 100, item.value > 0 ? 1.5 : 0)}%`,
                                background: color,
                            }}
                        />
                    </div>
                </div>
            ))}
            {hidden > 0 && (
                <div className="text-xs text-muted-foreground">
                    +{hidden.toLocaleString()} more in the table view
                </div>
            )}
        </div>
    );
}

/* ---------------------------------------------------------------- heatmap */

/**
 * A weekday × hour grid. Recharts has no heatmap, so this stays a CSS grid and
 * the per-cell detail goes in the native `title` tooltip.
 */
export function Heatmap({
    rowLabels,
    colLabels,
    values,
    formatValue,
    cellTitle,
    scaleLabel,
}: {
    rowLabels: string[];
    colLabels: string[];
    /** `values[row][col]`, null where the bucket has no data at all. */
    values: (number | null)[][];
    formatValue: (value: number) => string;
    cellTitle: (row: number, col: number) => string;
    scaleLabel: string;
}) {
    const max = Math.max(
        1,
        ...values.flat().map((value) => (value === null ? 0 : value)),
    );

    return (
        <div>
            <div className="overflow-x-auto">
                <div style={{ minWidth: 640 }}>
                    <div
                        className="grid gap-0.5"
                        style={{
                            gridTemplateColumns: `2.5rem repeat(${colLabels.length}, minmax(0, 1fr))`,
                        }}
                    >
                        <div />
                        {colLabels.map((label, col) => (
                            <div
                                key={label}
                                className="pb-1 text-center text-[10px] text-muted-foreground tabular-nums"
                            >
                                {col % 2 === 0 ? label : ""}
                            </div>
                        ))}

                        {rowLabels.map((rowLabel, row) => (
                            <div key={rowLabel} className="contents">
                                <div className="flex items-center pr-2 text-right text-[11px] text-muted-foreground">
                                    {rowLabel}
                                </div>
                                {colLabels.map((colLabel, col) => (
                                    <div
                                        key={`${rowLabel}-${colLabel}`}
                                        className="h-6 rounded-xs transition-opacity hover:opacity-80"
                                        title={cellTitle(row, col)}
                                        style={{
                                            background: heatFill(
                                                (values[row]?.[col] ?? 0) / max,
                                            ),
                                        }}
                                    />
                                ))}
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <ColorScale label={scaleLabel} max={formatValue(max)} />
        </div>
    );
}

/** The sequential ramp as a legend; `middle` labels its halfway step. */
export function ColorScale({
    label,
    middle,
    max,
}: {
    label: string;
    middle?: string;
    max: string;
}) {
    const half = Math.ceil(SEQUENTIAL.length / 2);
    const steps = (colors: readonly string[]) => (
        <span className="flex gap-px">
            {colors.map((step) => (
                <span key={step} className="h-2 w-3" style={{ background: step }} />
            ))}
        </span>
    );
    return (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <span>{label}</span>
            <span className="tabular-nums">0</span>
            {middle === undefined ? (
                steps(SEQUENTIAL)
            ) : (
                <>
                    {steps(SEQUENTIAL.slice(0, half))}
                    <span className="tabular-nums">{middle}</span>
                    {steps(SEQUENTIAL.slice(half))}
                </>
            )}
            <span className="tabular-nums">{max}</span>
        </div>
    );
}

/* ------------------------------------------------------------------ shell */

export interface TableData {
    columns: string[];
    rows: ReactNode[][];
    /** Raw cells parallel to `rows`; makes the headers sortable. */
    sortValues?: SortValue[][];
}

/**
 * The range the page is showing, so an exported file carries it in its name
 * instead of every range overwriting the last download.
 */
const ExportScope = createContext<string | null>(null);

export function ExportScopeProvider({
    scope,
    children,
}: {
    scope: string | null;
    children: ReactNode;
}) {
    return (
        <ExportScope.Provider value={scope}>{children}</ExportScope.Provider>
    );
}

/** Downloads `data` as CSV, named after `title` and the current range. */
export function CsvButton({
    title,
    data,
}: {
    title: string;
    data: TableData;
}) {
    const scope = useContext(ExportScope);

    return (
        <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => downloadCsv(csvFilename(title, scope), data)}
            disabled={data.rows.length === 0}
            aria-label={`Download ${title} as CSV`}
            className="text-muted-foreground"
        >
            <Download />
            CSV
        </Button>
    );
}

function DataTable({
    data,
    maxHeight = "24rem",
}: {
    data: TableData;
    maxHeight?: string | undefined;
}) {
    const [sort, setSort] = useState<{ column: number; desc: boolean } | null>(null);
    const values = data.sortValues;
    const order =
        sort && values
            ? sortedOrder(values, sort.column, sort.desc)
            : data.rows.map((_, index) => index);
    const toggle = (column: number) =>
        setSort((current) =>
            current?.column === column
                ? { column, desc: !current.desc }
                : {
                      column,
                      desc: values?.some((row) => typeof row[column] === "number") ?? false,
                  },
        );

    return (
        <div className="overflow-auto rounded-lg border" style={{ maxHeight }}>
            <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-muted text-muted-foreground">
                    <tr className="border-b">
                        {data.columns.map((column, index) => (
                            <th
                                key={column}
                                scope="col"
                                aria-sort={
                                    !values
                                        ? undefined
                                        : sort?.column !== index
                                          ? "none"
                                          : sort.desc
                                            ? "descending"
                                            : "ascending"
                                }
                                className={cn(
                                    "px-3 py-2 font-medium whitespace-nowrap",
                                    index !== 0 && "text-right",
                                )}
                            >
                                {values ? (
                                    <button
                                        type="button"
                                        onClick={() => toggle(index)}
                                        className="inline-flex items-center gap-1 hover:text-foreground"
                                    >
                                        {column}
                                        {sort?.column !== index ? (
                                            <ArrowUpDown className="size-3 opacity-50" />
                                        ) : sort.desc ? (
                                            <ArrowDown className="size-3" />
                                        ) : (
                                            <ArrowUp className="size-3" />
                                        )}
                                    </button>
                                ) : (
                                    column
                                )}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {data.rows.length === 0 && (
                        <tr>
                            <td
                                colSpan={data.columns.length}
                                className="px-3 py-3 text-muted-foreground"
                            >
                                No rows in this range.
                            </td>
                        </tr>
                    )}
                    {order.map((rowIndex) => (
                        <tr
                            key={rowIndex}
                            className="border-b last:border-0 hover:bg-muted/40"
                        >
                            {data.rows[rowIndex].map((cell, cellIndex) => (
                                <td
                                    key={cellIndex}
                                    className={cn(
                                        "px-3 py-1.5 whitespace-nowrap",
                                        cellIndex !== 0 && "text-right tabular-nums",
                                    )}
                                >
                                    {cell}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/**
 * A chart in a card, with a toggle to read the same data as a table. The range
 * itself is chosen once, in the filter bar above the page.
 */
export function ChartCard({
    title,
    subtitle,
    table,
    tableMaxHeight,
    actions,
    children,
    className = "",
}: {
    title: string;
    subtitle?: ReactNode;
    table?: TableData;
    tableMaxHeight?: string;
    actions?: ReactNode;
    children?: ReactNode;
    className?: string;
}) {
    const [showTable, setShowTable] = useState(!children);

    return (
        <Card className={className}>
            <CardHeader>
                <CardTitle>{title}</CardTitle>
                {subtitle && (
                    <CardDescription className="text-xs">{subtitle}</CardDescription>
                )}
                <CardAction className="flex items-center gap-1">
                    {actions}
                    {table && children && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            aria-pressed={showTable}
                            onClick={() => setShowTable((open) => !open)}
                            className="text-muted-foreground"
                        >
                            {showTable ? "Show chart" : "Show table"}
                        </Button>
                    )}
                    {table && <CsvButton title={title} data={table} />}
                </CardAction>
            </CardHeader>
            <CardContent>
                {showTable && table ? (
                    <DataTable data={table} maxHeight={tableMaxHeight} />
                ) : (
                    children
                )}
            </CardContent>
        </Card>
    );
}

/** ▲/▼ and a percentage; green means better, so `invert` where a rise is bad. */
function Delta({
    change,
    label,
    invert = false,
}: {
    change: number;
    label?: string;
    invert?: boolean;
}) {
    const flat = Math.abs(change) < 0.0005;
    const good = invert ? change < 0 : change > 0;
    return (
        <span
            title={label}
            className={cn(
                "text-xs font-medium tabular-nums",
                flat
                    ? "text-muted-foreground"
                    : good
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-destructive",
            )}
        >
            {flat ? "±" : change > 0 ? "▲ " : "▼ "}
            {Math.abs(change * 100).toLocaleString(undefined, {
                maximumFractionDigits: 1,
                minimumFractionDigits: 1,
            })}
            %
        </span>
    );
}

export function StatTile({
    icon,
    label,
    value,
    sub,
    hero = false,
    change,
    changeLabel,
    invertChange = false,
}: {
    icon?: ReactNode;
    label: string;
    value: string;
    sub?: ReactNode;
    hero?: boolean;
    change?: number | null;
    changeLabel?: string;
    invertChange?: boolean;
}) {
    return (
        <Card size="sm" className="gap-1.5 px-4">
            <div className="flex items-center gap-2 text-muted-foreground [&_svg]:size-4 [&_svg]:text-primary">
                {icon && <span aria-hidden>{icon}</span>}
                <span>{label}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2">
                <span
                    className={cn(
                        "font-semibold tracking-tight tabular-nums",
                        hero ? "text-4xl" : "text-2xl",
                    )}
                >
                    {value}
                </span>
                {change != null && Number.isFinite(change) && (
                    <Delta
                        change={change}
                        label={changeLabel}
                        invert={invertChange}
                    />
                )}
            </div>
            {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
        </Card>
    );
}

/**
 * A titled group of cards. The description — often several sentences on how
 * the figures are measured — sits behind an "About" popover so the charts lead.
 */
export function Section({
    id,
    title,
    description,
    children,
}: {
    id: string;
    title: string;
    description?: ReactNode;
    children: ReactNode;
}) {
    const headingId = `${id}-heading`;
    return (
        <section id={id} aria-labelledby={headingId} className="flex scroll-mt-32 flex-col gap-4">
            <div className="flex items-center gap-2">
                <h2 id={headingId} className="text-lg font-semibold tracking-tight">
                    {title}
                </h2>
                {description && (
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button
                                variant="ghost"
                                size="xs"
                                className="text-muted-foreground"
                                aria-label={`About ${title}`}
                            >
                                <Info />
                                About
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)] text-sm text-muted-foreground">
                            {description}
                        </PopoverContent>
                    </Popover>
                )}
            </div>
            {children}
        </section>
    );
}
