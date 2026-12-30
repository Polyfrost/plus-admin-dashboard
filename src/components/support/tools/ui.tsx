import type { ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type Tone = "gray" | "green" | "amber" | "red" | "blue" | "violet" | "outline";

const BADGE_TONES: Record<Tone, string> = {
    gray: "bg-muted text-muted-foreground",
    green: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    red: "bg-destructive/15 text-destructive",
    blue: "bg-primary/15 text-primary",
    violet: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    outline: "border-border text-foreground",
};

export function Badge({
    tone = "gray",
    sq,
    icon,
    children,
    className,
    title,
}: {
    tone?: Tone;
    sq?: boolean;
    icon?: ReactNode;
    children: ReactNode;
    className?: string;
    title?: string;
}) {
    return (
        <span
            title={title}
            className={cn(
                "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-transparent px-2 text-xs leading-none font-medium whitespace-nowrap [&>svg]:size-3 [&>svg]:shrink-0",
                sq && "rounded-md px-1.5",
                BADGE_TONES[tone],
                className,
            )}
        >
            {icon}
            {children}
        </span>
    );
}

export function ActionChip({ icon, children, className }: { icon?: ReactNode; children: ReactNode; className?: string }) {
    return (
        <span
            className={cn(
                "inline-flex h-[22px] shrink-0 items-center gap-[5px] rounded-md border px-2 text-xs whitespace-nowrap text-foreground [&>svg]:size-3 [&>svg]:shrink-0 [&>svg]:text-muted-foreground",
                className,
            )}
        >
            {icon}
            {children}
        </span>
    );
}

export function Code({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <code className={cn("rounded-[4px] bg-muted px-[5px] font-mono text-xs leading-[18px] whitespace-nowrap text-foreground", className)}>
            {children}
        </code>
    );
}

export function Track({ value, tone, className }: { value: number; tone?: "amber" | "red" | "green"; className?: string }) {
    return (
        <span className={cn("relative block h-2 overflow-hidden rounded-[4px] bg-muted", className)} aria-hidden>
            <span
                className={cn(
                    "block h-full rounded-[4px]",
                    tone === "amber" ? "bg-amber-400" : tone === "red" ? "bg-destructive" : tone === "green" ? "bg-emerald-400" : "bg-primary",
                )}
                style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
            />
        </span>
    );
}

export function RatioBar({
    part,
    whole,
    countWidth,
    tone,
}: {
    part: number;
    whole: number;
    countWidth: number;
    tone?: "amber";
}) {
    const value = whole > 0 ? Math.round((part / whole) * 100) : 0;
    return (
        <span className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-xs tabular-nums" style={{ width: countWidth }}>
                {part.toLocaleString()} of {whole.toLocaleString()}
            </span>
            <span className="flex min-w-0 items-center gap-2">
                <Track value={value} tone={tone} className="w-10 shrink-0" />
                <span className="w-[34px] shrink-0 text-right text-xs tabular-nums">{value}%</span>
            </span>
        </span>
    );
}

export function StaffAvatar({ name, className }: { name: string; className?: string }) {
    return (
        <span
            aria-hidden
            className={cn(
                "grid size-5 shrink-0 place-items-center rounded-[4px] bg-muted text-[10px] font-semibold uppercase",
                className,
            )}
        >
            {name.slice(0, 2)}
        </span>
    );
}

export function StaffName({ name }: { name: string }) {
    return (
        <span className="inline-flex min-w-0 items-center gap-1.5">
            <StaffAvatar name={name} />
            <span className="truncate">{name}</span>
        </span>
    );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cn("min-w-0 rounded-xl bg-card p-4 ring-1 ring-border", className)}>{children}</div>;
}

export function SectionHead({ icon, title, right }: { icon?: ReactNode; title: ReactNode; right?: ReactNode }) {
    return (
        <div className="flex items-center gap-2 text-[15px] leading-[22px] font-semibold [&>svg]:size-4 [&>svg]:shrink-0">
            {icon}
            <span>{title}</span>
            {right && <span className="ml-auto flex items-center gap-1.5 font-normal">{right}</span>}
        </div>
    );
}

