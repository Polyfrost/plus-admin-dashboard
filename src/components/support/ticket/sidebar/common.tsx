import { useEffect, useState, type ReactNode } from "react";
import { useSession, type Session } from "@/lib/session";
import { SupportError, supportRequest, ticketPath, useInvalidateSupport, useSupportQuery, projectsOf } from "@/lib/support/api";
import type { Project, TicketSummary, TicketUpdate } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { useTicket } from "@/components/support/ticket/context";
import { usePhoneSheet } from "@/components/support/ticket/sidebar/ui";

export function Block({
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
    const phone = usePhoneSheet();
    return (
        <section className={cn("flex min-w-0 flex-col gap-2 border-t pt-3.5 first:border-t-0 first:pt-0", className)}>
            <div className={cn("flex items-center gap-1.5", phone ? "min-h-5" : "min-h-4")}>
                <h2 className={cn("text-xs font-medium text-muted-foreground", phone ? "leading-5" : "leading-4")}>{title}</h2>
                {actions && <span className="ml-auto flex items-center gap-1">{actions}</span>}
            </div>
            {children}
        </section>
    );
}

export function Fields({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>{children}</div>;
}

export function Row({
    label,
    children,
    className,
    title,
}: {
    label: ReactNode;
    children: ReactNode;
    className?: string;
    title?: string;
}) {
    return (
        <div className={cn("grid min-w-0 grid-cols-[92px_minmax(0,1fr)] items-center gap-x-2.5 text-[13px] leading-5", className)} title={title}>
            <span className="text-muted-foreground">{label}</span>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>
        </div>
    );
}

export function Hint({ children, className }: { children: ReactNode; className?: string }) {
    return <p className={cn("text-xs text-muted-foreground", className)}>{children}</p>;
}

export type ActionResult<T> = { ok: true; value: T } | { ok: false; error: unknown };

export function useAction() {
    const session = useSession();
    const { ticket, refresh } = useTicket();
    const invalidate = useInvalidateSupport();
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<unknown>(null);

    async function run<T>(key: string, task: (session: Session) => Promise<T>, extra: unknown[][] = []): Promise<ActionResult<T>> {
        setBusy(key);
        setError(null);
        try {
            const value = await task(session);
            await Promise.allSettled([
                invalidate("ticket", ticket.id),
                invalidate("tickets"),
                invalidate("feed"),
                ...extra.map((parts) => invalidate(...parts)),
                refresh(),
            ]);
            return { ok: true, value };
        } catch (caught) {
            setError(caught);
            return { ok: false, error: caught };
        } finally {
            setBusy(null);
        }
    }

    return { run, busy, error, setError };
}

export function notBuiltError(): SupportError {
    return new SupportError(404, {});
}

export function putTicket(session: Session, id: string, body: TicketUpdate): Promise<TicketSummary> {
    return supportRequest<TicketSummary>(session, "PUT", ticketPath(id), body);
}

export function useProjects() {
    return useSupportQuery<Project[]>(["projects"], "/admin/support/projects", { staleTime: 5 * 60_000, select: projectsOf });
}

export function projectName(projects: Project[] | undefined, id: string | null | undefined): string {
    if (!id) return "No project";
    return projects?.find((project) => project.id === id)?.name ?? shortId(id);
}

export function shortId(id: string): string {
    return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

export function isBundles(project: Project | undefined): boolean {
    return project?.release_source === "oneclient_bundles";
}

export function useNow(interval = 30_000): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), interval);
        return () => window.clearInterval(timer);
    }, [interval]);
    return now;
}

export function useCanWrite(): boolean {
    const { ticket, access, removed } = useTicket();
    return !removed && ticket.view === "full" && ticket.can_manage && access.manage;
}
