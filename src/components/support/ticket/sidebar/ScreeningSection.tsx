import { Bot, Check } from "lucide-react";
import { toast } from "sonner";
import { supportRequest, ticketPath, useSupportQuery } from "@/lib/support/api";
import type { TicketEvent } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { TkBadge } from "@/components/support/ticket/ui";
import { useTicket } from "@/components/support/ticket/context";
import { Block, Hint, useAction, useCanWrite, useNow } from "@/components/support/ticket/sidebar/common";
import { shortDay } from "@/components/support/ticket/sidebar/ui";
import { clearedText, openScreenFlags, screenReason, type FlagCleared } from "@/components/support/ticket/timeline/screening";

interface ScreeningLimits {
    screening?: { cutoff_flags?: number; cutoff_window_days?: number };
}

const ORDINALS = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"];

function ordinal(count: number): string {
    return ORDINALS[count - 1] ?? `${count}th`;
}

function latestOf(events: TicketEvent[], match: (event: TicketEvent) => boolean): TicketEvent | undefined {
    for (let index = events.length - 1; index >= 0; index -= 1) {
        if (match(events[index])) return events[index];
    }
    return undefined;
}

function isToday(iso: string, now: number): boolean {
    return new Date(iso).toDateString() === new Date(now).toDateString();
}

function dayName(iso: string, now: number): string {
    return isToday(iso, now) ? "today" : shortDay(iso);
}

function joinList(items: string[]): string {
    if (items.length < 2) return items.join("");
    return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

function positiveNumber(value: unknown): number | null {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
}

function dateList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === "string" && !Number.isNaN(new Date(item).getTime())).sort();
}

export function ScreeningSection() {
    const { ticket, access } = useTicket();
    const canWrite = useCanWrite();
    const action = useAction();
    const now = useNow();
    const persona = ticket.persona ?? "Frost";
    const player = ticket.contact?.display_name ?? ticket.contact_name ?? "this player";

    const flags = openScreenFlags(ticket);
    const handoff = latestOf(ticket.events, (event) => event.kind === "handoff" && event.data.reason === "screened");
    const cutoffUntil = ticket.agent_cutoff_until && new Date(ticket.agent_cutoff_until).getTime() > now ? ticket.agent_cutoff_until : null;
    const cutoffEvent = cutoffUntil
        ? latestOf(ticket.events, (event) => event.kind === "agent_cutoff" && event.data.action !== "lifted")
        : undefined;
    const shown = !!handoff || ticket.handoff_reason === "screened" || flags.length > 0 || !!cutoffUntil;

    const limits = useSupportQuery<ScreeningLimits>(["agent-settings"], "/admin/support/agent/settings", {
        staleTime: 15_000,
        enabled: shown && !!cutoffUntil && access.manage,
    });
    if (!shown) return null;

    const windowDays = positiveNumber(limits.data?.screening?.cutoff_window_days) ?? 7;
    const cutoffFlags = positiveNumber(limits.data?.screening?.cutoff_flags) ?? 3;
    const count = positiveNumber(cutoffEvent?.data.flags);

    const latestFlag = flags.at(-1);
    const reason = screenReason(latestFlag?.data.reason) ?? screenReason(handoff?.data.screen_reason);

    const summary = [
        reason ? `${capitalize(reason)}.` : null,
        cutoffUntil
            ? count
                ? `${ordinal(count)} flag in ${windowDays} days, so ${persona} is off for ${player} until ${shortDay(cutoffUntil)}.`
                : `${persona} is off for ${player} until ${shortDay(cutoffUntil)}.`
            : null,
    ]
        .filter(Boolean)
        .join(" ");

    const reported = dateList(cutoffEvent?.data.flagged_at);
    const local = flags.map((event) => event.created_at).sort();
    const dates = reported.length > 0 ? reported : count === null || local.length >= count ? local : [];
    const days = [...new Set(dates.map((iso) => dayName(iso, now)))];
    const history = [days.length > 0 ? `Flagged ${joinList(days)}.` : null, cutoffUntil ? "New tickets go straight to staff." : null]
        .filter(Boolean)
        .join(" ");

    let help: string | null = null;
    if (latestFlag) {
        const which = isToday(latestFlag.created_at, now) ? "today's flag" : `the flag from ${shortDay(latestFlag.created_at)}`;
        help = `Clears ${which} and recounts.`;
        if (cutoffUntil && count) {
            const left = count - 1;
            const flagsLeft = `${left} ${left === 1 ? "flag" : "flags"} in ${windowDays} days`;
            help += left < cutoffFlags ? ` With ${flagsLeft}, the cutoff is lifted.` : ` With ${flagsLeft}, the cutoff stays.`;
        }
    }

    return (
        <Block title="Screening">
            {cutoffUntil && (
                <div className="flex items-center gap-2">
                    <TkBadge tone="amber" icon={<Bot />}>
                        Off for this player
                    </TkBadge>
                </div>
            )}
            {summary && <span className="text-[13px] leading-[18px]">{summary}</span>}
            {history && <Hint className="leading-4">{history}</Hint>}
            {!latestFlag && (handoff || ticket.handoff_reason === "screened") && (
                <Hint className="leading-4">No open flags. The ticket stays with staff until someone hands it back.</Hint>
            )}
            {latestFlag && canWrite && (
                <>
                    <div className="flex flex-wrap gap-1.5">
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={action.busy !== null}
                            onClick={() =>
                                void action
                                    .run("clear-flag", (session) =>
                                        supportRequest<FlagCleared>(session, "POST", ticketPath(ticket.id, `/screen-flags/${latestFlag.id}/clear`)),
                                    )
                                    .then((result) => result.ok && toast.success(clearedText(result.value, persona)))
                            }
                        >
                            {action.busy === "clear-flag" ? <Spinner /> : <Check />}
                            Not a problem
                        </Button>
                    </div>
                    {help && <Hint className="leading-4">{help}</Hint>}
                </>
            )}
            <ErrorNote error={action.error} />
        </Block>
    );
}
