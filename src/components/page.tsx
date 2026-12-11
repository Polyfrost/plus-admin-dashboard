import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

/** The title row every page starts with; `actions` sit on the right. */
export function PageHeader({
    title,
    description,
    actions,
}: {
    title: string;
    description?: ReactNode;
    actions?: ReactNode;
}) {
    return (
        <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
                {description && (
                    <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>
                )}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
    );
}

/** Page content column. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <div className={cn("mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 md:p-6", className)}>
            {children}
        </div>
    );
}

/**
 * Tabs that live in the URL (`?tab=`), so a tab can be linked to and the back
 * button works. Styled like shadcn's line tabs.
 */
export function LinkTabs<T extends string>({
    to,
    tabs,
    active,
}: {
    to: string;
    tabs: readonly { id: T; label: string }[];
    active: T | undefined;
}) {
    if (tabs.length < 2) return null;
    return (
        <nav aria-label="Sections" className="-mt-2 flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--border)]">
            {tabs.map((tab) => (
                <Link
                    key={tab.id}
                    to={to}
                    search={{ tab: tab.id } as never}
                    aria-current={tab.id === active ? "page" : undefined}
                    className={cn(
                        "shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                        tab.id === active
                            ? "border-primary text-foreground"
                            : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                >
                    {tab.label}
                </Link>
            ))}
        </nav>
    );
}
