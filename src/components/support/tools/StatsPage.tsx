import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { BookOpen, Bot, Calendar, ChartColumn, CircleAlert, History, Hourglass, RefreshCw, Settings2, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { SupportError, errorText, query, useSupportQuery } from "@/lib/support/api";
import { CATEGORIES, categoryLabel, handoffLabel, resolutionLabel } from "@/lib/support/copy";
import { DAY, clockInline } from "@/lib/support/format";
import { usePageCrumb, useTopBarItems } from "@/lib/support/crumbs";
import { useIsMobile } from "@/hooks/use-mobile";
import type { AgentStats, SpendReconciliation, SupportStats, WaitEstimate } from "@/lib/support/types";
import { Page } from "@/components/page";
import { NotBuilt, Tag } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isKnownConflict, useProjects, useRules } from "@/components/support/tools/common";
import { EmptyBlock, FilterChip, HBars, LineTabs, MiniTable, Notice, Panel, SectionHead, SegTabs, StatCard } from "@/components/support/tools/ui";
import { PhonePills } from "@/components/support/tools/mobile";

interface SplitRow {
    key: string;
    label: string;
    persona?: string | null;
    tickets: number;
    resolved_share: number | null;
    handoff_share: number | null;
    first_reply_median_secs: number | null;
    reopen_rate: number | null;
    thumbs_down_rate: number | null;
    flag_rate: number | null;
    cost_per_resolved: number | null;
}

interface ModelRow {
    model: string;
    turns?: number | null;
    log_reads?: number | null;
    resolved_share?: number | null;
    cost_per_turn: number | null;
}

interface PromptVersion {
    version: string;
    from: string;
    to: string;
    thumbs_down_rate: number | null;
}

type Agent = Omit<AgentStats, "cost_per_day"> & {
    owned_tickets?: number;
    first_reply_target_secs?: number;
    staff_reopen_rate?: number | null;
    cost_per_day: { day: string; cost_usd: number; budget_usd?: number | null; turns?: number | null }[];
    total_cost?: number | null;
    split?: { arm?: SplitRow[]; model?: SplitRow[]; prompt?: SplitRow[] };
    models?: ModelRow[];
    prompt_versions?: PromptVersion[];
    usage_reported_at?: string | null;
    usage_stale?: boolean;
};

type Stats = Omit<SupportStats, "agent" | "rules"> & {
    open_breakdown?: { waiting_on_staff: number; pending: number; on_hold: number };
    baseline?: { first_reply_median_secs: number | null; first_reply_p90_secs: number | null };
    per_day?: { day: string; count: number }[];
    resolution_groups?: { label: string; share: number }[];
    our_bugs_by_project?: { project_id: string; name: string | null; count: number }[];
    top_third_party_mods?: { mod: string; count: number }[];
    rules: (SupportStats["rules"][number] & { known_conflict?: boolean })[];
    agent?: Agent | null;
};

type Tab = "support" | "agent";
type RangeKey = "since" | "7" | "30" | "custom";

interface Filters {
    tab: Tab;
    range: RangeKey;
    from: string;
    to: string;
    projects: string[];
    categories: string[];
}

function list(value: unknown): string[] {
    if (Array.isArray(value)) return value.map(String).filter(Boolean);
    if (typeof value === "string" && value) return value.split(",").filter(Boolean);
    return [];
}

