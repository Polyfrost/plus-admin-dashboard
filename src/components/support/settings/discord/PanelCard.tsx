import { useMemo, useState, type ReactNode } from "react";
import { ExternalLink, GripVertical, Hash, Lock, MessageSquare, Plus, RefreshCw, Send, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ErrorNote, NotBuilt, QueryState, Spinner } from "@/components/support/shared";
import { SupportError, errorText, isSupportError, supportRequest, useInvalidateSupport, useSupportMutation } from "@/lib/support/api";
import { isMe, useSupportAccess } from "@/lib/support/access";
import { SectionCard, SectionHead, shortDay } from "@/components/support/settings/knowledge/SectionCard";
import {
    PANEL_LIMITS,
    isTextChannel,
    panelLink,
    useDiscordServer,
    usePanel,
    type PanelInfo,
    type PanelInput,
    type PanelPostResult,
    type ServerInfo,
} from "@/components/support/settings/discord/data";

const BOT_OFFLINE = "Discord is unreachable right now. The panel will go up once the bot is back.";

function postErrorText(error: unknown): string {
    if (isSupportError(error, "bot_offline")) return BOT_OFFLINE;
    return errorText(error);
}

type EditField = { uid: number; name: string; value: string };

type PanelDraft = Omit<PanelInput, "fields"> & { fields: EditField[] };

let nextUid = 1;

function toForm(panel: PanelInfo): PanelDraft {
    return {
        channel_id: panel.channel_id,
        title: panel.title,
        fields: panel.fields.map((field) => ({ uid: nextUid++, name: field.name, value: field.value })),
        footer: panel.footer,
        emoji: panel.emoji,
    };
}

const BOX =
    "flex items-center rounded-lg border border-input transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30";
const AREA = "min-h-0 px-2.5 py-1.5 text-[13px] leading-[18px] md:text-[13px]";

