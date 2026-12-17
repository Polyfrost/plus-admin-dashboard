import type { ReactNode } from "react";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * A controlled confirmation: open while `open` is truthy. Callers keep what is
 * being confirmed in state (`open={target !== null}`), so one dialog serves a
 * whole list.
 */
export function ConfirmDialog({
    open,
    onCancel,
    onConfirm,
    title,
    description,
    action,
    destructive = true,
    pending,
    cancelLabel = "Cancel",
    footLeft,
    children,
}: {
    open: boolean;
    onCancel: () => void;
    onConfirm: () => void;
    title: string;
    description?: ReactNode;
    action: string;
    destructive?: boolean;
    pending?: boolean;
    cancelLabel?: string;
    footLeft?: ReactNode;
    /** Extra controls between the text and the buttons. */
    children?: ReactNode;
}) {
    return (
        <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>{title}</AlertDialogTitle>
                    {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
                </AlertDialogHeader>
                {children}
                <AlertDialogFooter className={footLeft ? "sm:items-center" : undefined}>
                    {footLeft && (
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground sm:mr-auto [&>svg]:size-3">{footLeft}</span>
                    )}
                    <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
                    <AlertDialogAction variant={destructive ? "destructive" : "default"} onClick={onConfirm} disabled={pending}>
                        {action}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
