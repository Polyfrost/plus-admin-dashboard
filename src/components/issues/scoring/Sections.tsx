import { useId, useState } from "react";
import { Bot, CalendarClock, Gauge, Hourglass, Layers, Plus, Tags, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Card, Head, NumField } from "@/components/support/settings/agent/ui";
import type { ScoringDraft } from "@/components/issues/scoring/draft";
import { AI_FIELDS, BAND_FIELDS, IDLE_FIELDS, LABEL_LISTS, WEIGHT_GROUPS, WINDOW_FIELD, type NumSpec } from "@/components/issues/scoring/specs";

function Fields({ draft, specs, canEdit, prefix, className }: { draft: ScoringDraft; specs: NumSpec[]; canEdit: boolean; prefix: string; className?: string }) {
    return (
        <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2", className)}>
            {specs.map((spec) => (
                <NumField
                    key={spec.path}
                    id={`${prefix}-${spec.path}`}
                    label={spec.label}
                    help={draft.error(spec.path) ?? spec.help}
                    suffix={spec.suffix}
                    value={draft.text(spec.path)}
                    onChange={(value) => draft.setText(spec.path, value)}
                    disabled={!canEdit}
                    invalid={draft.error(spec.path) !== null}
                    setting={spec.path}
                    decimal={spec.decimal}
                />
            ))}
        </div>
    );
}

export function WeightsCard({ draft, canEdit }: { draft: ScoringDraft; canEdit: boolean }) {
    return (
        <Card>
            <Head icon={<Layers />} title="Weights" />
            <p className="mt-1 text-[13px] text-muted-foreground">Points each signal adds to an issue's score.</p>
            <div className="mt-3 flex flex-col gap-4">
                {WEIGHT_GROUPS.map((group) => (
                    <div key={group.id} className="flex flex-col gap-2 border-t pt-3 first:border-t-0 first:pt-0" data-group={group.id}>
                        <div className="flex flex-col gap-0.5">
                            <span className="text-[13px] font-medium">{group.title}</span>
                            {group.note && <span className="text-xs text-muted-foreground">{group.note}</span>}
                        </div>
                        <Fields draft={draft} specs={group.fields} canEdit={canEdit} prefix="w" className={group.fields.length === 3 ? "sm:grid-cols-3" : group.fields.length === 4 ? "sm:grid-cols-4" : undefined} />
                    </div>
                ))}
            </div>
        </Card>
    );
}

export function IdleCard({ draft, canEdit }: { draft: ScoringDraft; canEdit: boolean }) {
    return (
        <Card>
            <Head icon={<Hourglass />} title="Idle steps" />
            <p className="mt-1 text-[13px] text-muted-foreground">Issues nobody has touched lose points, in two steps.</p>
            <Fields draft={draft} specs={IDLE_FIELDS} canEdit={canEdit} prefix="idle" className="mt-3" />
        </Card>
    );
}

export function BandsCard({ draft, canEdit }: { draft: ScoringDraft; canEdit: boolean }) {
    const p2 = draft.text("bands.p2");
    return (
        <Card>
            <Head icon={<Gauge />} title="Bands" />
            <p className="mt-1 text-[13px] text-muted-foreground">The score an issue needs to reach each band.</p>
            <Fields draft={draft} specs={BAND_FIELDS} canEdit={canEdit} prefix="band" className="mt-3 sm:grid-cols-4" />
            <div className="mt-2 flex min-w-0 flex-col gap-1.5">
                <span className="text-sm font-medium">P3</span>
                <span className="flex h-7 items-center rounded-lg border border-dashed border-input px-2.5 text-[13px] text-muted-foreground">
                    Under {p2 || "P2"}
                </span>
            </div>
        </Card>
    );
}

export function WindowCard({ draft, canEdit }: { draft: ScoringDraft; canEdit: boolean }) {
    return (
        <Card>
            <Head icon={<CalendarClock />} title="Regressions" />
            <Fields draft={draft} specs={[WINDOW_FIELD]} canEdit={canEdit} prefix="window" className="mt-3 sm:grid-cols-1" />
        </Card>
    );
}

