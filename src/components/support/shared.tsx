import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { AlertTriangle, LoaderCircle, Plug, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { SupportError, errorText } from "@/lib/support/api";
import { STATUS_LABELS } from "@/lib/support/copy";
import type { Channel, TicketStatus } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function NotBuilt({ what, className }: { what?: string; className?: string }) {
    return (
        <div
            className={cn(
                "flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground",
                className,
            )}
        >
            <Plug className="mt-0.5 size-4 shrink-0" />
            <span>{what ? `${what}: the backend doesn't have this yet.` : "The backend doesn't have this yet."}</span>
        </div>
    );
}

export function ErrorNote({ error, className }: { error: unknown; className?: string }) {
    if (!error) return null;
    if (error instanceof SupportError && error.notBuilt) return <NotBuilt className={className} />;
    return (
        <p role="alert" className={cn("flex items-start gap-1.5 text-sm text-destructive", className)}>
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{errorText(error)}</span>
        </p>
    );
}

export function QueryState({
    query,
    what,
    empty,
    isEmpty,
    rows = 3,
    children,
}: {
    query: { isPending: boolean; error: unknown; data?: unknown };
    what?: string;
    empty?: ReactNode;
    isEmpty?: boolean;
    rows?: number;
    children: ReactNode;
}) {
    if (query.isPending) {
        return (
            <div className="flex flex-col gap-2" role="status" aria-label="Loading">
                {Array.from({ length: rows }, (_, index) => (
                    <Skeleton key={index} className="h-10 w-full" />
                ))}
            </div>
        );
    }
    if (query.error) {
        if (query.error instanceof SupportError && query.error.notBuilt) return <NotBuilt what={what} />;
        return <ErrorNote error={query.error} />;
    }
    if (isEmpty && empty) {
        return <div className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{empty}</div>;
    }
    return <>{children}</>;
}

export function Spinner({ className }: { className?: string }) {
    return <LoaderCircle className={cn("size-4 animate-spin", className)} aria-hidden />;
}

const PALETTE = ["bg-sky-600", "bg-emerald-600", "bg-amber-600", "bg-rose-600", "bg-violet-600", "bg-teal-600", "bg-orange-600"];

function hash(text: string): number {
    let value = 0;
    for (let index = 0; index < text.length; index += 1) value = (value * 31 + text.charCodeAt(index)) | 0;
    return Math.abs(value);
}

export function DiscordMark({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" aria-hidden className={cn("size-3.5 fill-current", className)}>
            <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.6 1.3a18.4 18.4 0 0 0-5.6 0L8.6 3a19.7 19.7 0 0 0-4.9 1.4C.6 9-.3 13.5.1 18a19.9 19.9 0 0 0 6 3l1.3-2.1a12.9 12.9 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.7-3.6-13.6ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
        </svg>
    );
}

const AVATAR_SIZES = {
    sm: "size-5 rounded-[4px] text-[10px]",
    md: "size-6 rounded-[4px] text-[11px]",
    lg: "size-8 rounded-[4px] text-sm",
    xl: "size-12 rounded-[4px] text-lg",
} as const;

const AVATAR_PX = { sm: 20, md: 24, lg: 32, xl: 48 } as const;

export function PlayerAvatar({
    name,
    uuid,
    discordOnly,
    size = "sm",
    className,
}: {
    name: string | null | undefined;
    uuid?: string | null;
    discordOnly?: boolean;
    size?: keyof typeof AVATAR_SIZES;
    className?: string;
}) {
    const [failed, setFailed] = useState<string | null>(null);
    const label = name ?? "?";
    if (uuid && failed !== uuid) {
        return (
            <img
                src={`https://mc-heads.net/avatar/${encodeURIComponent(uuid)}/${AVATAR_PX[size] * 2}`}
                alt=""
                aria-hidden
                loading="lazy"
                draggable={false}
                onError={() => setFailed(uuid)}
                className={cn("inline-block shrink-0 bg-muted [image-rendering:pixelated]", AVATAR_SIZES[size], className)}
            />
        );
    }
    if (discordOnly) {
        return (
            <span
                aria-hidden
                className={cn(
                    "inline-grid shrink-0 place-items-center rounded-full bg-[#5865F2] text-white",
                    { sm: "size-5", md: "size-6", lg: "size-8", xl: "size-12" }[size],
                    className,
                )}
            >
                <DiscordMark className="size-[62%]" />
            </span>
        );
    }
    return (
        <span
            aria-hidden
            className={cn(
                "inline-flex shrink-0 items-center justify-center font-semibold uppercase text-white",
                PALETTE[hash(label) % PALETTE.length],
                AVATAR_SIZES[size],
                className,
            )}
        >
            {label.slice(0, 1)}
        </span>
    );
}

export type TagTone = "gray" | "green" | "amber" | "red" | "blue" | "violet" | "outline" | "solid";

const TAG_TONES: Record<TagTone, string> = {
    gray: "bg-muted text-muted-foreground",
    green: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
    red: "bg-destructive/15 text-destructive",
    blue: "bg-primary/15 text-primary",
    violet: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    outline: "border-border text-foreground",
    solid: "bg-primary text-primary-foreground",
};

export function Tag({
    children,
    tone = "gray",
    square,
    icon,
    dot,
    className,
    title,
}: {
    children: ReactNode;
    tone?: TagTone;
    square?: boolean;
    icon?: ReactNode;
    dot?: boolean;
    className?: string;
    title?: string;
}) {
    return (
        <span
            title={title}
            className={cn(
                "inline-flex h-5 shrink-0 items-center gap-1 border border-transparent text-xs leading-none font-medium whitespace-nowrap [&>svg]:size-3 [&>svg]:shrink-0",
                square ? "rounded-[6px] px-1.5" : "rounded-full px-2",
                TAG_TONES[tone],
                className,
            )}
        >
            {icon}
            {dot && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />}
            {children}
        </span>
    );
}

const STATUS_TONES: Record<TicketStatus, TagTone> = {
    open: "blue",
    pending: "gray",
    on_hold: "violet",
    resolved: "green",
    closed: "outline",
};

export function StatusPill({ status, className }: { status: TicketStatus; className?: string }) {
    return (
        <Tag tone={STATUS_TONES[status]} className={className}>
            {STATUS_LABELS[status]}
        </Tag>
    );
}

export function Chip({
    children,
    icon,
    tone = "default",
    className,
    title,
}: {
    children: ReactNode;
    icon?: ReactNode;
    tone?: "default" | "info" | "warn" | "danger" | "success" | "agent" | "muted" | "req" | "done";
    className?: string;
    title?: string;
}) {
    const tones = {
        default: "h-[22px] gap-[5px] border-border px-2 text-foreground [&>svg]:text-muted-foreground",
        req: "h-[22px] gap-[5px] border-dashed border-amber-500/45 px-2 text-amber-700 dark:text-amber-400",
        done: "h-[22px] gap-[5px] border-border px-2 text-muted-foreground [&>svg]:text-emerald-600 dark:[&>svg]:text-emerald-400",
        info: "h-5 gap-1 border-transparent px-1.5 font-medium bg-primary/15 text-primary",
        warn: "h-5 gap-1 border-transparent px-1.5 font-medium bg-amber-500/15 text-amber-700 dark:text-amber-400",
        danger: "h-5 gap-1 border-transparent px-1.5 font-medium bg-destructive/15 text-destructive",
        success: "h-5 gap-1 border-transparent px-1.5 font-medium bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
        agent: "h-5 gap-1 border-transparent px-1.5 font-medium bg-violet-500/15 text-violet-600 dark:text-violet-400",
        muted: "h-5 gap-1 border-transparent px-1.5 font-medium bg-muted text-muted-foreground",
    } as const;
    return (
        <span
            title={title}
            className={cn(
                "inline-flex max-w-full shrink-0 items-center truncate rounded-[6px] border text-xs whitespace-nowrap [&>svg]:size-3 [&>svg]:shrink-0",
                tones[tone],
                className,
            )}
        >
            {icon}
            {children}
        </span>
    );
}

export function ChannelMark({ channel }: { channel: Channel }) {
    if (channel === "discord") return <DiscordMark className="text-[#5865F2]" />;
    return null;
}

export function EmptyState({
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
                <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-muted [&>svg]:size-4">
                    {icon}
                </span>
                <div>
                    <p className="text-sm font-medium tracking-[-0.01em]">{title}</p>
                    {description && <p className="mt-1 max-w-[360px] text-sm text-muted-foreground">{description}</p>}
                </div>
            </div>
            {action && <div className="flex justify-center gap-2">{action}</div>}
        </div>
    );
}

export function Section({
    title,
    actions,
    children,
    className,
}: {
    title: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <section className={cn("flex flex-col gap-2", className)}>
            <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
                {actions}
            </div>
            {children}
        </section>
    );
}

export function useInsetLeft(active = true): number {
    const [left, setLeft] = useState(0);
    useLayoutEffect(() => {
        if (!active) return;
        const node = document.querySelector<HTMLElement>("[data-slot=sidebar-inset]");
        if (!node) return;
        const update = () => setLeft(Math.max(0, Math.round(node.getBoundingClientRect().left)));
        update();
        const observer = new ResizeObserver(update);
        observer.observe(node);
        window.addEventListener("resize", update);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", update);
        };
    }, [active]);
    return left;
}

