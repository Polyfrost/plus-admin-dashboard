import type { UseQueryResult } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Download } from "lucide-react";
import { apiFetch } from "@/lib/session";
import { Button } from "@/components/ui/button";
import {
    formatBytes,
    formatDateTime,
    formatDayLabel,
    formatNumber,
    type PerfAfkResponse,
    type PerfDailyResponse,
    type PerfProfile,
    type PerfResponse,
} from "@/lib/analytics";
import { rangeLabel } from "@/lib/analytics-range";
import {
    ChartCard,
    LineChart,
    SERIES_COLORS,
    ExportScopeProvider,
    Section,
    type ChartSeries,
} from "@/components/viz";
import { SectionBody, seriesTable } from "@/components/analytics/shared";

const formatFps = (value: number) => value.toFixed(0);
const formatRatio = (ratio: number) => `${((ratio - 1) * 100).toFixed(1)}%`;

export function PerfSection({
    env,
    daily,
    regressions,
    profiles,
    afk,
}: {
    env: string;
    daily: UseQueryResult<PerfDailyResponse>;
    regressions: UseQueryResult<PerfResponse>;
    profiles: UseQueryResult<PerfProfile[]>;
    afk: UseQueryResult<PerfAfkResponse>;
}) {
    return (
        <Section
            id="performance"
            title="Performance"
            description="In-world FPS reported by PolyPlus every five minutes of play. Each player counts once per day (their own median), then the median across players is taken. Vsync and capped-FPS reports are left out."
        >
            <div className="flex flex-col gap-4">
                <SectionBody query={daily} what="daily FPS">
                    {(data, dimmed) => <DailyCharts data={data} dimmed={dimmed} />}
                </SectionBody>
                <SectionBody query={regressions} what="FPS regressions">
                    {(data, dimmed) => (
                        <RegressionTable data={data} dimmed={dimmed} />
                    )}
                </SectionBody>
                <SectionBody query={profiles} what="spark profiles">
                    {(data, dimmed) => (
                        <ProfileTable env={env} data={data} dimmed={dimmed} />
                    )}
                </SectionBody>
                <SectionBody query={afk} what="AFK profiler diagnostics">
                    {(data, dimmed) => <AfkTable data={data} dimmed={dimmed} />}
                </SectionBody>
            </div>
        </Section>
    );
}

