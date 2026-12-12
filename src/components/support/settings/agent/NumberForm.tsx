import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { UnitInput, formatWithUnit, type Unit } from "@/components/unit-input";
import { ChangeList, Field, SaveDialog, useSaveFlow } from "@/components/support/settings/agent/common";
import { getPath, mergePatches, patchFor, useSaveAgent, type AgentConfig, type Patch } from "@/components/support/settings/agent/data";

export interface NumberSpec {
    path: string;
    label: string;
    help?: ReactNode;
    units: Unit[];
    suffix?: string;
}

export function show(value: number, spec: NumberSpec): string {
    const text = formatWithUnit(value, spec.units);
    return spec.suffix ? `${text} ${spec.suffix}` : text;
}

export function NumberForm({
    config,
    fields,
    canEdit,
    saveLabel,
    focused,
    columns = "sm:grid-cols-2 lg:grid-cols-3",
    footer,
}: {
    config: AgentConfig;
    fields: NumberSpec[];
    canEdit: boolean;
    saveLabel: string;
    focused: string | null;
    columns?: string;
    footer?: ReactNode;
}) {
    const [draft, setDraft] = useState<Record<string, number | null>>({});
    const save = useSaveAgent();
    const flow = useSaveFlow<Patch>();

    const current = (path: string) => getPath(config, path) as number;
    const changed = fields.filter((field) => field.path in draft && draft[field.path] !== current(field.path));
    const invalid = changed.some((field) => draft[field.path] === null || draft[field.path] === 0);

    const set = (path: string, value: number | null) => {
        setDraft((previous) => {
            const { [path]: _, ...rest } = previous;
            return value === current(path) ? rest : { ...rest, [path]: value };
        });
    };

    const start = () => {
        flow.start(mergePatches(...changed.map((field) => patchFor(field.path, draft[field.path]))));
    };

    const confirm = (reason: string) => {
        if (!flow.pending) return;
        save.mutate(
            { patch: flow.pending, reason },
            {
                onSuccess: () => {
                    flow.close();
                    setDraft({});
                    toast.success("Saved. The change is in History.");
                },
            },
        );
    };

    return (
        <div className="flex flex-col gap-4">
            <div className={cn("grid grid-cols-1 gap-4", columns)}>
                {fields.map((field) => {
                    const setting = `support_agent.${field.path}`;
                    const id = `number-${field.path}`;
                    const value = current(field.path);
                    return (
                        <Field
                            key={field.path}
                            label={field.label}
                            htmlFor={canEdit ? id : undefined}
                            help={field.help}
                            setting={setting}
                            highlight={focused === setting}
                        >
                            {canEdit ? (
                                <UnitInput
                                    id={id}
                                    value={field.path in draft ? draft[field.path] : value}
                                    onChange={(next) => set(field.path, next)}
                                    units={field.units}
                                />
                            ) : (
                                <p className="flex h-8 items-center rounded-lg border bg-muted/40 px-2.5 text-sm tabular-nums">{show(value, field)}</p>
                            )}
                        </Field>
                    );
                })}
            </div>
            {footer}
            {canEdit && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {changed.length > 0 && (
                        <Button variant="ghost" onClick={() => setDraft({})}>
                            Reset
                        </Button>
                    )}
                    <Button onClick={start} disabled={!changed.length || invalid}>
                        {saveLabel}
                    </Button>
                </div>
            )}
            <SaveDialog
                open={flow.open}
                onOpenChange={flow.onOpenChange}
                title={saveLabel}
                description={`${changed.length} ${changed.length === 1 ? "change" : "changes"}.`}
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            >
                <ChangeList
                    rows={changed.map((field) => ({
                        label: field.label,
                        before: show(current(field.path), field),
                        after: show(draft[field.path] ?? 0, field),
                    }))}
                />
            </SaveDialog>
        </div>
    );
}
