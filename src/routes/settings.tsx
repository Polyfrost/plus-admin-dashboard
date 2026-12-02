import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { useAdminMutation, useAdminQuery } from "@/lib/store-api";
import { cn } from "@/lib/utils";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BYTE_UNITS, COUNT_UNITS, UNIT_SUFFIX, UnitInput, formatWithUnit, unitsForKey } from "@/components/unit-input";
import { Badge, ErrorBanner, PayloadPreview, Toggle } from "@/components/store/shared";

export const Route = createFileRoute("/settings")({
    component: SettingsPage,
});

/** Sections of numbers and switches; rendered from whatever the backend sends, so new fields just appear. */
type Settings = Record<string, Record<string, number | boolean>>;
/** A field's new value; null while what's typed can't be saved. */
type Draft = Record<string, number | boolean | null>;

/** The backend's doc comments, for the fields that need one. */
const HELP: Record<string, string> = {
    "cluster_sharing.enabled": "Off turns every sync and share request away",
    "perf.profiles_enabled": "Off drops uploaded performance profiles unread",
    "cluster_sharing.max_payload_bytes": "The largest a single instance may be",
    "cluster_sharing.max_account_bytes": "Everything a player syncs and shares, together",
    "cluster_sharing.public_share_ttl_secs": "How long a public share lasts after it was last downloaded or updated",
    "cluster_sharing.large_write_bytes": "Writes over this size also count against the large-writes limit",
    "cluster_sharing.max_tombstones": "Deleted instances remembered per player, so other devices learn of it",
    "chat.max_message_length": "For group, DM and party chat messages",
    "chat.special_chat_cooldown_secs": "Between one player's messages to a Special Chat target",
    "referrals.redeem_window_secs": "How long after first logging in a player may use a friend's code",
};

const SECTIONS: Record<string, string> = {
    cluster_sharing: "OneClient cloud sync and share codes. Served to every player.",
    chat: "Social chat limits.",
    outfits: "Wardrobe limits per player.",
    referrals: "Friend referral codes.",
    perf: "Performance reports sent by the mod.",
};

const label = (key: string) => {
    const words = key.replace(UNIT_SUFFIX, "").replaceAll("_", " ");
    return words[0].toUpperCase() + words.slice(1);
};

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Numbers are grouped by what they measure, in this order. */
const KINDS = ["Sizes", "Durations", "Limits"];

function kindOf(key: string) {
    const units = unitsForKey(key);
    return units === BYTE_UNITS ? "Sizes" : units === COUNT_UNITS ? "Limits" : "Durations";
}

function SettingsPage() {
    const settings = useAdminQuery<Settings>("/v1/admin/settings");

    return (
        <Page>
            <PageHeader
                title="Server settings"
                description="Limits that apply straight away, without a restart. They're kept in a file on the backend, so with several instances only the one that answered changes."
            />
            <ErrorBanner error={settings.error} />
            {settings.isPending && (
                <div className="flex flex-col gap-4" role="status" aria-label="Loading settings">
                    <Skeleton className="h-48" />
                    <Skeleton className="h-32" />
                </div>
            )}
            {/* Remounted on every save so the form starts from what is now in force. */}
            {settings.data && <SettingsForm key={settings.dataUpdatedAt} current={settings.data} />}
        </Page>
    );
}

