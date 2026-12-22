import { useMemo, useState } from "react";
import { countryName } from "@/lib/analytics";
import type { CountryValue } from "@/lib/country-metrics";
import { ColorScale, heatFill } from "@/components/viz";
// Natural Earth 1:50m outlines, simplified; places too small to see are dots.
import outlines from "@/lib/world-map.json";

const OUTLINES = Object.entries(outlines);

export function WorldMap({
    label,
    values,
    format,
    totals,
    selected,
    onSelect,
}: {
    label: string;
    values: CountryValue[];
    format: (value: number) => string;
    /** Totals are dominated by a few countries, so they get a square-root scale. */
    totals: boolean;
    selected?: string;
    onSelect: (code: string) => void;
}) {
    const [hover, setHover] = useState<{ code: string; x: number; y: number; width: number }>();
    const byCode = useMemo(() => new Map(values.map((one) => [one.code, one])), [values]);
    const max = Math.max(
        0,
        ...values.map((one) => (one.code && !one.thin ? (one.value ?? 0) : 0)),
    );

    const shapes = useMemo(
        () =>
            OUTLINES.map(([code, d]) => {
                const one = byCode.get(code);
                const share = one && !one.thin && max > 0 ? (one.value ?? 0) / max : 0;
                return (
                    <path
                        key={code}
                        d={d}
                        data-code={code}
                        fill={heatFill(totals ? Math.sqrt(share) : share)}
                        className="hover:opacity-75"
                    />
                );
            }),
        [byCode, max, totals],
    );

    const hovered = hover && byCode.get(hover.code);
    const outline = OUTLINES.find(([code]) => code === selected)?.[1];

    return (
        <div>
            <div className="relative">
                <svg
                    viewBox="0 0 960 427"
                    role="img"
                    aria-label={`World map of ${label.toLowerCase()} by country`}
                    className="h-auto w-full"
                    stroke="var(--card)"
                    strokeWidth={0.5}
                    onPointerMove={(event) => {
                        const code = (event.target as SVGElement).dataset.code;
                        const box = event.currentTarget.getBoundingClientRect();
                        setHover(
                            code
                                ? {
                                      code,
                                      x: event.clientX - box.left,
                                      y: event.clientY - box.top,
                                      width: box.width,
                                  }
                                : undefined,
                        );
                    }}
                    onPointerLeave={() => setHover(undefined)}
                    onClick={(event) => {
                        const code = (event.target as SVGElement).dataset.code;
                        if (code) onSelect(code);
                    }}
                >
                    {shapes}
                    {outline && (
                        <path
                            d={outline}
                            fill="none"
                            stroke="var(--foreground)"
                            strokeWidth={1}
                            pointerEvents="none"
                        />
                    )}
                </svg>
                {hover && (
                    <div
                        className="pointer-events-none absolute z-10 rounded-lg border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap text-popover-foreground"
                        style={{
                            top: hover.y + 14,
                            ...(hover.x > hover.width / 2
                                ? { right: hover.width - hover.x + 10 }
                                : { left: hover.x + 10 }),
                        }}
                    >
                        <div className="font-medium">{countryName(hover.code)}</div>
                        <div className="tabular-nums">
                            {hovered?.value == null ? "No data" : format(hovered.value)}
                        </div>
                        {hovered?.note && (
                            <div className="text-muted-foreground">
                                {hovered.note}
                                {hovered.thin && ", too few to colour"}
                            </div>
                        )}
                    </div>
                )}
            </div>
            <ColorScale
                label={label}
                middle={totals ? format(max / 4) : undefined}
                max={format(max)}
            />
        </div>
    );
}
