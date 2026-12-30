import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { MODE_LABELS } from "@/lib/support/copy";
import type { AgentMode } from "@/lib/support/types";

export const MODE_ORDER: AgentMode[] = ["off", "shadow", "draft", "send"];

export function stricter(a: AgentMode, b: AgentMode): AgentMode {
    return MODE_ORDER[Math.min(MODE_ORDER.indexOf(a), MODE_ORDER.indexOf(b))];
}

export function Card({ children, className, setting }: { children: ReactNode; className?: string; setting?: string }) {
    return (
        <section data-setting={setting} className={cn("min-w-0 rounded-[12px] bg-card p-4 text-card-foreground ring-1 ring-border", className)}>
            {children}
        </section>
    );
}

export function Head({ icon, title, right }: { icon?: ReactNode; title: ReactNode; right?: ReactNode }) {
    return (
        <div className="flex items-center gap-2 text-[15px] leading-[22px] font-semibold [&>svg]:size-4 [&>svg]:shrink-0">
            {icon}
            <span>{title}</span>
            {right && <span className="ml-auto flex items-center gap-1.5 font-normal">{right}</span>}
        </div>
    );
}

export type PillTone = "gray" | "green" | "amber" | "red" | "blue" | "violet" | "outline";

const PILL_TONES: Record<PillTone, string> = {
    gray: "bg-muted text-muted-foreground",
    green: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    red: "bg-destructive/15 text-destructive",
    blue: "bg-primary/15 text-primary",
    violet: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    outline: "border-border text-foreground",
};

export function Pill({
    tone = "gray",
    square,
    dot,
    icon,
    children,
    className,
}: {
    tone?: PillTone;
    square?: boolean;
    dot?: boolean;
    icon?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <span
            className={cn(
                "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-transparent px-2 text-xs leading-none font-medium whitespace-nowrap [&>svg]:size-3 [&>svg]:shrink-0",
                square && "rounded-md px-1.5",
                PILL_TONES[tone],
                className,
            )}
        >
            {icon}
            {dot && <span className="size-1.5 rounded-full bg-current" />}
            {children}
        </span>
    );
}

const MODE_TONES: Record<AgentMode, PillTone> = { off: "gray", shadow: "outline", draft: "blue", send: "green" };

export function ModeBadge({ mode, className }: { mode: AgentMode; className?: string }) {
    return (
        <Pill tone={MODE_TONES[mode]} className={className}>
            {MODE_LABELS[mode]}
        </Pill>
    );
}

export function ModeSeg({
    value,
    onPick,
    locked,
    disabled,
    label,
    lockedSlot,
}: {
    value: AgentMode;
    onPick: (mode: AgentMode) => void;
    locked?: boolean;
    disabled?: boolean;
    label: string;
    lockedSlot?: (button: ReactNode) => ReactNode;
}) {
    return (
        <span role="radiogroup" aria-label={label} className="inline-flex h-7 shrink-0 items-center rounded-lg bg-muted p-0.5">
            {MODE_ORDER.map((mode) => {
                const on = mode === value;
                const lock = !!locked && mode === "send" && !on;
                const button = (
                    <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-disabled={lock || disabled || undefined}
                        disabled={disabled && !lock}
                        onClick={() => {
                            if (!lock && !on && !disabled) onPick(mode);
                        }}
                        className={cn(
                            "inline-flex h-full items-center gap-1 rounded-md border border-transparent px-[9px] text-xs font-medium whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                            on && "border-input bg-input/30 text-foreground shadow-none",
                            on && mode === "send" && "text-emerald-600 dark:text-emerald-400",
                            lock && "opacity-50",
                            !on && !lock && !disabled && "hover:text-foreground",
                        )}
                    >
                        {lock && <Lock className="size-[11px]" />}
                        {MODE_LABELS[mode]}
                    </button>
                );
                return lock && lockedSlot ? <span key={mode} className="contents">{lockedSlot(button)}</span> : button;
            })}
        </span>
    );
}

