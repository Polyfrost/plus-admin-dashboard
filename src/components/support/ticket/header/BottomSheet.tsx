import type { ReactNode } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function BottomSheet({
    open,
    onOpenChange,
    title,
    description,
    children,
    footer,
    className,
    bodyClassName,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: ReactNode;
    description?: ReactNode;
    children?: ReactNode;
    footer?: ReactNode;
    className?: string;
    bodyClassName?: string;
}) {
    return (
        <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/10 backdrop-blur-[2px] dark:bg-black/30" />
                <DialogPrimitive.Content
                    onOpenAutoFocus={(event) => {
                        event.preventDefault();
                        (event.currentTarget as HTMLElement).focus();
                    }}
                    className={cn(
                        "fixed inset-x-0 bottom-0 z-50 flex max-h-[92%] flex-col rounded-t-xl border-t bg-popover text-sm text-popover-foreground shadow-[0_10px_30px_-10px_rgb(0_0_0/22%)] outline-none dark:shadow-[0_10px_30px_-8px_rgb(0_0_0/60%)]",
                        className,
                    )}
                >
                    <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-[2px] bg-muted" />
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
                    <div
                        className={cn(
                            "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4",
                            footer ? "pb-4" : "pb-[max(1rem,env(safe-area-inset-bottom))]",
                            bodyClassName,
                        )}
                    >
                        {children}
                    </div>
                    {footer && (
                        <div className="flex shrink-0 gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] [&>*]:flex-1">{footer}</div>
                    )}
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