export type ScrimStyle = "blur" | "dim" | "none";

const SCRIMS: Record<ScrimStyle, string> = {
    blur: "fixed inset-y-0 right-0 z-50 bg-black/10 backdrop-blur-[2px] dark:bg-black/30",
    dim: "fixed inset-y-0 right-0 z-50 bg-black/10 dark:bg-black/30",
    none: "fixed inset-y-0 right-0 z-50 bg-transparent",
};

function focusContent(event: Event) {
    event.preventDefault();
    (event.currentTarget as HTMLElement).focus();
}

function dialogPosition(left: number, align: "center" | "start" | "end", offset: number, top: number | undefined): CSSProperties {
    const vertical: CSSProperties = top === undefined ? { top: "50%" } : { top };
    if (align === "start") return { ...vertical, left: left + offset, translate: top === undefined ? "0 -50%" : undefined };
    if (align === "end") return { ...vertical, right: offset, translate: top === undefined ? "0 -50%" : undefined };
    return { ...vertical, left: `calc(${left}px + (100% - ${left}px) / 2)`, translate: top === undefined ? "-50% -50%" : "-50% 0" };
}

function focusFirstField(event: Event) {
    event.preventDefault();
    const content = event.currentTarget as HTMLElement;
    const field = content.querySelector<HTMLElement>(
        "input:not([disabled]):not([type=hidden]):not([type=radio]):not([type=checkbox]), textarea:not([disabled]), select:not([disabled])",
    );
    (field ?? content).focus();
}
const POPUP_SHADOW = "shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent),0_10px_30px_-10px_rgb(0_0_0/22%)] dark:shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent),0_10px_30px_-8px_rgb(0_0_0/60%)]";