export function Alert({
    tone,
    icon,
    title,
    children,
    actions,
    className,
}: {
    tone?: "warn" | "info" | "dest";
    icon: ReactNode;
    title: ReactNode;
    children?: ReactNode;
    actions?: ReactNode;
    className?: string;
}) {
    return (
        <div
            role={tone === "dest" || tone === "warn" ? "alert" : undefined}
            className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 rounded-lg border bg-card px-2.5 py-2 text-sm",
                tone === "warn" && "border-amber-500/35 bg-[color-mix(in_oklab,var(--color-amber-500)_8%,var(--card))]",
                tone === "dest" && "text-destructive",
                className,
            )}
        >
            <span
                className={cn(
                    "mt-0.5 [&>svg]:size-4",
                    tone === "warn" && "text-amber-700 dark:text-amber-400",
                    tone === "info" && "text-primary",
                )}
            >
                {icon}
            </span>
            <div className="font-medium">{title}</div>
            {actions ? <div className="row-span-2 flex gap-1.5 self-center">{actions}</div> : <span />}
            {children && (
                <div className={cn("col-start-2 text-[13px] text-muted-foreground", tone === "dest" && "text-destructive/90")}>{children}</div>
            )}
        </div>
    );
}

export function GateRow({
    icon,
    title,
    children,
    value,
    className,
}: {
    icon: ReactNode;
    title: ReactNode;
    children?: ReactNode;
    value?: ReactNode;
    className?: string;
}) {
    return (
        <div className={cn("flex items-start gap-2.5 border-b py-2 text-[13px] leading-[18px] last:border-b-0", className)}>
            <span className="mt-px shrink-0 [&>svg]:size-4">{icon}</span>
            <div className="flex min-w-0 flex-col">
                <span className="font-medium">{title}</span>
                {children && <span className="text-xs leading-4 text-muted-foreground">{children}</span>}
            </div>
            {value && <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums">{value}</span>}
        </div>
    );
}

export function MTable({
    heads,
    children,
    className,
}: {
    heads: { label: ReactNode; width?: number; right?: boolean }[];
    children: ReactNode;
    className?: string;
}) {
    return (
        <table
            className={cn(
                "w-full border-collapse text-[13px]",
                "[&_td]:border-b [&_td]:px-2 [&_td]:py-1.5 [&_td]:whitespace-nowrap [&_td]:align-middle",
                "[&_td:first-child]:pl-3.5 [&_td:last-child]:pr-3.5 [&_th:first-child]:pl-3.5 [&_th:last-child]:pr-3.5",
                "[&_tbody_tr:last-child_td]:border-b-0 [&_tr[data-sel=true]_td]:bg-primary/9",
                className,
            )}
        >
            <thead>
                <tr>
                    {heads.map((head, index) => (
                        <th
                            key={index}
                            style={head.width ? { width: head.width } : undefined}
                            className={cn(
                                "h-8 border-b px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground",
                                head.right && "text-right",
                            )}
                        >
                            {head.label}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>{children}</tbody>
        </table>
    );
}

function decimalText(text: string): string {
    const cleaned = text.replace(/,/g, ".").replace(/[^\d.]/g, "");
    const dot = cleaned.indexOf(".");
    return dot < 0 ? cleaned : `${cleaned.slice(0, dot + 1)}${cleaned.slice(dot + 1).replace(/\./g, "")}`;
}

export function SuffixInput({
    id,
    value,
    onChange,
    suffix,
    disabled,
    invalid,
    decimal,
}: {
    id?: string;
    value: string;
    onChange: (text: string) => void;
    suffix?: string;
    disabled?: boolean;
    invalid?: boolean;
    decimal?: boolean;
}) {
    return (
        <label
            className={cn(
                "flex h-7 min-w-0 items-center gap-2 rounded-lg border border-input bg-transparent px-2.5 text-[13px] dark:bg-input/30",
                "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
                invalid && "border-destructive",
                disabled && "opacity-60",
            )}
        >
            <input
                id={id}
                inputMode={decimal ? "decimal" : "numeric"}
                value={value}
                disabled={disabled}
                aria-invalid={invalid || undefined}
                onChange={(event) => onChange(decimal ? decimalText(event.target.value) : event.target.value.replace(/[^\d]/g, ""))}
                className="h-full min-w-0 flex-1 bg-transparent tabular-nums outline-none disabled:cursor-not-allowed"
            />
            {suffix && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{suffix}</span>}
        </label>
    );
}

export function NumField({
    id,
    label,
    help,
    value,
    onChange,
    suffix,
    disabled,
    invalid,
    setting,
    highlight,
    className,
    decimal,
}: {
    id: string;
    label: ReactNode;
    help?: ReactNode;
    value: string;
    onChange: (text: string) => void;
    suffix?: string;
    disabled?: boolean;
    invalid?: boolean;
    setting?: string;
    highlight?: boolean;
    className?: string;
    decimal?: boolean;
}) {
    return (
        <div
            data-setting={setting}
            className={cn("flex min-w-0 flex-col gap-1.5 rounded-md", highlight && "ring-2 ring-primary ring-offset-4 ring-offset-card", className)}
        >
            <label htmlFor={id} className="text-sm font-medium">
                {label}
            </label>
            <SuffixInput id={id} value={value} onChange={onChange} suffix={suffix} disabled={disabled} invalid={invalid} decimal={decimal} />
            {help && <span className="text-xs text-muted-foreground">{help}</span>}
        </div>
    );
}

export function Meter({
    label,
    right,
    percent,
    tick,
    help,
}: {
    label: ReactNode;
    right: ReactNode;
    percent: number;
    tick?: number;
    help?: ReactNode;
}) {
    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline gap-2 text-[13px]">
                <span className="font-medium">{label}</span>
                <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground tabular-nums">{right}</span>
            </div>
            <div className="relative h-2.5 rounded-[5px] bg-muted">
                <div className="h-full overflow-hidden rounded-[5px]">
                    <div className="h-full rounded-[5px] bg-primary" style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
                </div>
                {tick !== undefined && <span className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-foreground opacity-55" style={{ left: `${tick}%` }} />}
            </div>
            {help && <span className="text-xs text-muted-foreground">{help}</span>}
        </div>
    );
}

export function Track({ percent, className }: { percent: number; className?: string }) {
    return (
        <div className={cn("h-2 overflow-hidden rounded-[4px] bg-muted", className)}>
            <div className="h-full rounded-[4px] bg-primary" style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
        </div>
    );
}

export function TagBox({ items, mono }: { items: string[]; mono?: boolean }) {
    return (
        <div className="flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-input px-2 py-1.5">
            {items.map((item, index) => (
                <span key={`${item}-${index}`} className={cn("inline-flex h-[22px] items-center rounded-md bg-muted px-2 text-xs whitespace-nowrap", mono && "font-mono")}>
                    {item}
                </span>
            ))}
            {items.length === 0 && <span className="text-xs text-muted-foreground">Empty</span>}
        </div>
    );
}

export function shortDate(iso: string | null | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    return `${date.toLocaleDateString(undefined, { month: "short" })} ${date.getDate()}`;
}

export function hhmm(iso: string | null | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function isToday(iso: string | null | undefined): boolean {
    return !!iso && new Date(iso).toDateString() === new Date().toDateString();
}

export function whenLabel(iso: string | null | undefined): string {
    if (!iso) return "";
    return isToday(iso) ? `Today ${hhmm(iso)}` : `${shortDate(iso)} ${hhmm(iso)}`;
}

export function percent(value: number): string {
    const pct = value * 100;
    return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

export const CATEGORY_NAMES: Record<string, string> = {
    how_to: "How do I…",
    feature_request: "Feature request",
};

export const CATEGORY_NOTES: Record<string, string> = {
    how_to: "With the setup areas",
    feature_request: "Macro reply only",
    partnership: "Macro reply only",
    cosmetics_store: "Purchases and refunds always go to a person",
    appeal: "Only staff with View reports see these",
};

export const REPLY_NOUNS: Record<string, string> = {
    how_to: "how-to",
    feature_request: "feature request",
    cosmetics_store: "store",
};

export const HUMAN_ONLY = new Set(["appeal"]);

export const METRIC_LABELS: Record<string, string> = {
    thumbs_down: "Thumbs down",
    flags: "Flags",
    reopens: "Reopens",
};
