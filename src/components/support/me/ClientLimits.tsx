import type { ReactNode } from "react";
import { CLIENT_AREAS, type ClientArea, type ClientLimits } from "@/lib/support/oauth";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Tag } from "@/components/support/shared";

function OptionCard({ on, control, title, children, extra }: { on: boolean; control: ReactNode; title: ReactNode; children: ReactNode; extra?: ReactNode }) {
    return (
        <div className={cn("flex flex-col rounded-lg border p-3", on && "border-primary bg-primary/[0.07]")}>
            <label className="flex cursor-pointer items-start gap-2.5">
                {control}
                <span className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-1.5 text-sm font-medium">{title}</span>
                    <span className="text-xs text-muted-foreground">{children}</span>
                </span>
            </label>
            {extra && <div className="pl-[26px]">{extra}</div>}
        </div>
    );
}

export function LimitOptions({
    value,
    onChange,
    name,
    columns = 3,
}: {
    value: ClientLimits | null;
    onChange: (next: ClientLimits | null) => void;
    name: string;
    columns?: number;
}) {
    const everything = value === null;
    const readOnly = !!value?.read_only;
    const areas = value?.areas ?? null;
    const set = (next: ClientLimits) => onChange(!next.read_only && next.areas === null ? null : next);
    const toggleArea = (id: ClientArea, on: boolean) => {
        const current = areas ?? [];
        set({ read_only: readOnly, areas: on ? [...current, id] : current.filter((area) => area !== id) });
    };

    return (
        <div className="flex flex-col gap-2">
            <OptionCard
                on={everything}
                control={
                    <>
                        <input type="radio" name={name} checked={everything} onChange={() => onChange(null)} className="peer sr-only" />
                        <span
                            aria-hidden
                            className={cn(
                                "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border border-input bg-input/30 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
                                everything && "border-primary",
                            )}
                        >
                            {everything && <span className="size-2 rounded-full bg-primary" />}
                        </span>
                    </>
                }
                title={
                    <>
                        Everything you can do
                        <Tag tone="gray" square>
                            Default
                        </Tag>
                    </>
                }
            >
                Every tool your roles allow.
            </OptionCard>
            <OptionCard
                on={readOnly}
                control={<Checkbox className="mt-0.5" checked={readOnly} onCheckedChange={(next) => set({ read_only: next === true, areas })} />}
                title="Read only"
            >
                Only tools that look things up. Nothing it calls can change anything.
            </OptionCard>
            <OptionCard
                on={areas !== null}
                control={
                    <Checkbox
                        className="mt-0.5"
                        checked={areas !== null}
                        onCheckedChange={(next) => set({ read_only: readOnly, areas: next === true ? [] : null })}
                    />
                }
                title="Only these areas"
                extra={
                    areas !== null && (
                        <div className="mt-2.5 grid gap-x-3 gap-y-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                            {CLIENT_AREAS.map((area) => (
                                <label key={area.id} className="flex cursor-pointer items-center gap-2 text-sm">
                                    <Checkbox checked={areas.includes(area.id)} onCheckedChange={(next) => toggleArea(area.id, next === true)} />
                                    {area.label}
                                </label>
                            ))}
                        </div>
                    )
                }
            >
                Tools outside the areas you tick aren't listed.
            </OptionCard>
            {areas !== null && areas.length === 0 && <span className="text-xs text-destructive">Tick at least one area.</span>}
            <span className="text-xs text-muted-foreground">Read only and areas can be used together. Your roles still apply on top.</span>
        </div>
    );
}
