import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const CARD_CLASS =
    "min-w-0 rounded-xl bg-card text-card-foreground shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent)]";

export function SectionCard({ children, className }: { children: ReactNode; className?: string }) {
    return <section className={cn(CARD_CLASS, "p-4", className)}>{children}</section>;
}

export function SectionHead({ icon, title, right, className }: { icon?: ReactNode; title: ReactNode; right?: ReactNode; className?: string }) {
    return (
        <div className={cn("flex items-center gap-2 text-[15px] leading-[22px] font-semibold [&>svg]:size-4 [&>svg]:shrink-0", className)}>
            {icon}
            <h2 className="min-w-0">{title}</h2>
            {right && <div className="ml-auto flex shrink-0 items-center gap-1.5 font-normal">{right}</div>}
        </div>
    );
}

export function shortDay(iso: string | null | undefined, now = Date.now()): string {
    if (!iso) return "";
    const date = new Date(iso);
    const sameYear = date.getFullYear() === new Date(now).getFullYear();
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: sameYear ? undefined : "numeric" });
}

export function fullDay(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function hm(iso: string): string {
    return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
