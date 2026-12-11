import { useEffect, useId, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { MODE_HINTS, MODE_LABELS } from "@/lib/support/copy";
import type { AgentMode } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Chip, ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";

export const MODES: AgentMode[] = ["off", "shadow", "draft", "send"];

export const SEND_LOCKED = "Send needs Administrator. Off, shadow and draft are yours to change.";

export function Panel({
    title,
    icon,
    description,
    actions,
    children,
    className,
    setting,
    highlight,
}: {
    title: ReactNode;
    icon?: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
    className?: string;
    setting?: string;
    highlight?: boolean;
}) {
    return (
        <section
            data-setting={setting}
            className={cn(
                "flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground",
                highlight && "ring-2 ring-primary",
                className,
            )}
        >
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-1">
                    <h2 className="flex items-center gap-2 text-base font-medium [&>svg]:size-4 [&>svg]:shrink-0">
                        {icon}
                        {title}
                    </h2>
                    {description && <p className="text-sm text-muted-foreground">{description}</p>}
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
            {children}
        </section>
    );
}

export function GateChip({ admin }: { admin: boolean }) {
    return (
        <Chip tone="muted" icon={<Lock />}>
            {admin ? "Needs Administrator" : "Manage support"}
        </Chip>
    );
}

export function Field({
    label,
    htmlFor,
    help,
    children,
    className,
    setting,
    highlight,
}: {
    label: ReactNode;
    htmlFor?: string;
    help?: ReactNode;
    children: ReactNode;
    className?: string;
    setting?: string;
    highlight?: boolean;
}) {
    return (
        <div
            data-setting={setting}
            className={cn("flex min-w-0 flex-col gap-1.5 rounded-md", highlight && "ring-2 ring-primary ring-offset-4 ring-offset-card", className)}
        >
            <Label htmlFor={htmlFor}>{label}</Label>
            {children}
            {help && <p className="text-xs text-muted-foreground">{help}</p>}
        </div>
    );
}

const MODE_TONES: Record<AgentMode, "muted" | "default" | "info" | "success"> = {
    off: "muted",
    shadow: "default",
    draft: "info",
    send: "success",
};

export function ModeChip({ mode, className }: { mode: AgentMode; className?: string }) {
    return (
        <Chip tone={MODE_TONES[mode]} className={className}>
            {MODE_LABELS[mode]}
        </Chip>
    );
}

export function ModePicker({
    value,
    onChange,
    canEdit,
    canSend,
    label,
}: {
    value: AgentMode;
    onChange: (mode: AgentMode) => void;
    canEdit: boolean;
    canSend: boolean;
    label: string;
}) {
    return (
        <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={value}
            onValueChange={(next) => {
                if (next && next !== value) onChange(next as AgentMode);
            }}
            aria-label={label}
            disabled={!canEdit}
        >
            {MODES.map((mode) => {
                const locked = mode === "send" && !canSend && value !== "send";
                return (
                    <ToggleGroupItem
                        key={mode}
                        value={mode}
                        disabled={!canEdit || locked}
                        title={locked ? SEND_LOCKED : MODE_HINTS[mode]}
                        className={cn(
                            "px-2.5",
                            mode === "send" && value === "send" && "data-[state=on]:text-emerald-700 dark:data-[state=on]:text-emerald-300",
                            mode === "draft" && value === "draft" && "data-[state=on]:text-sky-700 dark:data-[state=on]:text-sky-300",
                        )}
                    >
                        {locked && <Lock aria-hidden />}
                        {MODE_LABELS[mode]}
                    </ToggleGroupItem>
                );
            })}
        </ToggleGroup>
    );
}

export function SaveDialog({
    open,
    onOpenChange,
    title,
    description,
    children,
    confirmLabel = "Save",
    destructive,
    busy,
    error,
    onConfirm,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: ReactNode;
    description?: ReactNode;
    children?: ReactNode;
    confirmLabel?: string;
    destructive?: boolean;
    busy: boolean;
    error: unknown;
    onConfirm: (reason: string) => void;
}) {
    const [reason, setReason] = useState("");
    const id = useId();
    useEffect(() => {
        if (open) setReason("");
    }, [open]);
    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={480}
            title={title}
            description={description}
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button type="submit" form={`${id}-form`} variant={destructive ? "destructive" : "default"} disabled={busy}>
                        {busy && <Spinner />}
                        {confirmLabel}
                    </Button>
                </>
            }
        >
            {children}
            <form
                id={`${id}-form`}
                className="flex flex-col gap-1.5"
                onSubmit={(event) => {
                    event.preventDefault();
                    onConfirm(reason);
                }}
            >
                <Label htmlFor={`${id}-reason`}>Reason (optional)</Label>
                <Input
                    id={`${id}-reason`}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Why you're changing it"
                    maxLength={500}
                />
                <p className="text-xs text-muted-foreground">Every change goes to History with your name.</p>
            </form>
            <ErrorNote error={error} />
        </InsetDialog>
    );
}

export function ChangeList({ rows }: { rows: { label: ReactNode; before: ReactNode; after: ReactNode }[] }) {
    if (!rows.length) return null;
    return (
        <ul className="flex flex-col divide-y rounded-md border text-sm">
            {rows.map((row, index) => (
                <li key={index} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
                    <span className="min-w-0 font-medium">{row.label}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-muted-foreground tabular-nums">
                        <span className="line-through decoration-muted-foreground/60">{row.before}</span>
                        <span aria-hidden>→</span>
                        <span className="text-foreground">{row.after}</span>
                    </span>
                </li>
            ))}
        </ul>
    );
}

export function useSaveFlow<T>() {
    const [pending, setPending] = useState<T | null>(null);
    return {
        pending,
        open: pending !== null,
        start: (value: T) => setPending(value),
        close: () => setPending(null),
        onOpenChange: (open: boolean) => {
            if (!open) setPending(null);
        },
    };
}