export function InsetDialog({
    open,
    onOpenChange,
    title,
    description,
    children,
    footer,
    footerLeft,
    width = 384,
    scrim = "blur",
    align = "center",
    offset = 40,
    top,
    autoFocus = true,
    className,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: ReactNode;
    description?: ReactNode;
    children?: ReactNode;
    footer?: ReactNode;
    footerLeft?: ReactNode;
    width?: number;
    scrim?: ScrimStyle;
    align?: "center" | "start" | "end";
    offset?: number;
    top?: number;
    autoFocus?: boolean;
    className?: string;
}) {
    const left = useInsetLeft(open);
    return (
        <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className={SCRIMS[scrim]} style={{ left }} />
                <DialogPrimitive.Content
                    onOpenAutoFocus={autoFocus ? focusFirstField : focusContent}
                    style={{ ...dialogPosition(left, align, offset, top), width }}
                    className={cn(
                        "fixed z-50 grid max-h-[calc(100svh-2rem)] max-w-[calc(100%-2rem)] gap-4 overflow-y-auto rounded-xl bg-popover p-4 text-sm text-popover-foreground outline-none",
                        POPUP_SHADOW,
                        className,
                    )}
                >
                    <div>
                        <DialogPrimitive.Title className="pr-6 text-base leading-none font-medium">{title}</DialogPrimitive.Title>
                        {description ? (
                            <DialogPrimitive.Description className="mt-2 text-sm text-muted-foreground">
                                {description}
                            </DialogPrimitive.Description>
                        ) : (
                            <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
                        )}
                    </div>
                    {children}
                    {footer && (
                        <div className="-mx-4 -mb-4 flex items-center justify-end gap-2 rounded-b-xl border-t bg-muted/50 p-4">
                            {footerLeft && (
                                <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">{footerLeft}</span>
                            )}
                            {footer}
                        </div>
                    )}
                    <DialogPrimitive.Close asChild>
                        <Button variant="ghost" size="icon-sm" className="absolute top-2 right-2">
                            <XIcon />
                            <span className="sr-only">Close</span>
                        </Button>
                    </DialogPrimitive.Close>
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}

export function InsetSheet({
    open,
    onOpenChange,
    title,
    description,
    children,
    footer,
    width = 384,
    scrim = "blur",
    autoFocus = true,
    className,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: ReactNode;
    description?: ReactNode;
    children?: ReactNode;
    footer?: ReactNode;
    width?: number;
    scrim?: ScrimStyle;
    autoFocus?: boolean;
    className?: string;
}) {
    const left = useInsetLeft(open);
    return (
        <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className={SCRIMS[scrim]} style={{ left }} />
                <DialogPrimitive.Content
                    onOpenAutoFocus={autoFocus ? focusFirstField : focusContent}
                    style={{ width }}
                    className={cn(
                        "fixed inset-y-0 right-0 z-50 flex max-w-full flex-col border-l bg-popover text-sm text-popover-foreground outline-none",
                        POPUP_SHADOW,
                        className,
                    )}
                >
                    <div className="relative flex shrink-0 flex-col gap-0.5 p-4">
                        <DialogPrimitive.Title className="pr-7 text-base leading-6 font-medium">{title}</DialogPrimitive.Title>
                        {description ? (
                            <DialogPrimitive.Description className="text-sm text-muted-foreground">{description}</DialogPrimitive.Description>
                        ) : (
                            <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
                        )}
                        <DialogPrimitive.Close asChild>
                            <Button variant="ghost" size="icon-sm" className="absolute top-3 right-3">
                                <XIcon />
                                <span className="sr-only">Close</span>
                            </Button>
                        </DialogPrimitive.Close>
                    </div>
                    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">{children}</div>
                    {footer && <div className="flex shrink-0 items-center gap-2 border-t p-4">{footer}</div>}
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