export function StatCard({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
    return (
        <Panel className={cn("flex flex-col gap-0.5", className)}>
            <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">{label}</span>
            <span className="text-2xl leading-8 font-semibold tracking-[-0.02em] tabular-nums">{value}</span>
            {sub && <span className="flex items-center gap-1.5 text-xs leading-4 text-muted-foreground">{sub}</span>}
        </Panel>
    );
}

export function SegTabs<T extends string>({
    items,
    value,
    onChange,
    label,
    small,
}: {
    items: { id: T; label: string; count?: number }[];
    value: T;
    onChange: (next: T) => void;
    label: string;
    small?: boolean;
}) {
    return (
        <div
            role="tablist"
            aria-label={label}
            className={cn("inline-flex shrink-0 items-center rounded-lg bg-muted p-[3px] text-muted-foreground", small ? "h-7" : "h-8")}
        >
            {items.map((item) => {
                const on = item.id === value;
                return (
                    <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => onChange(item.id)}
                        className={cn(
                            "inline-flex h-full items-center gap-1.5 rounded-md border border-transparent px-2.5 font-medium whitespace-nowrap transition-colors",
                            small ? "text-xs" : "text-sm",
                            on ? "border-input bg-background text-foreground shadow-sm dark:bg-input/30 dark:shadow-none" : "hover:text-foreground",
                        )}
                    >
                        {item.label}
                        {item.count !== undefined && (
                            <span className={cn("text-xs tabular-nums", on ? "text-foreground" : "text-muted-foreground")}>{item.count}</span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

export function LineTabs<T extends string>({
    items,
    value,
    onChange,
    label,
}: {
    items: { id: T; label: string }[];
    value: T;
    onChange: (next: T) => void;
    label: string;
}) {
    return (
        <div role="tablist" aria-label={label} className="flex shrink-0 gap-1 border-b">
            {items.map((item) => {
                const on = item.id === value;
                return (
                    <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => onChange(item.id)}
                        className={cn(
                            "-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
                            on ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {item.label}
                    </button>
                );
            })}
        </div>
    );
}

export function Notice({
    tone,
    icon,
    title,
    children,
    action,
    className,
}: {
    tone?: "warn" | "info" | "dest";
    icon: ReactNode;
    title: ReactNode;
    children?: ReactNode;
    action?: ReactNode;
    className?: string;
}) {
    return (
        <div
            role={tone === "dest" ? "alert" : undefined}
            className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 rounded-lg border bg-card px-2.5 py-2 text-sm",
                tone === "warn" && "border-amber-500/35 bg-[color-mix(in_oklab,var(--color-amber-500)_8%,var(--card))]",
                tone === "dest" && "text-destructive",
                "[&>svg]:mt-0.5 [&>svg]:size-4",
                tone === "warn" && "[&>svg]:text-amber-700 dark:[&>svg]:text-amber-400",
                tone === "info" && "[&>svg]:text-primary",
                className,
            )}
        >
            {icon}
            <div className="font-medium">{title}</div>
            {action ? <div className="row-span-2 flex items-center gap-1.5 self-center">{action}</div> : <span />}
            {children && <div className={cn("col-start-2 text-[13px]", tone === "dest" ? "text-destructive/90" : "text-muted-foreground")}>{children}</div>}
        </div>
    );
}

export function EmptyBlock({
    icon,
    title,
    description,
    action,
    dashed,
    className,
}: {
    icon: ReactNode;
    title: ReactNode;
    description?: ReactNode;
    action?: ReactNode;
    dashed?: boolean;
    className?: string;
}) {
    return (
        <div
            className={cn(
                "flex min-w-0 flex-1 flex-col items-center justify-center gap-4 p-6 text-center",
                dashed && "rounded-xl border border-dashed",
                className,
            )}
        >
            <div className="flex flex-col items-center gap-2">
                <span className="grid size-8 place-items-center rounded-lg bg-muted [&>svg]:size-4">{icon}</span>
                <div>
                    <div className="text-sm font-medium tracking-[-0.01em]">{title}</div>
                    {description && <div className="mt-1 max-w-[360px] text-sm text-muted-foreground">{description}</div>}
                </div>
            </div>
            {action && <div className="flex justify-center">{action}</div>}
        </div>
    );
}

export function Radio({ on }: { on: boolean }) {
    return (
        <span
            aria-hidden
            className={cn(
                "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border bg-input/30",
                on ? "border-primary" : "border-input",
            )}
        >
            {on && <span className="size-2 rounded-full bg-primary" />}
        </span>
    );
}

export function OptionCard({
    selected,
    disabled,
    onSelect,
    title,
    text,
    className,
}: {
    selected: boolean;
    disabled?: boolean;
    onSelect?: () => void;
    title: ReactNode;
    text: ReactNode;
    className?: string;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={selected}
            aria-disabled={disabled || undefined}
            onClick={() => !disabled && onSelect?.()}
            className={cn(
                "flex items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-left text-[13px] leading-[18px] transition-colors",
                selected ? "border-primary bg-primary/[0.07]" : !disabled && "hover:bg-muted/40",
                disabled && "cursor-not-allowed opacity-55",
                className,
            )}
        >
            <Radio on={selected} />
            <span className="flex min-w-0 flex-col">
                <span className="flex items-center gap-1.5 text-sm leading-5 font-medium">{title}</span>
                <span className="text-xs leading-4 text-muted-foreground">{text}</span>
            </span>
        </button>
    );
}

export function HBars({
    rows,
    columns = "150px minmax(0,1fr) 64px",
    max,
}: {
    rows: { key: string; label: ReactNode; value: number; text?: ReactNode; tone?: "amber" }[];
    columns?: string;
    max?: number;
}) {
    const top = max ?? Math.max(1, ...rows.map((row) => row.value));
    return (
        <div className="grid items-center gap-x-2.5 gap-y-1 text-[13px] leading-[18px]" style={{ gridTemplateColumns: columns }}>
            {rows.map((row) => (
                <div key={row.key} className="contents">
                    <span className="truncate">{row.label}</span>
                    <Track value={(row.value / top) * 100} tone={row.tone} />
                    <span className="text-right text-muted-foreground tabular-nums">
                        {row.text ?? <b className="font-medium text-foreground">{row.value.toLocaleString("en-US")}</b>}
                    </span>
                </div>
            ))}
        </div>
    );
}

export function MiniTable({
    heads,
    rows,
    numFrom = 99,
    className,
    rowClassName,
}: {
    heads: ReactNode[];
    rows: ReactNode[][];
    numFrom?: number;
    className?: string;
    rowClassName?: (index: number) => string | undefined;
}) {
    const cell = (index: number) =>
        cn(
            "border-b px-2 first:pl-3.5 last:pr-3.5 whitespace-nowrap",
            index >= numFrom && "text-right tabular-nums",
        );
    return (
        <table className={cn("w-full border-collapse text-[13px]", className)}>
            <thead>
                <tr>
                    {heads.map((head, index) => (
                        <th key={index} className={cn(cell(index), "h-8 text-left text-xs font-medium text-muted-foreground", index >= numFrom && "text-right")}>
                            {head}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {rows.map((row, rowIndex) => (
                    <tr key={rowIndex} className={cn("[&:last-child>td]:border-b-0", rowClassName?.(rowIndex))}>
                        {row.map((value, index) => (
                            <td key={index} className={cn(cell(index), "py-1.5 align-middle")}>
                                {value}
                            </td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

export interface FilterOption {
    value: string;
    label: string;
}

export function FilterChip({
    label,
    value,
    options,
    onChange,
    multiple,
}: {
    label: string;
    value: string[];
    options: FilterOption[];
    onChange: (next: string[]) => void;
    multiple?: boolean;
}) {
    const names = new Map(options.map((option) => [option.value, option.label]));
    const menu = (
        <DropdownMenuContent align="start" className="max-h-80 min-w-44 overflow-y-auto">
            <DropdownMenuLabel>{label}</DropdownMenuLabel>
            {multiple
                ? options.map((option) => (
                      <DropdownMenuCheckboxItem
                          key={option.value}
                          checked={value.includes(option.value)}
                          onSelect={(event) => event.preventDefault()}
                          onCheckedChange={(on) =>
                              onChange(on ? [...value, option.value] : value.filter((item) => item !== option.value))
                          }
                      >
                          {option.label}
                      </DropdownMenuCheckboxItem>
                  ))
                : options.map((option) => (
                      <DropdownMenuItem key={option.value} onSelect={() => onChange([option.value])}>
                          {option.label}
                      </DropdownMenuItem>
                  ))}
            {value.length > 0 && (
                <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => onChange([])}>Clear</DropdownMenuItem>
                </>
            )}
        </DropdownMenuContent>
    );
    const base =
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-input text-[13px] font-medium whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0";
    if (value.length === 0) {
        return (
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <button type="button" className={cn(base, "border-dashed px-2.5 text-muted-foreground hover:text-foreground")}>
                        <Plus />
                        {label}
                    </button>
                </DropdownMenuTrigger>
                {menu}
            </DropdownMenu>
        );
    }
    return (
        <DropdownMenu>
            <span className={cn(base, "text-foreground dark:bg-input/30")}>
                <button
                    type="button"
                    aria-label={`Clear ${label.toLowerCase()} filter`}
                    className="flex h-full items-center pl-2.5 text-foreground"
                    onClick={() => onChange([])}
                >
                    <X />
                </button>
                <DropdownMenuTrigger asChild>
                    <button type="button" className="flex h-full min-w-0 items-center gap-1.5 pr-2.5">
                        <span>{label}</span>
                        <span className="max-w-48 truncate border-l pl-1.5 font-normal">
                            {value.map((item) => names.get(item) ?? item).join(", ")}
                        </span>
                    </button>
                </DropdownMenuTrigger>
            </span>
            {menu}
        </DropdownMenu>
    );
}

export const tableHead = "h-10 border-b px-2 text-left text-[13px] font-medium whitespace-nowrap text-foreground first:pl-4 last:pr-4";
export const tableCell = "border-b px-2 py-1.5 align-middle whitespace-nowrap first:pl-4 last:pr-4";

export function Sparkline({ values, width = 120, height = 28, label }: { values: number[]; width?: number; height?: number; label?: string }) {
    if (values.length < 2) return null;
    const max = Math.max(...values) || 1;
    const points = values
        .map((value, index) => `${((index / (values.length - 1)) * width).toFixed(1)},${(height - 2 - (value / max) * (height - 4)).toFixed(1)}`)
        .join(" ");
    return (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block" role="img" aria-label={label}>
            <polygon points={`0,${height} ${points} ${width},${height}`} className="fill-primary/15" />
            <polyline points={points} fill="none" className="stroke-primary" strokeWidth={1.5} strokeLinejoin="round" />
        </svg>
    );
}

export function PickBox({
    value,
    options,
    onChange,
    disabled,
    mono,
    label,
    placeholder = "Add…",
}: {
    value: string[];
    options: FilterOption[];
    onChange: (next: string[]) => void;
    disabled?: boolean;
    mono?: boolean;
    label: string;
    placeholder?: string;
}) {
    const names = new Map(options.map((option) => [option.value, option.label]));
    const left = options.filter((option) => !value.includes(option.value));
    return (
        <div role="group" aria-label={label} className={cn("flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg border border-input px-2 py-1.5 dark:bg-input/30", disabled && "opacity-60")}>
            {value.map((item) => (
                <span key={item} className={cn("inline-flex h-[22px] items-center gap-1 rounded-md bg-muted pr-1.5 pl-2 text-xs", mono && "font-mono")}>
                    {names.get(item) ?? item}
                    {!disabled && (
                        <button
                            type="button"
                            aria-label={`Remove ${names.get(item) ?? item}`}
                            className="rounded-sm text-muted-foreground hover:text-foreground"
                            onClick={() => onChange(value.filter((other) => other !== item))}
                        >
                            <X className="size-3" />
                        </button>
                    )}
                </span>
            ))}
            {!disabled && left.length > 0 && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button type="button" className="inline-flex h-[22px] items-center text-xs text-muted-foreground hover:text-foreground">
                            {value.length === 0 && placeholder !== "Add…" ? placeholder : "Add…"}
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
                        {left.map((option) => (
                            <DropdownMenuItem key={option.value} onSelect={() => onChange([...value, option.value])}>
                                {option.label}
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </div>
    );
}