function shortLink(link: string, channelName: string | undefined): string {
    const match = /discord(?:app)?\.com\/channels\/[^/]+\/([^/]+)\/([^/?#]+)/.exec(link);
    if (!match) return link.replace(/^https?:\/\//, "");
    return `discord.com/channels/…/${channelName ?? match[1].slice(0, 4)}/${match[2].slice(0, 4)}…`;
}

export function PanelCard({ manage }: { manage: boolean }) {
    const panel = usePanel();
    const server = useDiscordServer();
    const [posted, setPosted] = useState<PanelPostResult | null>(null);

    if (!panel.data) {
        return (
            <SectionCard>
                <SectionHead icon={<MessageSquare />} title="Panel in #support" />
                <div className="mt-3">
                    <QueryState query={panel} what="The #support panel" rows={4}>
                        {null}
                    </QueryState>
                </div>
            </SectionCard>
        );
    }

    return (
        <PanelForm
            key={panel.dataUpdatedAt}
            panel={panel.data}
            posted={posted}
            server={server.data}
            serverError={server.error}
            manage={manage}
            onPosted={setPosted}
        />
    );
}

function usePost(onPosted: (result: PanelPostResult) => void) {
    const invalidate = useInvalidateSupport();
    return useSupportMutation<PanelInput, PanelPostResult>(
        async (session, body) => {
            const result = await supportRequest<PanelPostResult | string | undefined>(session, "POST", "/admin/support/panel", body);
            const normalized: PanelPostResult = typeof result === "string" ? { message_url: result } : (result ?? {});
            onPosted(normalized);
            await invalidate("discord", "panel");
            return normalized;
        },
        [["history"]],
    );
}

function TextBox({
    id,
    value,
    onChange,
    disabled,
    invalid,
    prefix,
    mono,
    placeholder,
    label,
}: {
    id?: string;
    value: string;
    onChange: (value: string) => void;
    disabled: boolean;
    invalid?: boolean;
    prefix?: ReactNode;
    mono?: boolean;
    placeholder?: string;
    label?: string;
}) {
    return (
        <div className={cn(BOX, "h-7 gap-1 px-2.5", invalid && "border-destructive", disabled && "opacity-50")}>
            {prefix}
            <input
                id={id}
                aria-label={label}
                value={value}
                disabled={disabled}
                placeholder={placeholder}
                aria-invalid={invalid}
                onChange={(event) => onChange(event.target.value)}
                className={cn("min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground", mono && "font-mono text-xs")}
            />
        </div>
    );
}

function PanelForm({
    panel,
    posted,
    server,
    serverError,
    manage,
    onPosted,
}: {
    panel: PanelInfo;
    posted: PanelPostResult | null;
    server: ServerInfo | undefined;
    serverError: Error | null;
    manage: boolean;
    onPosted: (result: PanelPostResult) => void;
}) {
    const access = useSupportAccess();
    const [form, setForm] = useState<PanelDraft>(() => toForm(panel));
    const [dragging, setDragging] = useState<number | null>(null);
    const post = usePost(onPosted);
    const readOnly = !manage || post.isPending;
    const isUp = !!panel.message_id || !!posted;
    const link = panelLink(panel, posted);

    const channelOptions = useMemo(() => {
        const list = (server?.channels ?? []).filter(isTextChannel).map((channel) => ({ id: channel.id, name: channel.name }));
        if (form.channel_id && !list.some((channel) => channel.id === form.channel_id)) list.unshift({ id: form.channel_id, name: form.channel_id });
        return list;
    }, [server, form.channel_id]);
    const channelName = channelOptions.find((channel) => channel.id === (panel.channel_id ?? form.channel_id))?.name;

    const setField = (index: number, patch: Partial<EditField>) =>
        setForm({ ...form, fields: form.fields.map((field, at) => (at === index ? { ...field, ...patch } : field)) });

    const moveTo = (from: number, to: number) => {
        if (from === to || to < 0 || to >= form.fields.length) return;
        const next = [...form.fields];
        const [field] = next.splice(from, 1);
        next.splice(to, 0, field);
        setForm({ ...form, fields: next });
    };

    const body: PanelInput = {
        ...form,
        fields: form.fields.map((field) => ({ name: field.name, value: field.value })),
        emoji: form.emoji?.trim() ? form.emoji.trim() : null,
    };

    const submit = () => post.mutate(body, { onSuccess: () => toast.success("The panel is up.") });

    const badPanel = isSupportError(post.error, "bad_panel");
    const botOffline = isSupportError(post.error, "bot_offline");
    const emojiLength = body.emoji ? body.emoji.length + 1 : 0;
    const postedBy = isMe(access, panel.posted_by) ? "you" : panel.posted_by_name;

    return (
        <>
            <SectionCard>
                <SectionHead
                    icon={<MessageSquare />}
                    title={`Panel in #${channelName ?? "support"}`}
                    right={
                        manage && isUp ? (
                            <Button size="sm" disabled={post.isPending || !form.channel_id} onClick={submit}>
                                {post.isPending ? <Spinner /> : <RefreshCw />}
                                Post again
                            </Button>
                        ) : null
                    }
                />
                {isUp && (
                    <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        {link ? (
                            <a href={link} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 font-mono text-primary underline-offset-3 hover:underline">
                                <span className="truncate">{shortLink(link, channelName)}</span>
                                <ExternalLink className="size-3 shrink-0" />
                            </a>
                        ) : (
                            panel.message_id && <span className="font-mono">Message {panel.message_id}</span>
                        )}
                        {panel.posted_at && (
                            <span>
                                Posted {shortDay(panel.posted_at)}
                                {postedBy ? ` by ${postedBy}` : ""}
                            </span>
                        )}
                    </div>
                )}

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label className="leading-5" htmlFor="panel-channel">Channel</Label>
                        {server ? (
                            <Select value={form.channel_id ?? undefined} disabled={readOnly} onValueChange={(value) => setForm({ ...form, channel_id: value })}>
                                <SelectTrigger id="panel-channel" size="sm" className="w-full text-[13px]">
                                    <SelectValue placeholder="Pick a channel" />
                                </SelectTrigger>
                                <SelectContent>
                                    {channelOptions.map((channel) => (
                                        <SelectItem key={channel.id} value={channel.id}>
                                            <Hash className="text-muted-foreground" />
                                            {channel.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : (
                            <TextBox
                                id="panel-channel"
                                placeholder="Channel ID"
                                mono
                                value={form.channel_id ?? ""}
                                disabled={readOnly}
                                onChange={(value) => setForm({ ...form, channel_id: value.trim() || null })}
                            />
                        )}
                        {serverError &&
                            (serverError instanceof SupportError && serverError.notBuilt ? (
                                <NotBuilt what="Channel names" />
                            ) : (
                                <p className="text-xs text-amber-700 dark:text-amber-300">Channel names aren't available: {serverError.message} Paste the channel ID instead.</p>
                            ))}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label className="leading-5" htmlFor="panel-emoji">Plus emoji</Label>
                        <TextBox
                            id="panel-emoji"
                            placeholder="<:added:1234567890123456789>"
                            mono
                            prefix={form.emoji?.trim() ? <PlusEmoji /> : null}
                            value={form.emoji ?? ""}
                            disabled={readOnly}
                            onChange={(value) => setForm({ ...form, emoji: value })}
                        />
                        <p className="text-xs text-muted-foreground">Pasted once in the launch setup.</p>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label className="leading-5" htmlFor="panel-title">Title</Label>
                        <TextBox
                            id="panel-title"
                            value={form.title}
                            disabled={readOnly}
                            invalid={form.title.length > PANEL_LIMITS.title}
                            onChange={(value) => setForm({ ...form, title: value })}
                        />
                        <Limit length={form.title.length} max={PANEL_LIMITS.title} />
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label className="leading-5" htmlFor="panel-footer">Footer</Label>
                        <Textarea
                            id="panel-footer"
                            className={AREA}
                            value={form.footer}
                            disabled={readOnly}
                            aria-invalid={form.footer.length > PANEL_LIMITS.footer}
                            onChange={(event) => setForm({ ...form, footer: event.target.value })}
                        />
                        <Limit length={form.footer.length} max={PANEL_LIMITS.footer} />
                    </div>
                    {form.fields.map((field, index) => (
                        <div
                            key={field.uid}
                            className={cn("flex min-w-0 flex-col gap-1.5 rounded-lg", dragging === index && "opacity-50")}
                            onDragOver={(event) => {
                                if (dragging === null) return;
                                event.preventDefault();
                                if (dragging !== index) {
                                    moveTo(dragging, index);
                                    setDragging(index);
                                }
                            }}
                            onDrop={(event) => {
                                event.preventDefault();
                                setDragging(null);
                            }}
                        >
                            <div className="flex items-center gap-1.5">
                                {manage && (
                                    <button
                                        type="button"
                                        draggable={!readOnly}
                                        disabled={readOnly}
                                        aria-label={`Move field ${index + 1}. Drag it, or use the arrow keys.`}
                                        className="inline-flex cursor-grab rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing"
                                        onDragStart={(event) => {
                                            event.dataTransfer.effectAllowed = "move";
                                            event.dataTransfer.setData("text/plain", String(index));
                                            setDragging(index);
                                        }}
                                        onDragEnd={() => setDragging(null)}
                                        onKeyDown={(event) => {
                                            if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                                                event.preventDefault();
                                                moveTo(index, index - 1);
                                            }
                                            if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                                                event.preventDefault();
                                                moveTo(index, index + 1);
                                            }
                                        }}
                                    >
                                        <GripVertical className="size-3.5" />
                                    </button>
                                )}
                                <Label className="leading-5" htmlFor={`panel-field-${field.uid}`}>Field {index + 1}</Label>
                                {manage && (
                                    <Button
                                        variant="ghost"
                                        size="icon-xs"
                                        className="ml-auto"
                                        aria-label={`Remove field ${index + 1}`}
                                        disabled={readOnly}
                                        onClick={() => setForm({ ...form, fields: form.fields.filter((_, at) => at !== index) })}
                                    >
                                        <X className="size-4" />
                                    </Button>
                                )}
                            </div>
                            <TextBox
                                id={`panel-field-${field.uid}`}
                                label={`Field ${index + 1} name`}
                                placeholder="Name"
                                prefix={body.emoji ? <PlusEmoji /> : null}
                                value={field.name}
                                disabled={readOnly}
                                invalid={field.name.length + emojiLength > PANEL_LIMITS.name}
                                onChange={(value) => setField(index, { name: value })}
                            />
                            <Limit length={field.name.length + emojiLength} max={PANEL_LIMITS.name} />
                            <Textarea
                                aria-label={`Field ${index + 1} text`}
                                placeholder="Text"
                                className={AREA}
                                value={field.value}
                                disabled={readOnly}
                                aria-invalid={field.value.length > PANEL_LIMITS.value}
                                onChange={(event) => setField(index, { value: event.target.value })}
                            />
                            <Limit length={field.value.length} max={PANEL_LIMITS.value} />
                        </div>
                    ))}
                </div>

                {badPanel && <ErrorNote error={post.error} className="mt-3" />}

                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                    {manage && (
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={readOnly || form.fields.length >= PANEL_LIMITS.fields}
                            onClick={() => setForm({ ...form, fields: [...form.fields, { uid: nextUid++, name: "", value: "" }] })}
                        >
                            <Plus />
                            Add field
                        </Button>
                    )}
                    <span className="ml-2 text-sm font-medium">Button</span>
                    <span className="inline-flex h-7 items-center rounded-lg bg-[#4e5058] px-3 text-[13px] font-medium whitespace-nowrap text-white">
                        {body.emoji && <PlusEmoji className="mr-1" />}
                        Open a ticket
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Lock className="size-3" />
                        Fixed. Staff edit the text, not the button.
                    </span>
                </div>

                {post.error && !badPanel && (
                    <p role="alert" className={cn("mt-3 text-sm", botOffline ? "text-amber-700 dark:text-amber-300" : "text-destructive")}>
                        {postErrorText(post.error)}
                    </p>
                )}
            </SectionCard>

            {manage && !isUp && (
                <div className="flex items-center gap-3 rounded-xl border border-dashed px-4 py-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-[13px] leading-[18px] font-medium">No panel in #{channelName ?? "support"} yet</span>
                        <span className="text-xs text-muted-foreground">Polyfrost Support 1 posts it, and the backend keeps its message ID.</span>
                    </div>
                    <Button size="sm" disabled={post.isPending || !form.channel_id} onClick={submit}>
                        {post.isPending ? <Spinner /> : <Send />}
                        Post
                    </Button>
                </div>
            )}
        </>
    );
}

function Limit({ length, max }: { length: number; max: number }) {
    if (length <= max) return null;
    return (
        <p className="text-xs text-destructive">
            {length.toLocaleString()} of {max.toLocaleString()} characters. Discord won't take more.
        </p>
    );
}

function PlusEmoji({ className }: { className?: string }) {
    return (
        <span aria-hidden className={cn("inline-grid size-4 shrink-0 place-items-center rounded-[4px] bg-[#23a55a] text-white", className)}>
            <Plus className="size-3" />
        </span>
    );
}
