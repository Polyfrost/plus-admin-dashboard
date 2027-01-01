import { useMemo, useState } from "react";
import { Bot, Folder, Hash, MessageSquareReply, Shield } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DiscordMark, ErrorNote, NotBuilt, QueryState, Spinner, Tag } from "@/components/support/shared";
import { SupportError, isSupportError, supportRequest, useInvalidateSupport, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import type { PointerMode, PointerSettings } from "@/lib/support/types";
import { SectionCard, SectionHead } from "@/components/support/settings/knowledge/SectionCard";
import { TagPicker, type TagOption } from "@/components/support/settings/discord/TagPicker";
import {
    botNames,
    channelNames,
    isTextChannel,
    roleNames,
    useDiscordServer,
    usePanel,
    type ServerInfo,
} from "@/components/support/settings/discord/data";

const MODES: { value: PointerMode; label: string }[] = [
    { value: "off", label: "Off" },
    { value: "shadow", label: "Shadow" },
    { value: "send", label: "Send" },
];

const channelKey = (entry: PointerSettings["channels"][number]) => `${entry.kind}:${entry.id}`;

function parseChannelKey(key: string): PointerSettings["channels"][number] {
    const [kind, id] = key.split(":");
    return { kind: kind === "category" ? "category" : "channel", id };
}

export function PointerCard({ manage }: { manage: boolean }) {
    const settings = useSupportQuery<PointerSettings>(["pointer", "settings"], "/admin/support/pointer/settings", {
        refetchOnWindowFocus: false,
    });
    const server = useDiscordServer();
    const panel = usePanel();

    return (
        <SectionCard>
            <SectionHead
                icon={<MessageSquareReply />}
                title="Chat pointer"
                right={
                    <Tag tone="gray" square icon={<DiscordMark />}>
                        Polyfrost Support 1
                    </Tag>
                }
            />
            <div className="mt-3">
                <QueryState query={settings} what="Chat pointer settings" rows={4}>
                    {settings.data && (
                        <PointerForm
                            key={settings.dataUpdatedAt}
                            initial={settings.data}
                            server={server.data}
                            serverError={server.error}
                            panelChannelId={panel.data?.channel_id ?? null}
                            manage={manage}
                        />
                    )}
                </QueryState>
            </div>
        </SectionCard>
    );
}

function ModeSwitch({ value, onChange, disabled }: { value: PointerMode; onChange: (mode: PointerMode) => void; disabled: boolean }) {
    return (
        <div role="radiogroup" aria-label="Mode" className="inline-flex h-7 shrink-0 items-center rounded-lg bg-muted p-0.5">
            {MODES.map((mode) => {
                const on = mode.value === value;
                return (
                    <button
                        key={mode.value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={disabled}
                        onClick={() => onChange(mode.value)}
                        className={cn(
                            "inline-flex h-full items-center rounded-md border border-transparent px-[9px] text-xs font-medium whitespace-nowrap text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed",
                            on && "border-input bg-background text-foreground dark:bg-input/30",
                            on && mode.value === "send" && "text-emerald-600 dark:text-emerald-400",
                        )}
                    >
                        {mode.label}
                    </button>
                );
            })}
        </div>
    );
}

function PointerForm({
    initial,
    server,
    serverError,
    panelChannelId,
    manage,
}: {
    initial: PointerSettings;
    server: ServerInfo | undefined;
    serverError: Error | null;
    panelChannelId: string | null;
    manage: boolean;
}) {
    const [form, setForm] = useState<PointerSettings>(initial);
    const [cooldown, setCooldown] = useState(String(initial.cooldown_hours));

    const invalidate = useInvalidateSupport();
    const save = useSupportMutation<PointerSettings, PointerSettings>(
        async (session, body) => {
            const saved = await supportRequest<PointerSettings>(session, "PUT", "/admin/support/pointer/settings", body);
            await invalidate("pointer", "settings");
            return saved;
        },
        [["history"]],
    );

    const channels = useMemo(() => channelNames(server), [server]);
    const roles = useMemo(() => roleNames(server), [server]);
    const bots = useMemo(() => botNames(server), [server]);

    const childCount = (id: string) => (server?.channels ?? []).filter((child) => child.parent_id === id && isTextChannel(child)).length;
    const channelsText = (count: number) => (count === 1 ? "1 channel" : `${count} channels`);

    const channelOptions = useMemo<TagOption[]>(() => {
        const list = server?.channels ?? [];
        const categories: TagOption[] = list
            .filter((channel) => channel.kind === "category" && channel.everyone_can_view)
            .map((channel) => ({
                value: `category:${channel.id}`,
                label: channel.name,
                hint: channelsText(list.filter((child) => child.parent_id === channel.id && isTextChannel(child)).length),
                icon: <Folder />,
                group: "Categories",
            }));
        const plain: TagOption[] = list
            .filter((channel) => isTextChannel(channel) && channel.everyone_can_view && channel.id !== panelChannelId)
            .map((channel) => ({ value: `channel:${channel.id}`, label: channel.name, icon: <Hash />, group: "Channels" }));
        return [...categories, ...plain];
    }, [server, panelChannelId]);

    const roleOptions = useMemo<TagOption[]>(
        () => (server?.roles ?? []).map((role) => ({ value: role.id, label: role.name, icon: <Shield /> })),
        [server],
    );
    const botOptions = useMemo<TagOption[]>(() => (server?.bots ?? []).map((bot) => ({ value: bot.id, label: bot.name, icon: <Bot /> })), [server]);

    const channelChip = (key: string) => {
        const entry = parseChannelKey(key);
        const name = channels.get(entry.id);
        if (!name) return entry.id;
        if (entry.kind === "category") return `${name} · ${channelsText(childCount(entry.id))}`;
        return `#${name}`;
    };

    const cooldownHours = Number(cooldown);
    const cooldownValid = cooldown.trim() !== "" && Number.isInteger(cooldownHours) && cooldownHours >= 0;
    const badChannel = isSupportError(save.error, "bad_channel");
    const readOnly = !manage || save.isPending;

    const submit = () => {
        if (!cooldownValid) return;
        save.mutate({ ...form, cooldown_hours: cooldownHours }, { onSuccess: () => toast.success("Chat pointer settings saved.") });
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
                <ModeSwitch value={form.mode} disabled={readOnly} onChange={(mode) => setForm({ ...form, mode })} />
                <span className="min-w-0 flex-1 text-xs text-muted-foreground">Shadow logs what it would reply to, without replying. Send replies.</span>
            </div>

            {serverError &&
                (serverError instanceof SupportError && serverError.notBuilt ? (
                    <NotBuilt what="Channel and role names" />
                ) : (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                        Channel and role names aren't available: {serverError.message} Pasted IDs still work.
                    </p>
                ))}

            <div className="flex flex-col gap-1.5">
                <Label className="leading-5">Channels and categories</Label>
                <TagPicker
                    label="Channels and categories"
                    values={form.channels.map(channelKey)}
                    onChange={(next) => setForm({ ...form, channels: next.map(parseChannelKey) })}
                    options={channelOptions}
                    chipLabel={channelChip}
                    chipIcon={(key) => (key.startsWith("category:") ? <Folder /> : null)}
                    placeholder="Add a channel or category…"
                    searchLabel="Search channels"
                    idValue={(id) => `channel:${id}`}
                    disabled={readOnly}
                    invalid={badChannel}
                />
                {badChannel && <ErrorNote error={save.error} />}
                <p className="text-xs text-muted-foreground">
                    A category covers channels added to it later. #support and channels @everyone can't view are skipped, even inside a category.
                </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label className="leading-5">Skip roles</Label>
                    <TagPicker
                        label="Skip roles"
                        values={form.skip_roles}
                        onChange={(next) => setForm({ ...form, skip_roles: next })}
                        options={roleOptions}
                        chipLabel={(id) => roles.get(id) ?? id}
                        searchLabel="Search roles"
                        idValue={(id) => id}
                        disabled={readOnly}
                    />
                    <p className="text-xs text-muted-foreground">Bots and staff are always skipped.</p>
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label className="leading-5">Staff roles for Not a question</Label>
                    <TagPicker
                        label="Staff roles for Not a question"
                        values={form.staff_roles}
                        onChange={(next) => setForm({ ...form, staff_roles: next })}
                        options={roleOptions}
                        chipLabel={(id) => roles.get(id) ?? id}
                        searchLabel="Search roles"
                        idValue={(id) => id}
                        disabled={readOnly}
                    />
                    <p className="text-xs text-muted-foreground">Only these roles and linked accounts with Manage support can use it. It saves the message as a no example unless it already has one.</p>
                </div>
            </div>

            <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto]">
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label className="leading-5" htmlFor="pointer-cooldown">Cooldown per person</Label>
                    <div
                        className={cn(
                            "flex h-7 items-center gap-2 rounded-lg border border-input px-2.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
                            !cooldownValid && "border-destructive",
                            readOnly && "opacity-50",
                        )}
                    >
                        <input
                            id="pointer-cooldown"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            value={cooldown}
                            disabled={readOnly}
                            aria-invalid={!cooldownValid}
                            onChange={(event) => setCooldown(event.target.value)}
                            className="min-w-0 flex-1 [appearance:textfield] bg-transparent text-[13px] outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        />
                        <span className="text-xs text-muted-foreground">hours</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{cooldownValid ? "Across all pointer channels." : "Use a whole number of hours."}</p>
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label className="leading-5">Log-upload bots</Label>
                    <TagPicker
                        label="Log-upload bots"
                        values={form.log_bots}
                        onChange={(next) => setForm({ ...form, log_bots: next })}
                        options={botOptions}
                        chipLabel={(id) => bots.get(id) ?? id}
                        chipIcon={() => <Bot />}
                        placeholder="Add a bot…"
                        searchLabel="Paste a bot user ID"
                        idValue={(id) => id}
                        disabled={readOnly}
                        compact
                    />
                    <p className="text-xs text-muted-foreground">Reposts count as the uploader's message.</p>
                </div>
                {manage && (
                    <span className="pb-5">
                        <Button size="sm" disabled={!cooldownValid || save.isPending} onClick={submit}>
                            {save.isPending && <Spinner />}
                            Save
                        </Button>
                    </span>
                )}
            </div>

            {save.error && !badChannel && <ErrorNote error={save.error} />}
        </div>
    );
}