function text(value: unknown): string {
    return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function useFilters(): [Filters, (patch: Partial<Filters>) => void] {
    const search = useLocation().search as unknown as Record<string, unknown>;
    const navigate = useNavigate();
    const from = text(search.from);
    const to = text(search.to);
    const range = text(search.range);
    const filters: Filters = {
        tab: search.tab === "agent" ? "agent" : "support",
        range: from && to ? "custom" : range === "7" || range === "30" ? range : "since",
        from,
        to,
        projects: list(search.project),
        categories: list(search.category),
    };
    const set = (patch: Partial<Filters>) => {
        const next = { ...filters, ...patch };
        const out: Record<string, string> = {};
        if (next.tab === "agent") out.tab = "agent";
        if (next.range === "custom" && next.from && next.to) {
            out.from = next.from;
            out.to = next.to;
        } else if (next.range === "7" || next.range === "30") out.range = next.range;
        if (next.projects.length) out.project = next.projects.join(",");
        if (next.categories.length) out.category = next.categories.join(",");
        void navigate({ search: out as never, replace: true });
    };
    return [filters, set];
}

function localDate(ms: number): string {
    const date = new Date(ms);
    return new Date(ms - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function startOf(value: string): number | null {
    const ms = new Date(`${value}T00:00`).getTime();
    return Number.isNaN(ms) ? null : ms;
}

const SINCE_FLOOR = "2000-01-01T00:00:00.000Z";

function span(filters: Filters): { from?: string; to?: string; error?: string } {
    if (filters.range === "since") return { from: SINCE_FLOOR };
    if (filters.range === "custom") {
        const from = startOf(filters.from);
        const to = startOf(filters.to);
        if (from === null || to === null) return { error: "Pick both dates." };
        if (from > to) return { error: "The start date has to be before the end date." };
        return { from: new Date(from).toISOString(), to: new Date(to + DAY).toISOString() };
    }
    const to = Math.floor(Date.now() / 60_000) * 60_000;
    return { from: new Date(to - Number(filters.range) * DAY).toISOString(), to: new Date(to).toISOString() };
}

function startedOn(data: Stats): string {
    const days = [...(data.per_day ?? []), ...(data.agent?.cost_per_day ?? [])].map((row) => row.day.slice(0, 10)).sort();
    return `${days[0] ?? data.to.slice(0, 10)}T00:00:00.000Z`;
}

function modelRows(agent: Agent): ModelRow[] {
    if (agent.models) return agent.models;
    return (agent.by_model ?? []).map((row) => ({
        model: row.prompt_version ? `${row.model} · ${row.prompt_version}` : row.model,
        turns: row.turns,
        cost_per_turn: row.turns > 0 ? row.cost_usd / row.turns : null,
    }));
}

function short(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

function lastDay(iso: string): string {
    return short(new Date(new Date(iso).getTime() - 1).toISOString());
}

function between(from: string, to: string): [string, string] {
    return [short(from), lastDay(to)];
}

function secs(value: number | null | undefined): string {
    if (value === null || value === undefined) return "–";
    const total = Math.round(value);
    if (total < 60) return `${total} s`;
    if (total < 3600) {
        const minutes = Math.floor(total / 60);
        const rest = total % 60;
        return rest ? `${minutes} m ${rest} s` : `${minutes} m`;
    }
    const hours = Math.round(total / 3600);
    return hours < 100 ? `${hours} h` : `${Math.round(total / 86_400)} d`;
}

function pct(value: number | null | undefined, digits = 1): string {
    if (value === null || value === undefined) return "–";
    const scaled = value * 100;
    return `${scaled.toFixed(scaled >= 10 && digits === 1 ? 0 : digits)}%`;
}

function usd(value: number | null | undefined): string {
    if (value === null || value === undefined) return "–";
    return value >= 100 ? `$${Math.round(value).toLocaleString()}` : `$${value.toFixed(2)}`;
}

export function StatsPage() {
    const [filters, setFilters] = useFilters();
    const spanned = span(filters);
    const projects = useProjects();
    const stats = useSupportQuery<Stats>(
        ["stats", spanned.from, spanned.to, filters.projects.join(","), filters.tab === "agent" ? filters.categories.join(",") : ""],
        spanned.error
            ? null
            : `/admin/support/stats${query({
                  from: spanned.from,
                  to: spanned.to,
                  project_id: filters.projects.join(",") || undefined,
                  category: filters.tab === "agent" ? filters.categories.join(",") || undefined : undefined,
              })}`,
        { staleTime: 60_000 },
    );
    const mobile = useIsMobile();
    usePageCrumb(filters.tab === "agent" && !mobile ? "Agent" : null);
    useTopBarItems({ live: false, status: false });

    const projectOptions = (projects.data ?? []).map((project) => ({ value: project.id, label: project.name }));
    const projectName = (id: string) => projectOptions.find((option) => option.value === id)?.label ?? "this project";

    const launch = stats.data && filters.range === "since" ? startedOn(stats.data) : undefined;

    return (
        <Page className="max-w-none gap-0 p-0 md:gap-4 md:p-6">
            <div className="hidden md:contents">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-2xl font-semibold tracking-tight">Stats</h1>
                    <div className="flex flex-wrap items-center gap-2">
                        <RangePicker filters={filters} onChange={setFilters} launch={launch} />
                        <FilterChip label="Project" value={filters.projects} multiple onChange={(next) => setFilters({ projects: next })} options={projectOptions} />
                        {filters.tab === "agent" && (
                            <FilterChip
                                label="Category"
                                value={filters.categories}
                                multiple
                                onChange={(next) => setFilters({ categories: next })}
                                options={CATEGORIES.map((value) => ({ value, label: categoryLabel(value) }))}
                            />
                        )}
                    </div>
                </div>
                {spanned.error && <p className="text-sm text-destructive">{spanned.error}</p>}
                <LineTabs
                    label="Stats views"
                    value={filters.tab}
                    onChange={(tab) => setFilters({ tab })}
                    items={[
                        { id: "support", label: "Support" },
                        { id: "agent", label: "Agent" },
                    ]}
                />
            </div>
            <PhonePills
                pills={[
                    { id: "support", label: "Support" },
                    { id: "agent", label: "Agent" },
                ]}
                active={filters.tab}
                onPick={(id) => setFilters({ tab: id as Tab })}
            />
            <div className="flex min-w-0 flex-col gap-2.5 p-3 md:contents">
                <div className="flex flex-col gap-2 md:hidden">
                    <RangePicker filters={filters} onChange={setFilters} launch={launch} size="sm" className="w-full *:data-[slot=select-value]:flex-1" />
                    {spanned.error && <p className="text-sm text-destructive">{spanned.error}</p>}
                </div>
                <Loaded stats={stats} tab={filters.tab}>
                    {(loaded) => {
                        const data = launch ? { ...loaded, from: launch } : loaded;
                        return filters.tab === "agent" ? (
                            <AgentTab agent={data.agent} from={data.from} sinceLaunch={filters.range === "since"} />
                        ) : (
                            <SupportTab
                                data={data}
                                projectNames={filters.projects.map(projectName)}
                                onClear={() => setFilters({ projects: [], range: "since" })}
                                filtered={filters.projects.length > 0}
                            />
                        );
                    }}
                </Loaded>
            </div>
        </Page>
    );
}

function RangePicker({
    filters,
    onChange,
    launch,
    className,
    size,
}: {
    filters: Filters;
    onChange: (patch: Partial<Filters>) => void;
    launch?: string;
    className?: string;
    size?: "sm";
}) {
    const [editing, setEditing] = useState(false);
    const [from, setFrom] = useState(() => filters.from || localDate(Date.now() - 7 * DAY));
    const [to, setTo] = useState(() => filters.to || localDate(Date.now()));
    const label =
        filters.range === "custom"
            ? `${short(`${filters.from}T12:00`)} to ${short(`${filters.to}T12:00`)}`
            : filters.range === "since"
              ? launch
                  ? `Since launch, ${short(launch)}`
                  : "Since launch"
              : `Last ${filters.range} days`;
    return (
        <>
            <Select
                value={filters.range}
                onValueChange={(value) => {
                    if (value === "custom") {
                        setEditing(true);
                        onChange({ range: "custom", from, to });
                    } else {
                        setEditing(false);
                        onChange({ range: value as RangeKey });
                    }
                }}
            >
                <SelectTrigger aria-label="Range" size={size} className={className}>
                    <Calendar />
                    <SelectValue>{label}</SelectValue>
                </SelectTrigger>
                <SelectContent align="end">
                    <SelectItem value="since">Since launch</SelectItem>
                    <SelectItem value="7">Last 7 days</SelectItem>
                    <SelectItem value="30">Last 30 days</SelectItem>
                    <SelectItem value="custom">Pick dates</SelectItem>
                </SelectContent>
            </Select>
            {editing && filters.range === "custom" && (
                <div className="flex items-center gap-2">
                    <Input
                        type="date"
                        aria-label="From"
                        value={from}
                        max={to}
                        onChange={(event) => {
                            setFrom(event.target.value);
                            onChange({ range: "custom", from: event.target.value, to });
                        }}
                        className="w-36"
                    />
                    <span className="text-sm text-muted-foreground">to</span>
                    <Input
                        type="date"
                        aria-label="To"
                        value={to}
                        min={from}
                        onChange={(event) => {
                            setTo(event.target.value);
                            onChange({ range: "custom", from, to: event.target.value });
                        }}
                        className="w-36"
                    />
                </div>
            )}
        </>
    );
}

function Loaded({
    stats,
    tab,
    children,
}: {
    stats: { isPending: boolean; isFetching: boolean; error: unknown; data?: Stats; fetchStatus: string; refetch: () => unknown };
    tab: Tab;
    children: (data: Stats) => ReactNode;
}) {
    if (stats.error) {
        if (stats.error instanceof SupportError && stats.error.notBuilt) return <NotBuilt what="Stats" />;
        const slow = stats.error instanceof SupportError && (stats.error.status === 504 || stats.error.status === 408);
        return (
            <EmptyBlock
                className="min-h-80"
                icon={<CircleAlert />}
                title="Stats didn't load"
                description={slow ? "The server took too long to answer. Your filters are kept." : `${errorText(stats.error)} Your filters are kept.`}
                action={
                    <Button variant="outline" size="sm" onClick={() => void stats.refetch()} disabled={stats.isFetching}>
                        <RefreshCw className={cn(stats.isFetching && "animate-spin")} />
                        Try again
                    </Button>
                }
            />
        );
    }
    if (stats.isPending || !stats.data) {
        if (stats.fetchStatus === "idle") return null;
        const bars = [50, 70, 60, 90, 110, 80, 65, 75, 95, 120, 85, 70];
        return (
            <div className="flex flex-col gap-3" role="status" aria-label="Loading">
                <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3", tab === "agent" ? "lg:grid-cols-6" : "lg:grid-cols-5")}>
                    {Array.from({ length: tab === "agent" ? 6 : 5 }, (_, index) => (
                        <Panel key={index}>
                            <Skeleton className="h-3 w-20" />
                            <Skeleton className="mt-2.5 h-6 w-[60px]" />
                        </Panel>
                    ))}
                </div>
                <Panel>
                    <Skeleton className="h-3.5 w-[120px]" />
                    <div className="mt-3 flex h-[150px] items-end gap-1.5">
                        {bars.map((height, index) => (
                            <Skeleton key={index} className="w-7 shrink-0" style={{ height }} />
                        ))}
                    </div>
                </Panel>
            </div>
        );
    }
    return <>{children(stats.data)}</>;
}

function useWidth() {
    const ref = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) return;
        setWidth(element.clientWidth);
        const observer = new ResizeObserver(() => setWidth(element.clientWidth));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    return [ref, width] as const;
}

function niceTicks(max: number, factors: number[], count = 4): number[] {
    const raw = Math.max(max, 1) / (count - 1);
    const power = 10 ** Math.floor(Math.log10(raw));
    const step = [...factors, 10].map((factor) => factor * power).find((value) => value >= raw) ?? raw;
    return Array.from({ length: count }, (_, index) => step * index);
}

function roundBar(x: number, y: number, w: number, base: number): string {
    const h = base - y;
    const r = Math.max(0, Math.min(3, w / 2, h));
    return `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${base} Z`;
}

interface Bar {
    key: string;
    value: number;
    label: string;
    tip: ReactNode;
    hot?: boolean;
}

function BarChart({
    bars,
    height,
    format = (value) => String(Math.round(value)),
    reference,
    label,
    money,
    tickCount,
    endLabels,
}: {
    bars: Bar[];
    height: number;
    format?: (value: number) => string;
    reference?: { value: number; label: string };
    label: string;
    money?: boolean;
    tickCount?: number;
    endLabels?: boolean;
}) {
    const [ref, width] = useWidth();
    const [hover, setHover] = useState<number | null>(null);
    const top = Math.max(...bars.map((bar) => bar.value), reference?.value ?? 0);
    const ticks = niceTicks(top, money && tickCount !== 3 ? [1, 2, 5] : [1, 1.5, 2, 2.5, 3, 4.5, 5], tickCount);
    const max = ticks[ticks.length - 1];
    const pl = 36;
    const pb = 20;
    const pt = 8;
    const base = height - pb;
    const inner = base - pt;
    const n = Math.max(bars.length, 1);
    const bw = (width - pl) / n;
    const gap = Math.max(2, bw * 0.28);
    const y = (value: number) => base - (value / max) * inner;
    const shown = hover !== null ? bars[hover] : null;
    const tipLeft = hover !== null ? Math.min(pl + hover * bw + gap / 2, width - 150) : 0;
    const tipTop = -4;
    return (
        <div ref={ref} className="relative" role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
            {width > 0 && (
                <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block overflow-visible text-[11px]">
                    {ticks.map((tick) => (
                        <g key={tick}>
                            <line x1={pl} x2={width} y1={y(tick)} y2={y(tick)} className="stroke-border" strokeWidth={1} />
                            <text x={pl - 6} y={y(tick) + 4} textAnchor="end" className="fill-muted-foreground">
                                {format(tick)}
                            </text>
                        </g>
                    ))}
                    {bars.map((bar, index) => {
                        const x = pl + index * bw + gap / 2;
                        return (
                            <path
                                key={bar.key}
                                d={roundBar(x, y(bar.value), bw - gap, base)}
                                className={cn(
                                    bar.hot ? "fill-amber-400" : "fill-primary",
                                    hover !== null && hover !== index && !bar.hot && "fill-[color-mix(in_oklab,var(--primary)_55%,var(--background))]",
                                )}
                            />
                        );
                    })}
                    {bars.map((bar, index) =>
                        endLabels && index !== 0 && index !== bars.length - 1 ? null : (
                            <text key={bar.key} x={pl + index * bw + bw / 2} y={height - 4} textAnchor="middle" className="fill-muted-foreground">
                                {bar.label}
                            </text>
                        ),
                    )}
                    {reference && (
                        <g>
                            <line
                                x1={pl}
                                x2={width}
                                y1={y(reference.value)}
                                y2={y(reference.value)}
                                className="stroke-muted-foreground"
                                strokeWidth={1}
                                strokeDasharray="4 3"
                            />
                            <text x={width} y={y(reference.value) - 5} textAnchor="end" className="fill-muted-foreground">
                                {reference.label}
                            </text>
                        </g>
                    )}
                    {bars.map((bar, index) => (
                        <rect
                            key={bar.key}
                            data-bar={index}
                            x={pl + index * bw}
                            y={pt}
                            width={bw}
                            height={inner}
                            fill="transparent"
                            onMouseEnter={() => setHover(index)}
                            onClick={() => setHover(index)}
                        />
                    ))}
                </svg>
            )}
            {shown && (
                <div
                    className="pointer-events-none absolute z-10 rounded-lg bg-popover px-2.5 py-1.5 text-xs leading-4 whitespace-nowrap shadow-md ring-1 ring-foreground/10"
                    style={{ left: tipLeft, top: tipTop }}
                >
                    {shown.tip}
                </div>
            )}
        </div>
    );
}

function weekdayNote(days: { day: string; count: number }[]): string | null {
    if (days.length < 5) return null;
    const groups = new Map<number, number[]>();
    for (const row of days) {
        const weekday = new Date(`${row.day.slice(0, 10)}T12:00`).getDay();
        groups.set(weekday, [...(groups.get(weekday) ?? []), row.count]);
    }
    const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const means = [...groups.entries()].map(([weekday, values]) => ({ weekday, mean: average(values) }));
    const sorted = [...means].sort((a, b) => a.mean - b.mean);
    const median = sorted[Math.floor(sorted.length / 2)].mean;
    const busy = means.filter((entry) => entry.mean >= median * 1.75).sort((a, b) => a.weekday - b.weekday);
    if (busy.length === 0 || busy.length > 2) return null;
    const rest = means.filter((entry) => !busy.includes(entry));
    if (rest.length === 0) return null;
    const ratio = average(busy.map((entry) => entry.mean)) / average(rest.map((entry) => entry.mean));
    const size = ratio < 2.5 ? "about double" : ratio < 3.5 ? "about triple" : null;
    if (!size) return null;
    const names = busy.map((entry) => `${new Date(2026, 0, 4 + entry.weekday).toLocaleDateString("en-US", { weekday: "long" })}s`);
    return `${names.join(" and ")} run ${size}`;
}

type Split = "resolution" | "category" | "project";

function hourText(hour: number): string {
    return `${String(((hour % 24) + 24) % 24).padStart(2, "0")}:00`;
}

function minutesText(minutes: number): string {
    const whole = Math.round(minutes);
    const hours = Math.floor(whole / 60);
    const rest = whole % 60;
    if (hours === 0) return `${rest} m`;
    return rest ? `${hours} h ${rest} m` : `${hours} h`;
}

function utcDay(date: Date): string {
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

function WaitFacts({ rows }: { rows: [string, ReactNode][] }) {
    return (
        <dl className="grid grid-cols-[100px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px] leading-5">
            {rows.map(([label, value]) => (
                <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="flex min-w-0 flex-wrap items-center gap-1.5">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

function WaitNow() {
    const estimate = useSupportQuery<WaitEstimate>(["wait-estimate"], "/admin/support/wait-estimate", { staleTime: 60_000, refetchInterval: 5 * 60_000 });
    const data = estimate.data;
    if (estimate.error instanceof SupportError && estimate.error.notBuilt) return null;
    if (!data) {
        if (!estimate.error) return null;
        return (
            <Panel className="flex flex-col items-center gap-2 py-5 text-center">
                <span className="grid size-8 place-items-center rounded-md bg-muted">
                    <CircleAlert className="size-4" />
                </span>
                <span className="text-sm font-medium">The wait estimate didn't load</span>
                <span className="text-xs text-muted-foreground">The rest of Stats is fine.</span>
                <Button variant="outline" size="xs" onClick={() => void estimate.refetch()} disabled={estimate.isFetching}>
                    <RefreshCw />
                    Try again
                </Button>
            </Panel>
        );
    }
    const computed = data.computed_at ? new Date(data.computed_at) : null;
    const [start, end] = data.cover_hours_utc;
    const shared: [string, ReactNode][] = [
        ...(data.hour_utc !== null
            ? [["Hour window", `Up for grabs ${hourText(data.hour_utc - 1)} to ${hourText(data.hour_utc + 2)} UTC`] as [string, ReactNode]]
            : []),
        ...(computed
            ? [["Period", `Last 14 days, ${utcDay(new Date(computed.getTime() - 14 * DAY))} to ${utcDay(computed)}`] as [string, ReactNode]]
            : []),
        ["Measured", "Up for grabs to the first public staff reply"],
        [
            "Cover hours",
            <>
                {hourText(start)} to {hourText(end)} UTC
                <Tag square tone={data.in_cover ? "green" : "amber"}>
                    {data.in_cover ? "Inside" : "Outside"}
                </Tag>
            </>,
        ],
    ];
    return (
        <Panel className="flex flex-col gap-3">
            <SectionHead
                icon={<Hourglass />}
                title="Expected wait"
                right={
                    <span className="text-xs text-muted-foreground">
                        Recomputed hourly{computed ? ` · last at ${hourText(computed.getUTCHours())} UTC` : ""}
                    </span>
                }
            />
            {data.hours === null || !data.line ? (
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                    <div className="flex flex-col gap-2">
                        <span className="text-sm leading-[18px]">No number right now.</span>
                        <WaitFacts
                            rows={[
                                ["Sample", `${data.sample} ${data.sample === 1 ? "ticket" : "tickets"}, under ${data.min_sample}`],
                                ["Players read", "The handoff line as it was, with no wait"],
                            ]}
                        />
                    </div>
                    <WaitFacts rows={shared} />
                </div>
            ) : (
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                    <div className="flex flex-col gap-2">
                        <span className="text-xs font-medium text-muted-foreground">Players read</span>
                        <span className="text-[17px] leading-[25px] font-medium">"{data.line}"</span>
                        <span className="text-xs leading-4 text-muted-foreground">
                            Added to both handoff lines and to the welcome when a ticket starts Up for grabs, in all 8 languages.
                        </span>
                    </div>
                    <WaitFacts
                        rows={[
                            [
                                "Median wait",
                                data.median_minutes !== null
                                    ? `${minutesText(data.median_minutes)}, rounded up to ${data.hours} h`
                                    : `${data.hours} h`,
                            ],
                            ["Sample", `${data.sample} ${data.sample === 1 ? "ticket" : "tickets"}`],
                            ...shared,
                        ]}
                    />
                </div>
            )}
        </Panel>
    );
}

function SupportTab({ data, projectNames, onClear, filtered }: { data: Stats; projectNames: string[]; onClear: () => void; filtered: boolean }) {
    const rules = useRules();
    const [split, setSplit] = useState<Split>("resolution");
    const [from, to] = between(data.from, data.to);
    const resolved = data.by_resolution.reduce((sum, row) => sum + row.count, 0);
    const categorized = data.by_category.reduce((sum, row) => sum + row.count, 0);
    const projected = data.by_project.reduce((sum, row) => sum + row.count, 0);

    if (data.created === 0 && resolved === 0) {
        const who = projectNames.length === 1 ? `${projectNames[0]} ` : "";
        return (
            <EmptyBlock
                className="min-h-80"
                icon={<ChartColumn />}
                title="No tickets in this range"
                description={`No ${who}tickets between ${from} and ${to}. ${filtered ? "Try a longer range or clear the project filter." : "Try a longer range."}`}
                action={
                    filtered ? (
                        <Button variant="outline" size="sm" onClick={onClear}>
                            Clear filter
                        </Button>
                    ) : undefined
                }
            />
        );
    }

    const shareText = (value: number) => <b className="font-medium text-foreground">{(value * 100).toFixed(1)}%</b>;
    const splitRows =
        split === "resolution"
            ? data.resolution_groups
                ? data.resolution_groups.map((row) => ({ key: row.label, label: row.label, value: row.share, text: shareText(row.share) }))
                : data.by_resolution.map((row) => ({
                      key: row.resolution,
                      label: resolutionLabel(row.resolution),
                      value: row.count,
                      text: shareText(resolved ? row.count / resolved : 0),
                  }))
            : split === "category"
              ? data.by_category.map((row) => ({
                    key: row.category ?? "none",
                    label: categoryLabel(row.category),
                    value: row.count,
                    text: shareText(categorized ? row.count / categorized : 0),
                }))
              : data.by_project.map((row) => ({
                    key: row.project_id,
                    label: row.name ?? "A deleted project",
                    value: row.count,
                    text: shareText(projected ? row.count / projected : 0),
                }));

    const ruleInfo = new Map((rules.data ?? []).map((rule) => [rule.id, rule]));
    const known = data.rules.filter((rule) => rule.known_conflict ?? (ruleInfo.has(rule.id) && isKnownConflict(ruleInfo.get(rule.id)!)));
    const ruleRows = known.length ? known : [...data.rules].sort((a, b) => b.hits - a.hits).slice(0, 8);
    const bugs = data.our_bugs_by_project;
    const bugTotal = bugs?.reduce((sum, row) => sum + row.count, 0) ?? 0;
    const note = data.per_day ? weekdayNote(data.per_day) : null;
    const breakdown = data.open_breakdown;
    const baseline = data.baseline;

    return (
        <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <StatCard
                    label="Open now"
                    value={data.open_count.toLocaleString()}
                    sub={
                        breakdown
                            ? `${breakdown.waiting_on_staff.toLocaleString()} waiting on staff · ${breakdown.pending.toLocaleString()} pending · ${breakdown.on_hold.toLocaleString()} on hold`
                            : undefined
                    }
                />
                <StatCard label="First reply time, median" value={secs(data.first_reply_secs.median)} sub="To the first reply from Frost or staff" />
                <StatCard
                    label="First reply time, p90"
                    value={secs(data.first_reply_secs.p90)}
                    sub={
                        baseline
                            ? `Scan baseline: ${secs(baseline.first_reply_median_secs)} median, ${secs(baseline.first_reply_p90_secs)} p90`
                            : "9 in 10 tickets got a reply by then"
                    }
                />
                <StatCard label="Time to resolve, median" value={secs(data.resolution_median_secs)} sub="From first message to resolved" />
                <StatCard label="Tickets" value={data.created.toLocaleString()} sub={`${from} to ${to}`} />
            </div>
            <WaitNow />

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_440px]">
                <Panel>
                    <SectionHead title="Tickets per day" right={note ? <span className="text-xs text-muted-foreground">{note}</span> : undefined} />
                    <div className="mt-3">
                        {data.per_day ? (
                            <BarChart
                                label="Tickets per day"
                                height={180}
                                bars={data.per_day.map((row) => {
                                    const date = `${row.day.slice(0, 10)}T12:00`;
                                    return {
                                        key: row.day,
                                        value: row.count,
                                        label: short(date),
                                        tip: (
                                            <>
                                                <div className="text-muted-foreground">
                                                    {new Date(date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                                                </div>
                                                <b className="font-semibold tabular-nums">{row.count.toLocaleString()}</b> {row.count === 1 ? "ticket" : "tickets"}
                                            </>
                                        ),
                                    };
                                })}
                            />
                        ) : (
                            <NotBuilt what="Tickets per day" />
                        )}
                    </div>
                </Panel>
                <Panel>
                    <SectionHead
                        title="By resolution"
                        right={
                            <SegTabs
                                small
                                label="Split by"
                                value={split}
                                onChange={setSplit}
                                items={[
                                    { id: "resolution", label: "Resolution" },
                                    { id: "category", label: "Category" },
                                    { id: "project", label: "Project" },
                                ]}
                            />
                        }
                    />
                    <div className="mt-2.5">
                        {splitRows.length ? (
                            <HBars columns="150px minmax(0,1fr) 48px" rows={splitRows} max={Math.max(...splitRows.map((row) => row.value))} />
                        ) : (
                            <p className="text-sm text-muted-foreground">Nothing in this range.</p>
                        )}
                    </div>
                    {split === "resolution" && (
                        <p className="mt-2 text-xs leading-4 text-muted-foreground">Our bug: fixed, bug_filed and known_issue, bundled mods included.</p>
                    )}
                </Panel>
            </div>

            <div className="grid items-start gap-4 lg:grid-cols-3">
                <Panel>
                    <SectionHead
                        title={bugs ? "Our bugs by project" : "By project"}
                        right={<span className="text-xs text-muted-foreground">{(bugs ? bugTotal : projected).toLocaleString()} tickets</span>}
                    />
                    <div className="mt-3">
                        <HBars
                            rows={(bugs ?? data.by_project).map((row) => ({ key: row.project_id, label: row.name ?? "A deleted project", value: row.count }))}
                        />
                    </div>
                </Panel>
                <Panel>
                    <SectionHead title="Top third-party mods" right={<span className="text-xs text-muted-foreground">third_party_mod</span>} />
                    {data.top_third_party_mods ? (
                        <>
                            <div className="mt-3">
                                <HBars
                                    columns="170px minmax(0,1fr) 40px"
                                    rows={data.top_third_party_mods.map((row) => ({ key: row.mod, label: row.mod, value: row.count }))}
                                />
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">Player-added only. Bundled mods count as our bugs.</p>
                        </>
                    ) : (
                        <NotBuilt what="Top third-party mods" className="mt-3" />
                    )}
                </Panel>
                <Panel className="pb-2">
                    <SectionHead
                        title="Rule hit rates"
                        right={<span className="text-xs text-muted-foreground">{known.length ? "Known conflicts" : "Top rules"}</span>}
                    />
                    <div className="-mx-4 mt-2">
                        {ruleRows.length ? (
                            <MiniTable
                                heads={["Rule", "Hits", "Accepted", "Rate"]}
                                numFrom={1}
                                rows={ruleRows.map((rule) => [
                                    <Link key="name" to="/support/rules" search={{ rule: rule.id } as never} className="hover:underline">
                                        {rule.name}
                                    </Link>,
                                    rule.hits.toLocaleString(),
                                    rule.accepted.toLocaleString(),
                                    rule.hits ? `${Math.round((rule.accepted / rule.hits) * 100)}%` : "–",
                                ])}
                            />
                        ) : (
                            <p className="px-4 pb-2 text-sm text-muted-foreground">No rules yet.</p>
                        )}
                    </div>
                </Panel>
            </div>
        </div>
    );
}

const HANDOFF_SHORT: Record<string, string> = {
    cap: "Ownership or daily turn cap",
    guardrail: "Guardrail hold",
    not_this_incident: "Not this incident",
};

type SplitTab = "arm" | "model" | "prompt";

function PhoneTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
    return (
        <div className="flex min-w-0 flex-col rounded-xl bg-card px-3 py-2.5 ring-1 ring-foreground/10">
            <span className="truncate text-xs text-muted-foreground">{label}</span>
            <span className="text-xl leading-7 font-semibold tabular-nums">{value}</span>
            {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
        </div>
    );
}

function signedUsd(value: number): string {
    if (Math.abs(value) < 0.005) return "$0.00";
    return `${value > 0 ? "+" : "-"}${usd(Math.abs(value))}`;
}

function spendSummary(check: SpendReconciliation): string {
    const waiting = check.days.some((row) => !row.complete);
    return `We reported ${usd(check.reported_usd)} of spend in this range. Anthropic's numbers show ${usd(check.pulled_usd)}.${
        waiting ? " Some days aren't in yet, so the two won't match until they are." : ""
    }`;
}

function SpendCheck({ check }: { check: SpendReconciliation }) {
    const days = [...check.days].sort((a, b) => b.day.localeCompare(a.day) || a.organization.localeCompare(b.organization));
    const differing = days.filter((row) => row.differs).length;
    return (
        <Panel className="pb-2">
            <SectionHead
                title="Spend check"
                right={<span className="text-xs text-muted-foreground">Our usage reports against Anthropic's Usage and Cost API</span>}
            />
            <p className="mt-1.5 text-[13px] text-muted-foreground">{spendSummary(check)}</p>
            <div className="mt-3 grid gap-4 lg:grid-cols-2">
                <div className="min-w-0">
                    <div className="text-[13px] font-medium">By organization</div>
                    <div className="-mx-4 mt-1 overflow-x-auto lg:mr-0">
                        <MiniTable
                            numFrom={1}
                            heads={["Organization", "Reported", "Anthropic", "Difference", ""]}
                            rows={check.organizations.map((row) => [
                                row.organization,
                                usd(row.reported_usd),
                                usd(row.pulled_usd),
                                signedUsd(row.pulled_usd - row.reported_usd),
                                row.error ? (
                                    <Tag tone="red" title={row.error}>
                                        Pull failed
                                    </Tag>
                                ) : !row.refreshed_at ? (
                                    <span className="text-muted-foreground">Not pulled yet</span>
                                ) : row.differs ? (
                                    <Tag tone="amber">Differs</Tag>
                                ) : (
                                    <span className="text-muted-foreground">Matches</span>
                                ),
                            ])}
                            rowClassName={(index) => (check.organizations[index]?.differs ? "bg-amber-500/10" : undefined)}
                        />
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground">These totals only count days Anthropic's numbers fully cover.</p>
                </div>
                <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[13px] font-medium">
                        By day
                        <span className="ml-auto text-xs font-normal text-muted-foreground">
                            {differing === 0 ? "No days differ" : differing === 1 ? "1 day differs" : `${differing} days differ`}
                        </span>
                    </div>
                    {days.length ? (
                        <div className="-mx-4 mt-1 max-h-[320px] overflow-auto lg:ml-0">
                            <MiniTable
                                numFrom={2}
                                heads={["Day", "Organization", "Reported", "Anthropic", ""]}
                                rows={days.map((row) => [
                                    short(`${row.day}T00:00:00Z`),
                                    row.organization,
                                    usd(row.reported_usd),
                                    row.complete ? usd(row.pulled_usd) : "–",
                                    !row.complete ? (
                                        <span className="text-muted-foreground">Anthropic's numbers aren't in yet</span>
                                    ) : row.differs ? (
                                        <Tag tone="amber">Off by {signedUsd(row.pulled_usd - row.reported_usd)}</Tag>
                                    ) : (
                                        <span className="text-muted-foreground">Matches</span>
                                    ),
                                ])}
                                rowClassName={(index) => (days[index]?.differs ? "bg-amber-500/10" : undefined)}
                            />
                        </div>
                    ) : (
                        <p className="mt-1 text-sm text-muted-foreground">No spend in this range.</p>
                    )}
                </div>
            </div>
        </Panel>
    );
}

function AgentTab({ agent, from, sinceLaunch }: { agent: Agent | null | undefined; from: string; sinceLaunch: boolean }) {
    const [split, setSplit] = useState<SplitTab>("arm");
    const splitRef = useRef<HTMLDivElement>(null);
    const today = localDate(Date.now());
    const costBars = useMemo(
        () =>
            (agent?.cost_per_day ?? []).map((row, index, rows) => {
                const isToday = row.day.slice(0, 10) === today;
                const label = isToday ? "Today" : short(`${row.day.slice(0, 10)}T12:00`);
                return {
                    key: row.day,
                    value: row.cost_usd,
                    label,
                    hot: isToday && index === rows.length - 1 && !!agent?.usage_stale,
                    tip: (
                        <>
                            <div className="text-muted-foreground">{isToday ? "Today, so far" : label}</div>
                            <b className="font-semibold tabular-nums">${row.cost_usd.toFixed(2)}</b>
                            {row.turns ? ` · ${row.turns.toLocaleString()} turns` : ""}
                        </>
                    ),
                };
            }),
        [agent, today],
    );

    if (agent === undefined) return <NotBuilt what="Agent stats" />;
    if (agent === null) {
        return (
            <EmptyBlock
                className="min-h-80"
                icon={<Bot />}
                title="Frost hasn't been on yet"
                description="Agent stats start once a category leaves off. Every category is off right now."
                action={
                    <Button variant="outline" size="sm" asChild>
                        <Link to="/support/settings" search={{ tab: "agent" } as never}>
                            <Settings2 />
                            Open agent settings
                        </Link>
                    </Button>
                }
            />
        );
    }

    const handoffs = agent.handoffs_by_reason.reduce((sum, row) => sum + row.count, 0);
    const totalCost = agent.total_cost ?? agent.cost_per_day.reduce((sum, row) => sum + row.cost_usd, 0);
    const lastBudget = agent.cost_per_day[agent.cost_per_day.length - 1]?.budget_usd;
    const versions = agent.prompt_versions ?? [];
    const models = modelRows(agent);
    const splitRows = agent.split?.[split];
    const target = agent.first_reply_target_secs;

    const phoneCost = costBars.slice(-14);

    return (
        <>
            <div className="flex flex-col gap-2.5 md:hidden">
                <div className="grid grid-cols-2 gap-2">
                    <PhoneTile
                        label="Resolved by Frost"
                        value={pct(agent.resolved_share)}
                        sub={agent.owned_tickets !== undefined ? `of ${agent.owned_tickets.toLocaleString()} tickets` : undefined}
                    />
                    <PhoneTile
                        label="First reply"
                        value={secs(agent.first_reply_secs.median)}
                        sub={target ? `Target: ${target % 60 === 0 ? `${target / 60} minutes` : secs(target)}` : undefined}
                    />
                    <PhoneTile
                        label="Reopened in 7 d"
                        value={pct(agent.reopen_rate)}
                        sub={agent.staff_reopen_rate !== undefined && agent.staff_reopen_rate !== null ? `Staff ${pct(agent.staff_reopen_rate)}` : undefined}
                    />
                    <PhoneTile
                        label="Per resolved"
                        value={usd(agent.cost_per_resolved)}
                        sub={sinceLaunch ? `${usd(totalCost)} since ${short(from)}` : `${usd(totalCost)} in this range`}
                    />
                </div>
                <Panel>
                    <div className="text-sm font-medium">Cost per day</div>
                    <div className="text-xs text-muted-foreground">Last {phoneCost.length} days</div>
                    <div className="mt-2">
                        <BarChart
                            label="Cost per day"
                            height={150}
                            money
                            tickCount={3}
                            endLabels
                            format={(value) => `$${Math.round(value)}`}
                            bars={phoneCost}
                        />
                    </div>
                </Panel>
                {agent.reconciliation && (
                    <Panel>
                        <div className="text-sm font-medium">Spend check</div>
                        <p className="mt-1 text-xs text-muted-foreground">{spendSummary(agent.reconciliation)}</p>
                        {agent.reconciliation.days.some((row) => row.differs) && (
                            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                                <TriangleAlert className="size-3 shrink-0" />
                                Some days differ. Open Stats on a computer to see which.
                            </p>
                        )}
                    </Panel>
                )}
            </div>
            <div className="hidden flex-col gap-4 md:flex">
                {versions.length > 1 && (
                    <>
                        <Notice
                            tone="info"
                            icon={<History />}
                            title={`This range covers prompt ${versions.slice(0, -1).map((row) => row.version).join(", ")} and ${versions[versions.length - 1].version}`}
                            action={
                                <Button
                                    variant="outline"
                                    size="xs"
                                    onClick={() => {
                                        setSplit("prompt");
                                        splitRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                                    }}
                                >
                                    Split by prompt
                                </Button>
                            }
                        >
                            {versions[versions.length - 1].version} went live on {short(versions[versions.length - 1].from)}. Split by prompt version to compare them.
                        </Notice>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                            {versions.map((row) => {
                                const end = lastDay(row.to);
                                const start = short(row.from);
                                return (
                                    <StatCard
                                        key={row.version}
                                        label={`Thumbs down, ${row.version}`}
                                        value={pct(row.thumbs_down_rate)}
                                        sub={start === end ? start : `${start} to ${end}`}
                                    />
                                );
                            })}
                        </div>
                    </>
                )}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    <StatCard
                        label="Resolved by Frost"
                        value={pct(agent.resolved_share)}
                        sub={agent.owned_tickets !== undefined ? `of ${agent.owned_tickets.toLocaleString()} tickets Frost owned` : "Of the tickets Frost owned"}
                    />
                    <StatCard
                        label="First reply time, median"
                        value={secs(agent.first_reply_secs.median)}
                        sub={target ? `Target: ${target % 60 === 0 ? `${target / 60} minutes` : secs(target)}` : undefined}
                    />
                    <StatCard
                        label="Reopened within 7 d"
                        value={pct(agent.reopen_rate)}
                        sub={agent.staff_reopen_rate !== undefined && agent.staff_reopen_rate !== null ? `Staff baseline ${pct(agent.staff_reopen_rate)}` : undefined}
                    />
                    <StatCard label="Thumbs down" value={pct(agent.thumbs_down_rate)} sub="Limit 10% per category" />
                    <StatCard label="Flagged" value={pct(agent.flag_rate)} sub="Limit 2% · no harmful" />
                    <StatCard
                        label="Per resolved ticket"
                        value={usd(agent.cost_per_resolved)}
                        sub={sinceLaunch ? `${usd(totalCost)} since ${short(from)}` : `${usd(totalCost)} in this range`}
                    />
                </div>

                <div className="grid items-start gap-4 lg:grid-cols-2">
                    <Panel>
                        <SectionHead title="Cost per day" right={<span className="text-xs text-muted-foreground">Reported by the agent process</span>} />
                        {agent.usage_stale && (
                            <p className="mt-1.5 flex items-start gap-1.5 text-xs text-muted-foreground">
                                <TriangleAlert className="mt-0.5 size-3 shrink-0 text-amber-700 dark:text-amber-400" />
                                {agent.usage_reported_at
                                    ? `No usage report from the agent since ${clockInline(agent.usage_reported_at)}. Cost today may be low.`
                                    : "No usage report from the agent yet. Cost today may be low."}
                            </p>
                        )}
                        <div className="mt-3">
                            <BarChart
                                label="Cost per day"
                                height={190}
                                money
                                format={(value) => `$${Math.round(value)}`}
                                reference={lastBudget ? { value: lastBudget, label: "Today's budget" } : undefined}
                                bars={costBars}
                            />
                        </div>
                    </Panel>
                    <Panel>
                        <SectionHead
                            title="Handoffs by reason"
                            right={
                                <span className="text-xs text-muted-foreground">
                                    {handoffs.toLocaleString()} {handoffs === 1 ? "handoff" : "handoffs"}
                                </span>
                            }
                        />
                        <div className="mt-3">
                            {agent.handoffs_by_reason.length ? (
                                <HBars
                                    columns="170px minmax(0,1fr) 48px"
                                    rows={agent.handoffs_by_reason.map((row) => ({ key: row.reason, label: HANDOFF_SHORT[row.reason] ?? handoffLabel(row.reason), value: row.count }))}
                                />
                            ) : (
                                <p className="text-sm text-muted-foreground">No handoffs in this range.</p>
                            )}
                        </div>
                        <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            <BookOpen className="size-3" />
                            {agent.kb_gaps.toLocaleString()} KB {agent.kb_gaps === 1 ? "gap" : "gaps"} this week ·
                            <Link to="/support/settings" search={{ tab: "knowledge" } as never} className="text-primary hover:underline">
                                Open Knowledge
                            </Link>
                        </p>
                    </Panel>
                </div>

                {agent.reconciliation && <SpendCheck check={agent.reconciliation} />}

                <div ref={splitRef}>
                    <Panel className="pb-2">
                        <SectionHead
                            title="Split"
                            right={
                                <SegTabs
                                    small
                                    label="Split by"
                                    value={split}
                                    onChange={setSplit}
                                    items={[
                                        { id: "arm", label: "Test arm and persona" },
                                        { id: "model", label: "Model" },
                                        { id: "prompt", label: "Prompt version" },
                                    ]}
                                />
                            }
                        />
                        <div className="mt-2 grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
                            <div className="-mx-4 overflow-x-auto lg:mr-0">
                                {splitRows?.length ? (
                                    <MiniTable
                                        numFrom={split === "arm" ? 2 : 1}
                                        heads={[
                                            split === "arm" ? "Arm" : split === "model" ? "Model" : "Prompt",
                                            ...(split === "arm" ? ["Persona"] : []),
                                            "Tickets",
                                            "Resolved",
                                            "Handed off",
                                            "First reply",
                                            "Reopened",
                                            "Thumbs down",
                                            "Flagged",
                                            "Per resolved",
                                        ]}
                                        rows={splitRows.map((row) => [
                                            row.label,
                                            ...(split === "arm" ? [row.persona ?? "–"] : []),
                                            row.tickets.toLocaleString(),
                                            pct(row.resolved_share, 0),
                                            pct(row.handoff_share, 0),
                                            secs(row.first_reply_median_secs),
                                            pct(row.reopen_rate),
                                            pct(row.thumbs_down_rate),
                                            pct(row.flag_rate),
                                            usd(row.cost_per_resolved),
                                        ])}
                                    />
                                ) : (
                                    <p className="px-4 py-2 text-sm text-muted-foreground">No split for this range.</p>
                                )}
                            </div>
                            <div className="-mx-4 lg:-my-2 lg:ml-0 lg:border-l lg:py-2 lg:pl-1">
                                {models.length ? (
                                    <MiniTable
                                        numFrom={2}
                                        heads={["Model", "Volume", "Resolved", "Per turn"]}
                                        rows={models.map((row) => [
                                            row.model,
                                            row.log_reads !== undefined && row.log_reads !== null
                                                ? `${row.log_reads.toLocaleString()} log reads`
                                                : `${(row.turns ?? 0).toLocaleString()} turns`,
                                            row.resolved_share === null ? "Reads only" : pct(row.resolved_share, 0),
                                            usd(row.cost_per_turn),
                                        ])}
                                    />
                                ) : (
                                    <p className="px-4 py-2 text-sm text-muted-foreground">No model data for this range.</p>
                                )}
                            </div>
                        </div>
                    </Panel>
                </div>
            </div>
        </>
    );
}
