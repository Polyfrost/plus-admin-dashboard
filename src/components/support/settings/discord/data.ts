import { useSupportQuery } from "@/lib/support/api";
import type { DiscordServer, ExampleLabel, ExampleSource, PointerExample, SupportPanel } from "@/lib/support/types";

export type ServerChannel = DiscordServer["channels"][number];

export type ServerInfo = DiscordServer & { bots?: { id: string; name: string }[] };

export type PanelInfo = SupportPanel & { posted_by_name?: string | null };

export type Example = PointerExample & { created_by_name?: string | null };

export interface PanelInput {
    channel_id: string | null;
    title: string;
    fields: { name: string; value: string }[];
    footer: string;
    emoji: string | null;
}

export interface PanelPostResult {
    message_url?: string | null;
    url?: string | null;
    link?: string | null;
    message_id?: string | null;
}

export interface ExampleInput {
    label: ExampleLabel;
    text: string;
    replied_to_text: string | null;
    reply_to_author: boolean;
}

export const PANEL_COLOR = "#2639DD";

export const PANEL_LIMITS = { title: 256, fields: 25, name: 256, value: 1024, footer: 2048 };

export const SOURCE_LABELS: Record<ExampleSource, string> = {
    seed: "Staff seed",
    review: "Reply review",
    not_a_question: "Not a question",
};

export function useDiscordServer() {
    return useSupportQuery<ServerInfo>(["discord", "server"], "/admin/support/discord/server", {
        staleTime: 60_000,
    });
}

export function usePanel() {
    return useSupportQuery<PanelInfo>(["discord", "panel"], "/admin/support/panel", {
        refetchOnWindowFocus: false,
    });
}

export function useExamples() {
    return useSupportQuery<Example[] | { items: Example[] }>(
        ["pointer", "examples"],
        "/admin/support/pointer/examples",
    );
}

export function exampleList(data: Example[] | { items: Example[] } | undefined): Example[] {
    if (!data) return [];
    return Array.isArray(data) ? data : (data.items ?? []);
}

export function isTextChannel(channel: ServerChannel): boolean {
    return channel.kind !== "category" && !/voice|stage|forum|thread|media/i.test(channel.kind);
}

export function channelNames(server: DiscordServer | undefined): Map<string, string> {
    const names = new Map<string, string>();
    for (const channel of server?.channels ?? []) names.set(channel.id, channel.name);
    return names;
}

export function botNames(server: ServerInfo | undefined): Map<string, string> {
    const names = new Map<string, string>();
    for (const bot of server?.bots ?? []) names.set(bot.id, bot.name);
    return names;
}

export function replyTime(iso: string): string {
    const date = new Date(iso);
    const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    if (date.toDateString() === new Date().toDateString()) return `Today ${time}`;
    return `${date.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${time}`;
}

export function roleNames(server: DiscordServer | undefined): Map<string, string> {
    const names = new Map<string, string>();
    for (const role of server?.roles ?? []) names.set(role.id, role.name);
    return names;
}

export function panelLink(panel: SupportPanel | undefined, posted: PanelPostResult | null): string | null {
    return posted?.message_url ?? posted?.url ?? posted?.link ?? panel?.message_url ?? null;
}

export const DISCORD_ID = /^\d{17,20}$/;
