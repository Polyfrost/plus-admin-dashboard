import { useState, type ReactNode } from "react";
import { Calendar, ChevronDown, Moon, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { supportRequest, useSupportMutation } from "@/lib/support/api";
import { fromLocalInput, toLocalInput } from "@/lib/support/format";
import type { StaffStatus, TicketSummary } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/support/shared";
import { useAllTickets } from "@/components/support/queue/data";

export type Mode = "available" | "away";

export const STATUS_KEY = [["me", "status"]];

export function isAway(status: StaffStatus | undefined | null): boolean {
    const until = status?.away_until;
    return !!until && new Date(until).getTime() > Date.now();
}

export function shortDay(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function untilLabel(iso: string | null): string {
    if (!iso) return "Pick a date and time";
    const date = new Date(iso);
    const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    return `Until ${shortDay(iso)}, ${time}`;
}

function at(daysAhead: number, hour = 9): string {
    const date = new Date();
    date.setDate(date.getDate() + daysAhead);
    date.setHours(hour, 0, 0, 0);
    return date.toISOString();
}

function nextMonday(): string {
    const date = new Date();
    const add = ((8 - date.getDay()) % 7) || 7;
    return at(add);
}

export function tomorrowMorning(): string {
    return at(1);
}

export function useBackNow() {
    return useSupportMutation(
        (session) => supportRequest(session, "PUT", "/admin/support/me/status", { away_until: null, away_note: null }),
        [...STATUS_KEY, ["tickets"]],
    );
}

export function useGoAway() {
    return useSupportMutation(
        (session, body: { away_until: string; away_note: string | null }) =>
            supportRequest(session, "PUT", "/admin/support/me/status", body),
        [...STATUS_KEY, ["tickets"]],
    );
}

export function AwayBanner({ status }: { status: StaffStatus | undefined }) {
    const backNow = useBackNow();
    if (!isAway(status)) return null;
    return (
        <div className="flex items-center gap-2 border-b bg-[color-mix(in_oklab,#f59e0b_12%,var(--background))] px-4 py-2 text-[13px] text-amber-700 dark:text-amber-400">
            <Moon className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 text-foreground">
                You're away until {shortDay(status?.away_until)}. New work isn't sent to you.
            </span>
            <Button
                variant="outline"
                size="xs"
                className="text-foreground"
                disabled={backNow.isPending}
                onClick={() =>
                    backNow.mutate(undefined, {
                        onSuccess: () => toast("You're back. New work comes to you again."),
                        onError: (error) => toast.error(error.message),
                    })
                }
            >
                {backNow.isPending && <Spinner className="size-3" />}
                Back now
            </Button>
        </div>
    );
}

export function StatusChoice({
    mode,
    onMode,
    until,
    onUntil,
    note,
    onNote,
    problem,
    phone = false,
}: {
    mode: Mode;
    onMode: (mode: Mode) => void;
    until: string | null;
    onUntil: (iso: string | null) => void;
    note: string;
    onNote: (note: string) => void;
    problem?: string | null;
    phone?: boolean;
}) {
    return (
        <div role="radiogroup" aria-label="Status" className={cn("flex flex-col", phone ? "gap-3" : "gap-2")}>
            {!phone && <span className="text-sm font-medium">Status</span>}
            <Option mode="available" current={mode} onPick={onMode} title="Available" />
            <Option mode="away" current={mode} onPick={onMode} title="Away">
                {mode === "away" && (
                    <div className="mt-2 flex gap-2">
                        <UntilPicker value={until} onChange={onUntil} invalid={!!problem} />
                        {!phone && (
                            <Input
                                aria-label="Note"
                                value={note}
                                placeholder="Note (optional)"
                                onChange={(event) => onNote(event.target.value)}
                                className="h-7 flex-1 rounded-lg px-2.5 text-[13px] md:text-[13px]"
                            />
                        )}
                    </div>
                )}
                {mode === "away" && problem && <p className="mt-1.5 text-xs text-destructive">{problem}</p>}
            </Option>
        </div>
    );
}

function Option({
    mode,
    current,
    onPick,
    title,
    children,
}: {
    mode: Mode;
    current: Mode;
    onPick: (mode: Mode) => void;
    title: string;
    children?: ReactNode;
}) {
    const selected = mode === current;
    return (
        <div
            className={cn(
                "flex flex-col rounded-lg border px-2.5 py-2 text-[13px] leading-[18px]",
                selected && "border-primary bg-primary/[0.07]",
            )}
        >
            <label className="flex cursor-pointer items-center gap-2">
                <input
                    type="radio"
                    name="support-status"
                    value={mode}
                    checked={selected}
                    onChange={() => onPick(mode)}
                    className="peer sr-only"
                />
                <span
                    aria-hidden
                    className={cn(
                        "grid size-4 shrink-0 place-items-center rounded-full border border-input bg-input/30 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
                        selected && "border-primary",
                    )}
                >
                    {selected && <span className="size-2 rounded-full bg-primary" />}
                </span>
                <span className="text-sm leading-[18px] font-medium">{title}</span>
            </label>
            {children && <div className="pl-6">{children}</div>}
        </div>
    );
}

function UntilPicker({
    value,
    onChange,
    invalid,
}: {
    value: string | null;
    onChange: (iso: string | null) => void;
    invalid?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const presets: [string, string][] = [
        ["Later today, 18:00", at(0, 18)],
        ["Tomorrow, 09:00", at(1)],
        ["In 3 days", at(3)],
        ["Next Monday, 09:00", nextMonday()],
    ];
    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    aria-invalid={invalid || undefined}
                    className="inline-flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-input bg-input/30 pr-2 pl-2.5 text-[13px] whitespace-nowrap outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
                >
                    <Calendar className="size-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-left">{untilLabel(value)}</span>
                    <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 p-1">
                {presets
                    .filter(([, iso]) => new Date(iso).getTime() > Date.now())
                    .map(([label, iso]) => (
                        <button
                            key={label}
                            type="button"
                            className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm hover:bg-accent"
                            onClick={() => {
                                onChange(iso);
                                setOpen(false);
                            }}
                        >
                            {label}
                        </button>
                    ))}
                <div className="mx-[-4px] my-1 h-px bg-border" />
                <label className="flex flex-col gap-1 px-1.5 py-1 text-xs text-muted-foreground">
                    Pick a date and time
                    <Input
                        type="datetime-local"
                        value={toLocalInput(value)}
                        onChange={(event) => onChange(fromLocalInput(event.target.value))}
                        className="h-8"
                    />
                </label>
            </PopoverContent>
        </Popover>
    );
}

export function useMyTickets(enabled: boolean) {
    return useAllTickets({ ownership: "mine", status: "open,pending,on_hold,resolved" }, enabled, 30_000);
}

export function countMine(list: TicketSummary[] | undefined) {
    return {
        claimed: list ? list.filter((ticket) => ticket.ownership === "claimed").length : null,
        assigned: list ? list.filter((ticket) => ticket.ownership === "assigned" && ticket.status !== "resolved").length : null,
    };
}

export function claimedGoBack(claimed: number | null): string {
    return claimed === null
        ? "Your claimed tickets go back to Up for grabs now"
        : claimed === 0
          ? "You have no claimed tickets to give back"
          : claimed === 1
            ? "Your claimed ticket goes back to Up for grabs now"
            : `Your ${claimed} claimed tickets go back to Up for grabs now`;
}

export function AwayWarning({ enabled }: { enabled: boolean }) {
    const mine = useMyTickets(enabled);
    const { claimed, assigned } = countMine(mine.data);
    const title =
        claimed === null
            ? "Your claimed tickets go back to Up for grabs now"
            : claimed === 0
              ? "You have no claimed tickets to give back"
              : claimed === 1
                ? "Your claimed ticket goes back to Up for grabs now"
                : `Your ${claimed} claimed tickets go back to Up for grabs now`;
    const stay =
        assigned === null
            ? "Assigned tickets stay with you and show under Stale so a lead can reassign them. "
            : assigned === 0
              ? ""
              : assigned === 1
                ? "1 assigned ticket stays with you and shows under Stale so a lead can reassign it. "
                : `${assigned} assigned tickets stay with you and show under Stale so a lead can reassign them. `;
    return (
        <div className="grid grid-cols-[auto_1fr] gap-x-2 rounded-lg border border-amber-500/35 bg-[color-mix(in_oklab,#f59e0b_8%,var(--card))] px-2.5 py-2 text-sm">
            <TriangleAlert className="mt-0.5 size-4 text-amber-700 dark:text-amber-400" />
            <span className="font-medium">{title}</span>
            <span className="col-start-2 text-[13px] leading-5 text-muted-foreground">
                {stay}Away ends on its own at the date.
                {claimed !== 0 && " When you're back you get the claimed ones back, unless someone took them."}
            </span>
        </div>
    );
}
