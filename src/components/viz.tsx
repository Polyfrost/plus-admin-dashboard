import { createContext, useContext, useState, type ReactNode } from "react";
import { Download, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    Line,
    LineChart as RechartsLineChart,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { formatCompact } from "@/lib/analytics";
import { csvFilename, downloadCsv } from "@/lib/csv";

/** Categorical slots, assigned in order and never cycled. */
export const SERIES_COLORS = [
    "var(--primary)", // 1 brand blue
    "#d95926", // 2 orange
    "#199e70", // 3 aqua
    "#c98500", // 4 yellow
    "#d55181", // 5 magenta
    "#008300", // 6 green
    "#9085e9", // 7 violet
    "#e66767", // 8 red
] as const;

/** Sequential blue ramp, near-surface → bright, for magnitude on the heatmap. */
const SEQUENTIAL = [
    "#0d366b",
    "#104281",
    "#184f95",
    "#1c5cab",
    "#256abf",
    "#2a78d6",
    "#3987e5",
    "#5598e7",
    "#6da7ec",
    "#86b6ef",
    "#9ec5f4",
    "#b7d3f6",
    "#cde2fb",
] as const;

/** Chart chrome follows the theme tokens, so it reads in light and dark. */
const INK = {
    empty: "var(--muted)", // a heat cell holding zero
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
    return !Number.isFinite(ratio) || ratio < 0.55 ? "#e5e7eb" : "#0b1220";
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
    cursor,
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
                formatter={(value) => formatValue(Number(value))}
                contentStyle={{
                    background: "var(--popover)",
                    color: "var(--popover-foreground)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    fontSize: 12,
                }}
                labelStyle={{ color: INK.muted }}
            />
            {seriesCount > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
        </>
    );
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
}

export function LineChart({
    labels,
    series,
    height = 240,
    formatValue = (value) => value.toLocaleString(),
    formatTick = formatCompact,
    /** Wash the area under a single series. Ignored for multi-series charts. */
    area = false,
    markers = [],
}: PlotProps & {
    area?: boolean;
    markers?: { label: string; name: string }[];
}) {
    if (labels.length === 0) return <EmptyPlot height={height} />;

    const rows = toRows(labels, series);
    const parts = chrome({
        formatValue,
        formatTick,
        seriesCount: series.length,
    });
    const rules = markers.map((marker) => (
        <ReferenceLine
            key={marker.label}
            x={marker.label}
            stroke={INK.muted}
            strokeDasharray="3 3"
            label={{
                value: marker.name,
                position: "insideTopLeft",
                fill: INK.muted,
                fontSize: 10,
            }}
        />
    ));

    return (
        <ResponsiveContainer width="100%" height={height}>
            {area && series.length === 1 ? (
                <AreaChart data={rows}>
                    {parts}
                    {rules}
                    <Area
                        dataKey={series[0].key}
                        name={series[0].name}
                        stroke={series[0].color}
                        fill={series[0].color}
                        fillOpacity={0.15}
                        strokeWidth={2}
                        dot={false}
                        connectNulls={false}
                        {...STATIC}
                    />
                </AreaChart>
            ) : (
                <RechartsLineChart data={rows}>
                    {parts}
                    {rules}
                    {series.map((one) => (
                        <Line
                            key={one.key}
                            dataKey={one.key}
                            name={one.name}
                            stroke={one.color}
                            strokeWidth={2}
                            dot={false}
                            connectNulls={false}
                            {...STATIC}
                        />
                    ))}
                </RechartsLineChart>
            )}
        </ResponsiveContainer>
    );
}

export function ColumnChart({
    labels,
    series,
    stacked = false,
    height = 240,
    formatValue = (value) => value.toLocaleString(),
    formatTick = formatCompact,
}: PlotProps & { stacked?: boolean }) {
    if (labels.length === 0) return <EmptyPlot height={height} />;

    return (
        <ResponsiveContainer width="100%" height={height}>
            <BarChart data={toRows(labels, series)}>
                {chrome({
                    formatValue,
                    formatTick,
                    seriesCount: series.length,
                    cursor: { fill: "var(--foreground)", fillOpacity: 0.05 },
                })}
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
            </BarChart>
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

            <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
                <span>{scaleLabel}</span>
                <span className="tabular-nums">0</span>
                <span className="flex gap-px">
                    {SEQUENTIAL.map((step) => (
                        <span
                            key={step}
                            className="h-2 w-3"
                            style={{ background: step }}
                        />
                    ))}
                </span>
                <span className="tabular-nums">{formatValue(max)}</span>
            </div>
        </div>
    );
}

/* ------------------------------------------------------------------ shell */

export interface TableData {
    columns: string[];
    rows: ReactNode[][];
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

export function DataTable({
    data,
    maxHeight = "24rem",
}: {
    data: TableData;
    maxHeight?: string | undefined;
}) {
    return (
        <div className="overflow-auto rounded-lg border" style={{ maxHeight }}>
            <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-muted text-muted-foreground">
                    <tr className="border-b">
                        {data.columns.map((column, index) => (
                            <th
                                key={column}
                                scope="col"
                                className={cn(
                                    "px-3 py-2 font-medium whitespace-nowrap",
                                    index !== 0 && "text-right",
                                )}
                            >
                                {column}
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
                    {data.rows.map((row, rowIndex) => (
                        <tr
                            key={rowIndex}
                            className="border-b last:border-0 hover:bg-muted/40"
                        >
                            {row.map((cell, cellIndex) => (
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

export function StatTile({
    icon,
    label,
    value,
    sub,
    hero = false,
}: {
    icon?: ReactNode;
    label: string;
    value: string;
    sub?: ReactNode;
    hero?: boolean;
}) {
    return (
        <Card size="sm" className="gap-1.5 px-4">
            <div className="flex items-center gap-2 text-muted-foreground [&_svg]:size-4 [&_svg]:text-primary">
                {icon && <span aria-hidden>{icon}</span>}
                <span>{label}</span>
            </div>
            <div
                className={cn(
                    "font-semibold tracking-tight tabular-nums",
                    hero ? "text-4xl" : "text-2xl",
                )}
            >
                {value}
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