function SettingsForm({ current }: { current: Settings }) {
    const [draft, setDraft] = useState<Draft>({});
    const original = (path: string) => {
        const [section, key] = path.split(".");
        return current[section][key];
    };
    const set = (path: string, next: number | boolean | null) => {
        const { [path]: _, ...rest } = draft;
        setDraft(next === original(path) ? rest : { ...rest, [path]: next });
    };

    // Only what changed goes out: the backend applies a JSON merge patch.
    const patch: Settings = {};
    let count = 0;
    let invalid = 0;
    for (const [path, value] of Object.entries(draft)) {
        if (value === null) {
            invalid++;
            continue;
        }
        const [section, key] = path.split(".");
        (patch[section] ??= {})[key] = value;
        count++;
    }

    const save = useAdminMutation<void>(() => ({
        method: "PATCH",
        path: "/v1/admin/settings",
        body: patch,
    }));

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                if (!count || invalid) return;
                save.mutate(undefined, {
                    onSuccess: () => toast.success(`Saved ${plural(count, "setting")}`),
                });
            }}
            className="flex flex-col gap-6"
        >
            {Object.entries(current).map(([section, fields]) => {
                const entries = Object.entries(fields);
                const switches = entries.filter(([, value]) => typeof value === "boolean");
                const numbers = entries.filter(([, value]) => typeof value === "number");
                const groups = KINDS.map((title) => ({
                    title,
                    keys: numbers.map(([key]) => key).filter((key) => kindOf(key) === title),
                })).filter((group) => group.keys.length);
                const changed = Object.keys(draft).filter((path) => path.startsWith(`${section}.`)).length;
                return (
                    <Card key={section} id={section} className="scroll-mt-6">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                                {label(section)}
                                {changed > 0 && <Badge tone="blue">{plural(changed, "change")}</Badge>}
                            </CardTitle>
                            {SECTIONS[section] && <CardDescription>{SECTIONS[section]}</CardDescription>}
                        </CardHeader>
                        <CardContent className="flex flex-col gap-6">
                            {switches.length > 0 && (
                                <div className="flex flex-wrap gap-x-8 gap-y-4">
                                    {switches.map(([key, value]) => {
                                        const path = `${section}.${key}`;
                                        const checked = (draft[path] as boolean | undefined) ?? (value as boolean);
                                        return (
                                            <Toggle
                                                key={key}
                                                label={
                                                    <span className="flex items-center gap-2 font-medium">
                                                        {label(key)}
                                                        {checked !== value && <Badge tone="blue">Changed</Badge>}
                                                    </span>
                                                }
                                                description={HELP[path]}
                                                checked={checked}
                                                onChange={(next) => set(path, next)}
                                            />
                                        );
                                    })}
                                </div>
                            )}
                            {groups.map((group) => (
                                <fieldset key={group.title} className="flex flex-col gap-3">
                                    {groups.length > 1 && (
                                        <legend className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                            {group.title}
                                        </legend>
                                    )}
                                    <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
                                        {group.keys.map((key) => {
                                            const path = `${section}.${key}`;
                                            return (
                                                <NumberSetting
                                                    key={key}
                                                    name={key}
                                                    help={HELP[path]}
                                                    original={fields[key] as number}
                                                    value={path in draft ? (draft[path] as number | null) : (fields[key] as number)}
                                                    onChange={(next) => set(path, next)}
                                                />
                                            );
                                        })}
                                    </div>
                                </fieldset>
                            ))}
                        </CardContent>
                    </Card>
                );
            })}
            <PayloadPreview body={patch} />

            {(count > 0 || invalid > 0 || save.error) && (
                <div className="sticky bottom-4 z-10 flex flex-col gap-3 rounded-xl border bg-popover p-3 shadow-lg">
                    <ErrorBanner error={save.error} />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-sm" aria-live="polite">
                            {plural(count, "unsaved change")}
                            {invalid > 0 && <span className="text-destructive"> · {plural(invalid, "field")} to fix first</span>}
                        </span>
                        <div className="flex gap-2">
                            <Button variant="outline" disabled={save.isPending} onClick={() => setDraft({})}>
                                Discard all
                            </Button>
                            <Button type="submit" disabled={!count || invalid > 0 || save.isPending}>
                                <Save />
                                {save.isPending ? "Saving…" : `Save ${plural(count, "change")}`}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </form>
    );
}

function NumberSetting({
    name,
    help,
    original,
    value,
    onChange,
}: {
    name: string;
    help?: string;
    original: number;
    value: number | null;
    onChange: (next: number | null) => void;
}) {
    const id = useId();
    const units = unitsForKey(name);
    const was = formatWithUnit(original, units);
    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex min-h-6 items-center gap-2">
                <label htmlFor={id} className="text-sm font-medium">
                    {label(name)}
                </label>
                {value !== original && (
                    <>
                        <Badge tone="blue">Changed</Badge>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant="ghost"
                                    size="icon-xs"
                                    onClick={() => onChange(original)}
                                    aria-label={`Reset ${label(name).toLowerCase()} to ${was}`}
                                    className="ml-auto text-muted-foreground"
                                >
                                    <RotateCcw />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>Reset to {was}</TooltipContent>
                        </Tooltip>
                    </>
                )}
            </div>
            <UnitInput
                id={id}
                value={value}
                onChange={onChange}
                units={units}
                className={cn(value !== original && "[&_input]:border-primary")}
            />
            {help && <p className="text-xs text-muted-foreground">{help}</p>}
        </div>
    );
}