function TagList({
    title,
    help,
    values,
    original,
    canEdit,
    onChange,
}: {
    title: string;
    help: string;
    values: string[];
    original: string[];
    canEdit: boolean;
    onChange: (values: string[]) => void;
}) {
    const [entry, setEntry] = useState("");
    const id = useId();
    const add = () => {
        const value = entry.trim();
        if (!value) return;
        if (!values.some((item) => item.toLowerCase() === value.toLowerCase())) onChange([...values, value]);
        setEntry("");
    };
    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={id} className="text-sm font-medium">
                {title}
            </label>
            <div className="flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-input px-2 py-1.5">
                {values.length === 0 && <span className="px-1 text-xs text-muted-foreground">No labels</span>}
                {values.map((item) => (
                    <span
                        key={item}
                        className={cn(
                            "inline-flex h-[22px] max-w-full items-center gap-1 rounded-md bg-muted px-2 text-xs",
                            !original.includes(item) && "bg-emerald-500/15",
                        )}
                    >
                        <span className="truncate">{item}</span>
                        {canEdit && (
                            <button
                                type="button"
                                aria-label={`Remove ${item}`}
                                className="text-muted-foreground hover:text-foreground"
                                onClick={() => onChange(values.filter((value) => value !== item))}
                            >
                                <X className="size-3" />
                            </button>
                        )}
                    </span>
                ))}
            </div>
            {canEdit && (
                <form
                    className="flex gap-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        add();
                    }}
                >
                    <Input id={id} value={entry} onChange={(event) => setEntry(event.target.value)} placeholder="Add a label" maxLength={100} />
                    <Button type="submit" variant="outline" disabled={!entry.trim()}>
                        <Plus />
                        Add
                    </Button>
                </form>
            )}
            <p className="text-xs text-muted-foreground">{help}</p>
        </div>
    );
}

export function LabelsCard({ draft, original, canEdit }: { draft: ScoringDraft; original: Record<string, string[]>; canEdit: boolean }) {
    return (
        <Card>
            <Head icon={<Tags />} title="Label map" />
            <p className="mt-1 text-[13px] text-muted-foreground">Which GitHub labels mean what. Case doesn't matter.</p>
            <div className="mt-3 flex flex-col gap-4">
                {LABEL_LISTS.map((entry) => (
                    <TagList
                        key={entry.key}
                        title={entry.title}
                        help={entry.help}
                        values={draft.list(entry.key)}
                        original={original[entry.key] ?? []}
                        canEdit={canEdit}
                        onChange={(values) => draft.setList(entry.key, values)}
                    />
                ))}
            </div>
        </Card>
    );
}

export function GuessCard({ draft, model, canEdit }: { draft: ScoringDraft; model: string; canEdit: boolean }) {
    const id = useId();
    return (
        <Card>
            <Head icon={<Bot />} title="Guesses" />
            <p className="mt-1 text-[13px] text-muted-foreground">Haiku reads new issues and guesses severity and data loss. Maintainers can override it.</p>
            <div className="mt-3 flex items-center gap-3">
                <Switch id={id} checked={draft.enabled} onCheckedChange={draft.setEnabled} disabled={!canEdit} />
                <label htmlFor={id} className="text-sm font-medium">
                    Guess severity and data loss
                </label>
            </div>
            {!draft.enabled && <p className="mt-1.5 text-xs text-muted-foreground">New issues score as unknown. Existing guesses stay.</p>}
            <Fields draft={draft} specs={AI_FIELDS} canEdit={canEdit} prefix="ai" className="mt-3 sm:grid-cols-3" />
            <div className="mt-3 flex min-w-0 flex-col gap-1.5">
                <span className="text-sm font-medium">Model</span>
                <span className="flex h-7 items-center rounded-lg border border-dashed border-input px-2.5 font-mono text-[13px] text-muted-foreground">
                    {model}
                </span>
                <span className="text-xs text-muted-foreground">Follows the support agent's Haiku model.</span>
            </div>
        </Card>
    );
}
