import type { ReactNode } from "react";
import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";

export type BadgeTone = "gray" | "green" | "amber" | "red" | "blue" | "violet" | "outline";

const BADGE_TONES: Record<BadgeTone, string> = {
    gray: "bg-muted text-muted-foreground",
    green: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    red: "bg-destructive/15 text-destructive",
    blue: "bg-primary/15 text-primary",
    violet: "bg-violet-500/16 text-violet-600 dark:text-violet-400",
    outline: "border-border text-foreground",
};

export function TkBadge({
    tone = "gray",
    square,
    icon,
    title,
    className,
    children,
}: {
    tone?: BadgeTone;
    square?: boolean;
    icon?: ReactNode;
    title?: string;
    className?: string;
    children: ReactNode;
}) {
    return (
        <span
            title={title}
            className={cn(
                "inline-flex h-5 max-w-full shrink-0 items-center gap-1 rounded-full border border-transparent px-2 text-xs leading-none font-medium whitespace-nowrap [&>svg]:size-3 [&>svg]:shrink-0",
                square && "rounded-md px-1.5",
                BADGE_TONES[tone],
                className,
            )}
        >
            {icon}
            {children}
        </span>
    );
}

export function TkChip({
    icon,
    tone = "default",
    title,
    className,
    children,
}: {
    icon?: ReactNode;
    tone?: "default" | "req" | "done";
    title?: string;
    className?: string;
    children: ReactNode;
}) {
    return (
        <span
            title={title}
            className={cn(
                "group/chip inline-flex h-[22px] max-w-full shrink-0 items-center gap-[5px] rounded-md border px-2 text-xs whitespace-nowrap text-foreground [&>svg]:size-3 [&>svg]:shrink-0 [&>svg]:text-muted-foreground",
                tone === "req" &&
                    "border-dashed border-amber-500/45 text-amber-700 dark:text-amber-400 [&>svg]:text-amber-700 dark:[&>svg]:text-amber-400",
                tone === "done" && "text-muted-foreground [&>svg]:text-emerald-600 dark:[&>svg]:text-emerald-400",
                className,
            )}
        >
            {icon}
            {children}
        </span>
    );
}

const STAFF_SIZES = {
    20: "size-5 rounded-[4px] text-[10px]",
    24: "size-6 rounded-[5px] text-[11px]",
    32: "size-8 rounded-md text-sm",
} as const;

export function StaffAvatar({ name, size = 24, className }: { name: string | null | undefined; size?: 20 | 24 | 32; className?: string }) {
    return (
        <span
            aria-hidden
            className={cn(
                "inline-flex shrink-0 items-center justify-center bg-sidebar-accent font-semibold text-foreground uppercase",
                STAFF_SIZES[size],
                className,
            )}
        >
            {(name ?? "?").slice(0, 2)}
        </span>
    );
}

export function AgentAvatar({ size = 24, icon, className }: { size?: 20 | 24 | 32; icon?: ReactNode; className?: string }) {
    return (
        <span
            aria-hidden
            className={cn(
                "inline-flex shrink-0 items-center justify-center bg-violet-500/18 text-violet-600 dark:text-violet-400",
                size === 20 && "size-5 rounded-md [&>svg]:size-3",
                size === 24 && "size-6 rounded-md [&>svg]:size-3.5",
                size === 32 && "size-8 rounded-lg [&>svg]:size-[18px]",
                className,
            )}
        >
            {icon ?? <Bot />}
        </span>
    );
}

export function SysLine({
    icon,
    tone = "muted",
    className,
    children,
}: {
    icon: ReactNode;
    tone?: "muted" | "warn" | "red" | "agent";
    className?: string;
    children: ReactNode;
}) {
    return (
        <div
            className={cn(
                "flex max-w-[90%] items-center gap-1.5 self-center text-center text-xs text-muted-foreground [&>svg]:size-3.5 [&>svg]:shrink-0",
                tone === "warn" && "text-amber-700 dark:text-amber-400",
                tone === "red" && "text-destructive",
                tone === "agent" && "text-violet-600 dark:text-violet-400",
                className,
            )}
        >
            {icon}
            <span>{children}</span>
        </div>
    );
}

export function TkBanner({
    tone = "blue",
    icon,
    actions,
    children,
}: {
    tone?: "blue" | "warn" | "red" | "violet";
    icon?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <div
            role={tone === "red" ? "alert" : "status"}
            className={cn(
                "flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b px-4 py-2 text-[13px] leading-5 [&>svg]:size-4 [&>svg]:shrink-0",
                tone === "blue" && "bg-[color-mix(in_oklab,var(--primary)_10%,var(--background))]",
                tone === "warn" && "bg-[color-mix(in_oklab,var(--color-amber-500)_12%,var(--background))] text-amber-700 dark:text-amber-400",
                tone === "red" && "bg-[color-mix(in_oklab,var(--destructive)_12%,var(--background))] text-destructive",
                tone === "violet" && "bg-[color-mix(in_oklab,var(--color-violet-500)_12%,var(--background))]",
            )}
        >
            {icon}
            <span className="min-w-0 text-foreground">{children}</span>
            {actions && <span className="ml-auto flex items-center gap-1.5">{actions}</span>}
        </div>
    );
}

export type NoteKind = "note" | "whisper" | "maintainer" | "draft" | "held";

export function TkNote({
    kind,
    icon,
    label,
    who,
    right,
    actions,
    className,
    children,
}: {
    kind: NoteKind;
    icon: ReactNode;
    label: ReactNode;
    who?: ReactNode;
    right?: ReactNode;
    actions?: ReactNode;
    className?: string;
    children?: ReactNode;
}) {
    return (
        <div
            className={cn(
                "group/msg self-stretch rounded-xl border px-3 py-2 text-sm leading-5",
                kind === "note" && "border-amber-500/30 bg-[color-mix(in_oklab,var(--color-amber-500)_9%,var(--background))]",
                kind === "whisper" && "border-violet-500/32 bg-[color-mix(in_oklab,var(--color-violet-500)_10%,var(--background))]",
                kind === "maintainer" && "border-sky-500/32 bg-[color-mix(in_oklab,var(--color-sky-500)_9%,var(--background))]",
                kind === "draft" && "border-dashed border-violet-500/50",
                kind === "held" && "border-dashed border-destructive/55",
                className,
            )}
        >
            <div
                className={cn(
                    "mb-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs [&>svg]:size-3.5 [&>svg]:shrink-0",
                    kind === "note" && "text-amber-700 dark:text-amber-400",
                    (kind === "whisper" || kind === "draft") && "text-violet-600 dark:text-violet-400",
                    kind === "maintainer" && "text-sky-700 dark:text-sky-400",
                    kind === "held" && "text-destructive",
                )}
            >
                {icon}
                <span>{label}</span>
                {who && (
                    <>
                        <span className="text-muted-foreground">·</span>
                        <b className="font-medium text-foreground">{who}</b>
                    </>
                )}
                {right && <span className="ml-auto flex items-center gap-1.5 text-muted-foreground">{right}</span>}
            </div>
            {children}
            {actions && <div className="mt-2 flex flex-wrap items-center gap-1.5">{actions}</div>}
        </div>
    );
}
