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
    children,
}: {
    open: boolean;
    onCancel: () => void;
    onConfirm: () => void;
    title: string;
    description?: ReactNode;
    action: string;
    destructive?: boolean;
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
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction variant={destructive ? "destructive" : "default"} onClick={onConfirm}>
                        {action}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
