import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { useAdminMutation, useAdminQuery } from "@/lib/store-api";
import { cn } from "@/lib/utils";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge, ErrorBanner, Field, PayloadPreview, inputClass } from "@/components/store/shared";

export const Route = createFileRoute("/settings")({
    component: SettingsPage,
});

/** Sections of numbers; rendered from whatever the backend sends, so new fields just appear. */
type Settings = Record<string, Record<string, number>>;

/** The backend's doc comments, for the fields that need one. */
const HELP: Record<string, string> = {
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
};

const label = (key: string) => {
    const words = key.replace(/_(secs|bytes)$/, "").replaceAll("_", " ");
    return words[0].toUpperCase() + words.slice(1);
};

/** A readable gloss under the raw number, for seconds and bytes. */
function gloss(key: string, value: number): string | undefined {
    if (key.endsWith("_secs")) {
        const units: [number, string][] = [
            [86_400, "day"],
            [3_600, "hour"],
            [60, "minute"],
            [1, "second"],
        ];
        const [size, unit] = units.find(([size]) => value >= size && value % size === 0) ?? [1, "second"];
        const n = value / size;
        return `seconds · ${n} ${unit}${n === 1 ? "" : "s"}`;
    }
    if (key.endsWith("_bytes")) {
        const units = ["B", "KiB", "MiB", "GiB", "TiB"];
        let n = value;
        let i = 0;
        while (n >= 1024 && i < units.length - 1) {
            n /= 1024;
            i++;
        }
        return `bytes · ${Number(n.toFixed(2))} ${units[i]}`;
    }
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
    const [draft, setDraft] = useState<Record<string, string>>({});

    // Only what changed goes out: the backend applies a JSON merge patch.
    const patch: Settings = {};
    let count = 0;
    for (const [path, raw] of Object.entries(draft)) {
        const [section, key] = path.split(".");
        if (raw.trim() === "" || Number(raw) === current[section][key]) continue;
        (patch[section] ??= {})[key] = Number(raw);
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
                save.mutate(undefined, {
                    onSuccess: () => toast.success(`Saved ${count} setting${count === 1 ? "" : "s"}`),
                });
            }}
            className="flex flex-col gap-6"
        >
            {Object.entries(current).map(([section, fields]) => (
                <Card key={section}>
                    <CardHeader>
                        <CardTitle>{label(section)}</CardTitle>
                        {SECTIONS[section] && <CardDescription>{SECTIONS[section]}</CardDescription>}
                    </CardHeader>
                    <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {Object.entries(fields).map(([key, value]) => {
                            const path = `${section}.${key}`;
                            const shown = draft[path] ?? String(value);
                            const dirty = shown.trim() !== "" && Number(shown) !== value;
                            return (
                                <Field
                                    key={key}
                                    label={
                                        <span className="flex items-center gap-2">
                                            {label(key)}
                                            {dirty && <Badge tone="blue">Changed</Badge>}
                                        </span>
                                    }
                                    help={[gloss(key, Number(shown)), HELP[path]].filter(Boolean).join(" · ")}
                                >
                                    <input
                                        type="number"
                                        min={0}
                                        step={1}
                                        value={shown}
                                        onChange={(event) => setDraft({ ...draft, [path]: event.target.value })}
                                        className={cn(inputClass, dirty && "border-primary")}
                                    />
                                </Field>
                            );
                        })}
                    </CardContent>
                </Card>
            ))}
            <PayloadPreview body={patch} />

            {(count > 0 || save.error) && (
                <div className="sticky bottom-4 z-10 flex flex-col gap-3 rounded-xl border bg-popover p-3 shadow-lg">
                    <ErrorBanner error={save.error} />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-sm" aria-live="polite">
                            {count} unsaved change{count === 1 ? "" : "s"}
                        </span>
                        <div className="flex gap-2">
                            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setDraft({})}>
                                Discard
                            </Button>
                            <Button type="submit" disabled={!count || save.isPending}>
                                <Save />
                                {save.isPending ? "Saving…" : "Save changes"}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </form>
    );
}
