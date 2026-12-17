import { useId, useState, type FormEvent, type ReactNode } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/cosmetics-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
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
import { DeleteButton, ErrorBanner } from "./shared";
import { CountFailed, useImpact, type ImpactResult } from "@/components/impact";

/**
 * Small pieces the store tabs share: URL-synced list filters, a toolbar,
 * a form dialog, a confirmed delete and loading/empty states.
 */

const storeRoute = getRouteApi("/store");

/** The list filters of the open tab, kept in the URL (`?q=&kind=&status=&sort=`…). */
export function useStoreSearch() {
    const search = storeRoute.useSearch() as Record<string, string | undefined>;
    const navigate = storeRoute.useNavigate();
    const set = (patch: Record<string, string | undefined>) =>
        void navigate({
            search: (prev) => ({ ...prev, ...patch }) as never,
            replace: true,
            resetScroll: false,
        });
    return [search, set] as const;
}

export function Toolbar({ children }: { children: ReactNode }) {
    return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

export function SearchBox({
    value,
    onChange,
    placeholder,
}: {
    value: string;
    onChange: (next: string) => void;
    placeholder: string;
}) {
    return (
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
                type="search"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                aria-label={placeholder}
                className="pl-8"
            />
        </div>
    );
}

const ALL = "__all";

/** A filter dropdown; `undefined` is "all". */
export function FilterSelect<T extends string>({
    label,
    value,
    onChange,
    options,
    all,
}: {
    label: string;
    value: T | undefined;
    onChange: (next: T | undefined) => void;
    options: readonly { value: T; label: string }[];
    /** Label for the "no filter" option; omit for a required choice like sort. */
    all?: string;
}) {
    return (
        <Select
            value={value ?? ALL}
            onValueChange={(next) => onChange(next === ALL ? undefined : (next as T))}
        >
            <SelectTrigger aria-label={label} className="min-w-32">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                {all && <SelectItem value={ALL}>{all}</SelectItem>}
                {options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                        {option.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

/** A create/edit form in a dialog: scrolling body, sticky Cancel/submit footer. */
export function FormDialog({
    open,
    onOpenChange,
    title,
    description,
    onSubmit,
    submitLabel,
    pending,
    disabled,
    error,
    wide,
    children,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description?: ReactNode;
    onSubmit: () => void;
    submitLabel: string;
    pending: boolean;
    disabled?: boolean;
    error?: unknown;
    wide?: boolean;
    children: ReactNode;
}) {
    const formId = useId();
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className={cn("max-h-[90vh] grid-rows-[auto_1fr_auto] p-0", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
                <DialogHeader className="border-b p-4 pr-10">
                    <DialogTitle>{title}</DialogTitle>
                    {description && <DialogDescription>{description}</DialogDescription>}
                </DialogHeader>
                <form
                    id={formId}
                    onSubmit={(event: FormEvent) => {
                        event.preventDefault();
                        onSubmit();
                    }}
                    className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-4"
                >
                    {children}
                    <ErrorBanner error={error} />
                </form>
                <DialogFooter className="m-0">
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button type="submit" form={formId} disabled={disabled || pending}>
                        {pending ? "Saving…" : submitLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/** A collapsed group of advanced options. */
export function More({ title, children, defaultOpen }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
    return (
        <details open={defaultOpen} className="group/more rounded-lg border">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-4 text-muted-foreground transition-transform group-open/more:rotate-90" />
                {title}
            </summary>
            <div className="flex flex-col gap-4 border-t p-3">{children}</div>
        </details>
    );
}

export interface DeleteImpact {
    operation: string;
    key: unknown;
    input: () => Record<string, unknown>;
    counting: string;
    describe: (impact: ImpactResult) => ReactNode | undefined;
}

/** A trash icon that asks first. */
export function ConfirmDelete({
    title,
    description,
    onConfirm,
    pending,
    label = "Delete",
    impact,
}: {
    title: string;
    description: ReactNode;
    onConfirm: () => void;
    pending: boolean;
    label?: string;
    impact?: DeleteImpact;
}) {
    const [open, setOpen] = useState(false);
    const counted = useImpact(impact?.operation ?? "", impact?.key ?? null, impact?.input ?? (() => ({})), open && !!impact);
    const shown = !impact ? description : counted.counting ? impact.counting : counted.failed ? description : (impact.describe(counted) ?? description);
    const blocked = !!impact && (counted.counting || counted.failed);
    return (
        <>
            <DeleteButton label={label} pending={pending} onDelete={() => setOpen(true)} />
            <AlertDialog open={open} onOpenChange={setOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{title}</AlertDialogTitle>
                        <AlertDialogDescription>{shown}</AlertDialogDescription>
                    </AlertDialogHeader>
                    {impact && counted.failed && <CountFailed label="Couldn't count who this affects." onRetry={counted.retry} />}
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction variant="destructive" onClick={onConfirm} disabled={blocked}>
                            {label}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
    return (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
            {Array.from({ length: rows }, (_, index) => (
                <Skeleton key={index} className="h-12 w-full rounded-lg" />
            ))}
        </div>
    );
}

/** "Nothing yet" vs "nothing matches", with a reset for the latter. */
export function EmptyList({
    filtered,
    noun,
    onReset,
    action,
}: {
    filtered: boolean;
    noun: string;
    onReset?: () => void;
    action?: ReactNode;
}) {
    return (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            {filtered ? `No ${noun} match these filters.` : `No ${noun} yet.`}
            {filtered && onReset ? (
                <Button variant="outline" size="sm" onClick={onReset}>
                    Clear filters
                </Button>
            ) : (
                action
            )}
        </div>
    );
}

export const errorMessage = (error: unknown) => (error as Error).message;

export const formatDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** A 403, or a bodiless 404 from a backend without the route, as a sentence. */
export function friendlyError(error: unknown, feature: string): Error | null {
    if (!error) return null;
    if (error instanceof ApiError && error.status === 403) {
        return new Error(`You don't have permission to see ${feature}.`);
    }
    if (error instanceof ApiError && error.status === 404 && error.message === "Request failed (404)") {
        return new Error(`This backend doesn't support ${feature} yet.`);
    }
    return error as Error;
}
