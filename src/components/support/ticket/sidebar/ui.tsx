import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export const RING = "border-ring bg-muted ring-3 ring-ring/50 dark:bg-muted";

const SidebarDialogs = createContext<{ count: number; change: (delta: number) => void }>({ count: 0, change: () => {} });

export function SidebarDialogsProvider({ children }: { children: ReactNode }) {
    const [count, setCount] = useState(0);
    const change = useCallback((delta: number) => setCount((value) => Math.max(0, value + delta)), []);
    return <SidebarDialogs.Provider value={{ count, change }}>{children}</SidebarDialogs.Provider>;
}

const PhoneSheet = createContext(false);

export function PhoneSheetProvider({ phone, children }: { phone: boolean; children: ReactNode }) {
    return <PhoneSheet.Provider value={phone}>{children}</PhoneSheet.Provider>;
}

export function usePhoneSheet(): boolean {
    return useContext(PhoneSheet);
}

export function useSidebarDialogOpen(): boolean {
    return useContext(SidebarDialogs).count > 0;
}

export function useTrackSidebarDialog(open: boolean) {
    const { change } = useContext(SidebarDialogs);
    useEffect(() => {
        if (!open) return;
        change(1);
        return () => change(-1);
    }, [open, change]);
}

export function ItemRow({
    icon,
    title,
    sub,
    className,
    children,
}: {
    icon: ReactNode;
    title: ReactNode;
    sub?: ReactNode;
    className?: string;
    children?: ReactNode;
}) {
    return (
        <div className={cn("flex min-w-0 items-start gap-2 text-[13px] leading-[18px] [&>svg]:mt-px [&>svg]:size-3.5 [&>svg]:shrink-0", className)}>
            {icon}
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="min-w-0 break-words">{title}</span>
                {sub && <span className="text-xs break-words text-muted-foreground">{sub}</span>}
                {children}
            </span>
        </div>
    );
}

export function OptionCard({
    icon,
    title,
    description,
    selected,
    disabled,
    onSelect,
}: {
    icon: ReactNode;
    title: ReactNode;
    description: ReactNode;
    selected?: boolean;
    disabled?: boolean;
    onSelect?: () => void;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={!!selected}
            disabled={disabled}
            onClick={onSelect}
            className={cn(
                "flex w-full items-start gap-3 rounded-[10px] border p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-55 [&>svg]:mt-0.5 [&>svg]:size-[18px] [&>svg]:shrink-0 [&>svg]:text-muted-foreground",
                selected && "border-primary bg-primary/[0.07]",
            )}
        >
            {icon}
            <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">{title}</span>
                <span className="mt-0.5 text-[13px] text-muted-foreground">{description}</span>
            </span>
        </button>
    );
}

export function RadioRow({
    title,
    description,
    selected,
    disabled,
    onSelect,
    end,
}: {
    title: ReactNode;
    description?: ReactNode;
    selected: boolean;
    disabled?: boolean;
    onSelect: () => void;
    end?: ReactNode;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={onSelect}
            className={cn(
                "flex w-full items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-left text-[13px] leading-[18px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
                selected && "border-primary bg-primary/[0.07]",
            )}
        >
            <span
                aria-hidden
                className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30",
                    selected && "border-primary",
                )}
            >
                {selected && <span className="size-2 rounded-full bg-primary" />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex min-w-0 items-center gap-1.5 text-sm leading-5 font-medium">{title}</span>
                {description && <span className="text-xs leading-4 text-muted-foreground">{description}</span>}
            </span>
            {end}
        </button>
    );
}

export function FileCard({
    icon,
    name,
    meta,
    end,
    tone,
    className,
}: {
    icon: ReactNode;
    name: ReactNode;
    meta?: ReactNode;
    end?: ReactNode;
    tone?: "error";
    className?: string;
}) {
    return (
        <span
            className={cn(
                "flex w-full min-w-0 items-center gap-2 rounded-[10px] border bg-card py-1.5 pr-2.5 pl-2 text-left",
                tone === "error" && "border-destructive",
                className,
            )}
        >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted [&>svg]:size-3.5">{icon}</span>
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] leading-4 font-medium">{name}</span>
                {meta && <span className="truncate text-xs leading-4 text-muted-foreground">{meta}</span>}
            </span>
            {end}
        </span>
    );
}

export function shortDay(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
