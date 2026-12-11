import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChangeList, SaveDialog } from "@/components/support/settings/agent/common";
import { getPath, mergePatches, patchFor, useSaveAgent, type AgentConfig, type Patch } from "@/components/support/settings/agent/data";
import { NumField } from "@/components/support/settings/agent/ui";

export interface NumSpec {
    path: string;
    label: string;
    suffix: string;
    help?: string;
    factor?: number;
    min?: number;
}

export function useNumbers(config: AgentConfig, specs: NumSpec[]) {
    const [draft, setDraft] = useState<Record<string, string>>({});
    const stored = (spec: NumSpec) => Number(getPath(config, spec.path) ?? 0);
    const shown = (spec: NumSpec) => String(Math.round((stored(spec) / (spec.factor ?? 1)) * 100) / 100);
    const text = (spec: NumSpec) => (spec.path in draft ? draft[spec.path] : shown(spec));
    const parsed = (spec: NumSpec) => (text(spec) === "" ? null : Number(text(spec)) * (spec.factor ?? 1));
    const changed = specs.filter((spec) => spec.path in draft && parsed(spec) !== stored(spec));
    const bad = (spec: NumSpec) => {
        const value = parsed(spec);
        return value === null || !Number.isFinite(value) || value < (spec.min ?? 1);
    };
    return {
        text,
        set: (spec: NumSpec, value: string) => setDraft((previous) => ({ ...previous, [spec.path]: value })),
        changed,
        bad,
        invalid: changed.some(bad),
        reset: () => setDraft({}),
        patch: (): Patch => mergePatches(...changed.map((spec) => patchFor(spec.path, parsed(spec)))),
        rows: () =>
            changed.map((spec) => ({
                label: spec.label,
                before: `${shown(spec)} ${spec.suffix}`.trim(),
                after: `${text(spec)} ${spec.suffix}`.trim(),
            })),
    };
}

export type Numbers = ReturnType<typeof useNumbers>;

export function NumberFields({
    form,
    specs,
    canEdit,
    focused,
    idPrefix,
}: {
    form: Numbers;
    specs: NumSpec[];
    canEdit: boolean;
    focused?: string | null;
    idPrefix: string;
}) {
    return (
        <>
            {specs.map((spec) => (
                <NumField
                    key={spec.path}
                    id={`${idPrefix}-${spec.path}`}
                    label={spec.label}
                    help={spec.help}
                    suffix={spec.suffix}
                    value={form.text(spec)}
                    onChange={(value) => form.set(spec, value)}
                    disabled={!canEdit}
                    invalid={form.changed.includes(spec) && form.bad(spec)}
                    setting={`support_agent.${spec.path}`}
                    highlight={focused === `support_agent.${spec.path}`}
                />
            ))}
        </>
    );
}

export function SaveNumbers({
    form,
    label,
    canEdit,
    always,
    extraPatch,
    extraRows,
    dirtyExtra,
    onSaved,
}: {
    form: Numbers;
    label: string;
    canEdit: boolean;
    always?: boolean;
    extraPatch?: Patch;
    extraRows?: { label: string; before: string; after: string }[];
    dirtyExtra?: boolean;
    onSaved?: () => void;
}) {
    const [open, setOpen] = useState(false);
    const save = useSaveAgent();
    const dirty = form.changed.length > 0 || !!dirtyExtra;
    if (!canEdit || (!always && !dirty)) return null;
    const confirm = (reason: string) => {
        const patch = mergePatches(form.patch(), extraPatch ?? {});
        save.mutate(
            { patch, reason },
            {
                onSuccess: () => {
                    setOpen(false);
                    form.reset();
                    onSaved?.();
                    toast.success("Saved. The change is in History.");
                },
            },
        );
    };
    return (
        <div className="mt-3 flex items-center justify-end gap-2">
            {dirty && (
                <Button variant="ghost" size="sm" onClick={form.reset}>
                    Reset
                </Button>
            )}
            <Button
                size="sm"
                disabled={form.invalid}
                onClick={() => {
                    if (dirty) setOpen(true);
                    else toast("Nothing has changed yet.");
                }}
            >
                {label}
            </Button>
            <SaveDialog
                open={open}
                onOpenChange={setOpen}
                title={label}
                description={`${form.changed.length + (extraRows?.length ?? 0)} ${form.changed.length + (extraRows?.length ?? 0) === 1 ? "change" : "changes"}.`}
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            >
                <ChangeList rows={[...form.rows(), ...(extraRows ?? [])]} />
            </SaveDialog>
        </div>
    );
}
