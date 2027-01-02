import { Bot, Check, Lock } from "lucide-react";
import { toast } from "sonner";
import { errorText, supportRequest, useSupportMutation } from "@/lib/support/api";
import type { IncidentStatus } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { matchHasProblem, type IncidentUpdate, type IncidentView } from "@/components/support/incidents/fields";

export function IncidentStatusBadge({ status, className }: { status: IncidentStatus; className?: string }) {
    if (status === "active") {
        return (
            <span
                className={cn(
                    "inline-flex h-5 items-center gap-1 rounded-full bg-red-500/15 px-2 text-xs font-medium text-red-700 dark:text-red-300",
                    className,
                )}
            >
                <span className="size-1.5 rounded-full bg-current" aria-hidden />
                Active
            </span>
        );
    }
    if (status === "fixed") {
        return (
            <span
                className={cn(
                    "inline-flex h-5 items-center gap-1 rounded-full bg-emerald-500/15 px-2 text-xs font-medium text-emerald-700 dark:text-emerald-300",
                    className,
                )}
            >
                <Check className="size-3" aria-hidden />
                Fixed
            </span>
        );
    }
    return (
        <span className={cn("inline-flex h-5 items-center rounded-full border px-2 text-xs font-medium", className)}>
            Closed
        </span>
    );
}

export function OutageBadge() {
    return (
        <span className="inline-flex h-5 shrink-0 items-center rounded-md bg-red-500/15 px-1.5 text-xs font-medium text-red-700 dark:text-red-300">
            Outage
        </span>
    );
}

export function useUpdateIncident() {
    return useSupportMutation(
        (session, input: { id: string; body: IncidentUpdate }) =>
            supportRequest<IncidentView>(session, "PUT", `/admin/support/incidents/${input.id}`, input.body),
        [["incidents"], ["incident"], ["needs-you"]],
    );
}

export function BannerSwitch({
    incident,
    canEdit,
    showLabel,
}: {
    incident: IncidentView;
    canEdit: boolean;
    showLabel?: boolean;
}) {
    const update = useUpdateIncident();
    const id = `banner-${incident.id}`;
    const checked = incident.outage ? true : update.isPending && update.variables ? !!update.variables.body.show_banner : incident.show_banner;

    const toggle = (value: boolean) => {
        update.mutate(
            { id: incident.id, body: { show_banner: value } },
            {
                onSuccess: () =>
                    toast.success(
                        value
                            ? "Banner on. Players see the warning before they send."
                            : incident.match && matchHasProblem(incident.match)
                              ? "Banner off. Matching tickets still join and get the public message."
                              : "Banner off.",
                    ),
                onError: (error) => toast.error(errorText(error)),
            },
        );
    };

    return (
        <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
            <Switch
                id={id}
                checked={checked}
                disabled={incident.outage || !canEdit || update.isPending}
                onCheckedChange={toggle}
                aria-label="Show banner"
            />
            {showLabel && (
                <label htmlFor={id} className="text-sm">
                    Show banner
                </label>
            )}
            {incident.outage && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock className="size-3" aria-hidden />
                    Always on for outages
                </span>
            )}
        </span>
    );
}

export function StaffAvatar({
    name,
    status,
    className,
}: {
    name: string | null | undefined;
    status?: "on" | "away";
    className?: string;
}) {
    return (
        <span
            aria-hidden
            className={cn(
                "relative inline-grid size-5 shrink-0 place-items-center rounded-[4px] bg-muted text-[10px] font-semibold text-foreground uppercase",
                className,
            )}
        >
            {(name ?? "?").slice(0, 2)}
            {status && (
                <span
                    className={cn(
                        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-background",
                        status === "away" ? "bg-amber-400" : "bg-emerald-400",
                    )}
                />
            )}
        </span>
    );
}

export function AgentAvatar({ className }: { className?: string }) {
    return (
        <span
            aria-hidden
            className={cn(
                "inline-grid size-5 shrink-0 place-items-center rounded-md bg-violet-500/20 text-violet-700 dark:text-violet-300",
                className,
            )}
        >
            <Bot className="size-3" />
        </span>
    );
}
