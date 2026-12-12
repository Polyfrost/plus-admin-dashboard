import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Dialog as DialogPrimitive } from "radix-ui";
import { XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTopBarItems } from "@/lib/support/crumbs";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { InsetDialog } from "@/components/support/shared";

export interface PhonePill {
    id: string;
    label: string;
    count?: number | null;
}

export function PhonePills({
    pills,
    active,
    onPick,
    className,
}: {
    pills: PhonePill[];
    active: string;
    onPick: (id: string) => void;
    className?: string;
}) {
    return (
        <nav aria-label="Sections" className={cn("flex shrink-0 items-center gap-2 overflow-x-auto border-b px-3 py-2.5 md:hidden", className)}>
            {pills.map((pill) => {
                const on = pill.id === active;
                return (
                    <button
                        key={pill.id}
                        type="button"
                        aria-current={on ? "page" : undefined}
                        onClick={() => onPick(pill.id)}
                        className={cn(
                            "inline-flex h-6 shrink-0 items-center rounded-full border px-2.5 text-xs leading-none font-medium whitespace-nowrap text-foreground",
                            on ? "border-transparent" : "border-border",
                        )}
                    >
                        {pill.label}
                        {pill.count !== undefined && pill.count !== null && <span className="ml-1 tabular-nums opacity-75">{pill.count}</span>}
                    </button>
                );
            })}
        </nav>
    );
}

export function PhoneRow({
    lead,
    children,
    end,
    onClick,
    className,
}: {
    lead?: ReactNode;
    children: ReactNode;
    end?: ReactNode;
    onClick?: () => void;
    className?: string;
}) {
    const body = (
        <>
            {lead}
            <div className="flex min-w-0 flex-1 flex-col gap-[3px]">{children}</div>
            {end}
        </>
    );
    const classes = cn("flex w-full items-start gap-2.5 border-b px-3 py-2.5 text-left text-[13px] leading-[18px]", className);
    if (onClick) {
        return (
            <li>
                <button type="button" onClick={onClick} className={cn(classes, "hover:bg-muted/30 focus-visible:bg-muted/30 focus-visible:outline-none")}>
                    {body}
                </button>
            </li>
        );
    }
    return <li className={classes}>{body}</li>;
}

export function PhoneSheet({
    open,
    onOpenChange,
    title,
    description,
    children,
    footer,
    autoFocus = true,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: ReactNode;
    description?: ReactNode;
    children?: ReactNode;
    footer?: ReactNode;
    autoFocus?: boolean;
}) {
    return (
        <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/10 backdrop-blur-[2px] dark:bg-black/30" />
                <DialogPrimitive.Content
                    onOpenAutoFocus={(event) => {
                        event.preventDefault();
                        const content = event.currentTarget as HTMLElement;
                        const field = autoFocus
                            ? content.querySelector<HTMLElement>("input:not([disabled]):not([type=hidden]):not([type=radio]), textarea:not([disabled])")
                            : null;
                        (field ?? content).focus();
                    }}
                    className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92%] flex-col rounded-t-xl border-t bg-popover text-sm text-popover-foreground shadow-[0_-10px_30px_-8px_rgb(0_0_0/60%)] outline-none"
                >
                    <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-muted" />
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

export function AdaptiveDialog({
    open,
    onOpenChange,
    title,
    description,
    phoneDescription,
    children,
    footer,
    footerLeft,
    width,
    className,
    autoFocus,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: ReactNode;
    description?: ReactNode;
    phoneDescription?: ReactNode;
    children?: ReactNode;
    footer?: ReactNode;
    footerLeft?: ReactNode;
    width?: number;
    className?: string;
    autoFocus?: boolean;
}) {
    const mobile = useIsMobile();
    if (mobile) {
        return (
            <PhoneSheet
                open={open}
                onOpenChange={onOpenChange}
                title={title}
                description={phoneDescription ?? description}
                footer={footer}
                autoFocus={autoFocus}
            >
                {children}
            </PhoneSheet>
        );
    }
    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            title={title}
            description={description}
            footer={footer}
            footerLeft={footerLeft}
            width={width}
            className={className}
            autoFocus={autoFocus}
        >
            {children}
        </InsetDialog>
    );
}

export function PhoneTopAction({ children }: { children: ReactNode }) {
    const [target, setTarget] = useState<HTMLElement | null>(null);
    useTopBarItems({ live: false, status: false });
    useEffect(() => setTarget(document.getElementById("topbar-actions")), []);
    if (!target) return null;
    return createPortal(<span className="contents md:hidden">{children}</span>, target);
}