function DailyCharts({
    data,
    dimmed,
}: {
    data: PerfDailyResponse;
    dimmed: boolean;
}) {
    const dayKeys = [...new Set(data.days.map((row) => row.day))].sort();
    const labels = dayKeys.map(formatDayLabel);
    const index = new Map(dayKeys.map((day, i) => [day, i]));

    const players = new Map<string, number>();
    for (const row of data.days) {
        players.set(
            row.minecraft_version,
            (players.get(row.minecraft_version) ?? 0) + row.players,
        );
    }
    const versions = [...players.keys()]
        .filter((version) => version !== data.all_versions)
        .sort((a, b) => players.get(b)! - players.get(a)!);

    const values = (
        version: string,
        pick: (row: PerfDailyResponse["days"][number]) => number,
    ) => {
        const out: (number | null)[] = dayKeys.map(() => null);
        for (const row of data.days) {
            if (row.minecraft_version === version) out[index.get(row.day)!] = pick(row);
        }
        return out;
    };

    const byVersion: ChartSeries[] = [data.all_versions, ...versions].map(
        (version, i) => ({
            key: version,
            name: version === data.all_versions ? "All versions" : version,
            color: SERIES_COLORS[i % SERIES_COLORS.length],
            values: values(version, (row) => row.median_fps),
        }),
    );
    const charted = byVersion.slice(0, SERIES_COLORS.length);
    const hidden = byVersion.length - charted.length;
    const lows: ChartSeries[] = [
        {
            key: "median",
            name: "Median",
            color: SERIES_COLORS[0],
            values: values(data.all_versions, (row) => row.median_fps),
        },
        {
            key: "low1",
            name: "1% low",
            color: SERIES_COLORS[1],
            values: values(data.all_versions, (row) => row.low1_fps),
        },
        {
            key: "low01",
            name: "0.1% low",
            color: SERIES_COLORS[2],
            values: values(data.all_versions, (row) => row.low01_fps),
        },
    ];
    const reporting: ChartSeries[] = [
        {
            key: "players",
            name: "Players",
            color: SERIES_COLORS[0],
            values: values(data.all_versions, (row) => row.players),
        },
    ];

    const releaseNames = new Map<string, string[]>();
    for (const release of data.releases) {
        if (!index.has(release.day)) continue;
        const label = formatDayLabel(release.day);
        releaseNames.set(label, [
            ...(releaseNames.get(label) ?? []),
            release.client_version,
        ]);
    }
    const markers = [...releaseNames].map(([label, names]) => ({
        label,
        name: names.join(", "),
    }));

    return (
        <div className={`flex flex-col gap-4 ${dimmed ? "opacity-50" : ""}`}>
            <ChartCard
                title="Median FPS by Minecraft version"
                subtitle={`Dashed lines mark the first day each PolyPlus version was reported${hidden > 0 ? ` · ${hidden} quieter versions only in table` : ""} · ${rangeLabel(data.start, data.end)}`}
                table={seriesTable("Day", labels, byVersion, formatFps)}
            >
                <LineChart
                    labels={labels}
                    series={charted}
                    markers={markers}
                    height={300}
                    formatValue={formatFps}
                />
            </ChartCard>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <ChartCard
                    title="Median and lows"
                    subtitle="All versions"
                    table={seriesTable("Day", labels, lows, formatFps)}
                >
                    <LineChart
                        labels={labels}
                        series={lows}
                        markers={markers}
                        formatValue={formatFps}
                    />
                </ChartCard>
                <ChartCard
                    title="Reporting players"
                    subtitle="All versions"
                    table={seriesTable("Day", labels, reporting)}
                >
                    <LineChart labels={labels} series={reporting} area />
                </ChartCard>
            </div>
        </div>
    );
}

function RegressionTable({
    data,
    dimmed,
}: {
    data: PerfResponse;
    dimmed: boolean;
}) {
    return (
        <ExportScopeProvider scope="last-30-days">
            <ChartCard
                className={dimmed ? "opacity-50" : ""}
                title="Detected regressions"
                subtitle="Mod changes after which the same players on the same setup did worse than players who changed nothing. Changes that ship together are grouped into one row (listed after +). Adjusted is the ratio after removing the change seen in those unchanged players. Solo counts players whose only changes were in that group. Based on the 30 days of reports before Updated and rechecked hourly; a row drops off within two hours once the regression no longer shows, independent of the range."
                tableMaxHeight="28rem"
                table={{
                    columns: [
                        "Mod",
                        "Kind",
                        "Change",
                        "Minecraft",
                        "Metric",
                        "Pairs",
                        "FPS change",
                        "Adjusted",
                        "Solo pairs",
                        "Solo change",
                        "Updated",
                    ],
                    rows: [...data.regressions]
                        .sort((a, b) => +(a.kind !== "update") - +(b.kind !== "update"))
                        .map((row) => {
                            const dim = (cell: ReactNode) =>
                                row.kind === "update" ? (
                                    cell
                                ) : (
                                    <span className="opacity-60">{cell}</span>
                                );
                            return [
                                <span>
                                    {dim(row.mod_id)}
                                    {row.bundle.length > 0 && (
                                        <span className="text-xs opacity-60">
                                            {" + "}
                                            {row.bundle.join(", ")}
                                        </span>
                                    )}
                                </span>,
                                dim(row.kind),
                                dim(`${row.from_version} → ${row.to_version}`),
                                dim(`${row.minecraft_version} ${row.loader}`),
                                dim(row.metric),
                                dim(formatNumber(row.pairs)),
                                dim(formatRatio(row.ratio)),
                                dim(
                                    row.adjusted_ratio === null
                                        ? "—"
                                        : formatRatio(row.adjusted_ratio),
                                ),
                                dim(formatNumber(row.solo_pairs)),
                                dim(
                                    row.solo_ratio === null
                                        ? "—"
                                        : formatRatio(row.solo_ratio),
                                ),
                                dim(formatDateTime(row.updated_at)),
                            ];
                        }),
                }}
            />
        </ExportScopeProvider>
    );
}

function AfkTable({
    data,
    dimmed,
}: {
    data: PerfAfkResponse;
    dimmed: boolean;
}) {
    const rows = Object.entries(data.totals)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, total]) => [
            key,
            key === "max_idle_seconds"
                ? `${formatNumber(Math.round(total / data.reports))} s avg`
                : formatNumber(total),
        ]);
    return (
        <ExportScopeProvider scope="last-14-days">
            <ChartCard
                className={dimmed ? "opacity-50" : ""}
                title="AFK profiler"
                subtitle={`Counters summed over the ${formatNumber(data.reports)} reports from the last 14 days that carried AFK data. Max idle is the average per report.`}
                tableMaxHeight="28rem"
                table={{
                    columns: ["Counter", "Total"],
                    rows: data.reports === 0 ? [["No AFK data reported", "—"]] : rows,
                }}
            />
        </ExportScopeProvider>
    );
}

function ProfileTable({
    env,
    data,
    dimmed,
}: {
    env: string;
    data: PerfProfile[];
    dimmed: boolean;
}) {
    return (
        <ExportScopeProvider scope="latest-50">
            <div className={`flex flex-col gap-2 ${dimmed ? "opacity-50" : ""}`}>
                <ChartCard
                    title="Spark profiles"
                    subtitle="Latest 50 uploads, newest first."
                    tableMaxHeight="28rem"
                    table={{
                        columns: [
                            "Uploaded",
                            "Minecraft",
                            "PolyPlus",
                            "Loader",
                            "Pack",
                            "Size",
                            "",
                        ],
                        rows: data.map((row) => [
                            formatDateTime(row.created_at),
                            row.minecraft_version,
                            row.client_version,
                            row.loader,
                            <span className="font-mono">{row.pack_hash.slice(0, 8)}</span>,
                            formatBytes(row.size_bytes),
                            <ProfileDownload
                                key={row.id}
                                env={env}
                                profile={row}
                                stale={dimmed}
                            />,
                        ]),
                    }}
                />
                <p className="px-1 text-xs text-muted-foreground">
                    Open downloaded files at{" "}
                    <a
                        href="https://spark.lucko.me"
                        target="_blank"
                        rel="noreferrer"
                        className="underline hover:text-foreground"
                    >
                        spark.lucko.me
                    </a>{" "}
                    by dragging them onto the page.
                </p>
            </div>
        </ExportScopeProvider>
    );
}

function profileFilename(profile: PerfProfile): string {
    const name = [
        profile.created_at.slice(0, 19),
        profile.minecraft_version,
        profile.loader,
        profile.id.slice(-8),
    ].join("_");
    return `${name.replace(/[^\w.-]+/g, "-")}.sparkprofile`;
}

function ProfileDownload({
    env,
    profile,
    stale,
}: {
    env: string;
    profile: PerfProfile;
    stale: boolean;
}) {
    const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

    const download = async () => {
        setState("busy");
        try {
            const res = await apiFetch(
                { env },
                `/v1/analytics/perf/profiles/${encodeURIComponent(profile.id)}`,
            );
            if (!res.ok) throw new Error(String(res.status));
            const url = URL.createObjectURL(await res.blob());
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = profileFilename(profile);
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 0);
            setState("idle");
        } catch {
            setState("failed");
        }
    };

    return (
        <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={download}
            disabled={stale || state === "busy"}
            aria-label={`${state === "failed" ? "Retry" : "Download"} profile ${profile.id.slice(-8)}`}
            className={state === "failed" ? "text-destructive" : undefined}
        >
            <Download />
            {state === "failed" ? "Retry" : "Download"}
        </Button>
    );
}
