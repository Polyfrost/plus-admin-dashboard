import { useEffect, useState, useSyncExternalStore } from "react";
import { Moon } from "lucide-react";
import { toast } from "sonner";
import { useMyStatus, useSupportAccess } from "@/lib/support/access";
import type { StaffStatus } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { ErrorNote, InsetSheet, QueryState, Spinner } from "@/components/support/shared";
import { useIsMobile } from "@/hooks/use-mobile";
import { BottomSheet } from "@/components/support/ticket/header/BottomSheet";
import {
    AwayWarning,
    claimedGoBack,
    countMine,
    StatusChoice,
    isAway,
    tomorrowMorning,
    useBackNow,
    useGoAway,
    useMyTickets,
    type Mode,
} from "@/components/support/me/AwayCard";
import { ConnectClientCard } from "@/components/support/me/ConnectClientCard";
import { LanguagesCard } from "@/components/support/me/LanguagesCard";
import { PhonePush, PushCard } from "@/components/support/me/PushCard";
import { MyActivity } from "@/components/audit/History";

let sheetOpen = false;
const listeners = new Set<() => void>();

function setSheetOpen(next: boolean) {
    if (sheetOpen === next) return;
    sheetOpen = next;
    for (const listener of listeners) listener();
}

export function openMyStatus() {
    setSheetOpen(true);
}

export function useMyStatusOpen(): [boolean, (open: boolean) => void] {
    const open = useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => sheetOpen,
    );
    return [open, setSheetOpen];
}

function goneText(claimed: number | null) {
    if (claimed === null) return "Your claimed tickets went back to Up for grabs";
    if (claimed === 0) return "You're away. New work isn't sent to you.";
    if (claimed === 1) return "1 ticket went back to Up for grabs";
    return `${claimed} tickets went back to Up for grabs`;
}

function useStatusForm(status: StaffStatus | undefined, onDone?: () => void) {
    const away = isAway(status);
    const [mode, setMode] = useState<Mode>(away ? "away" : "available");
    const [until, setUntil] = useState<string | null>(away ? (status?.away_until ?? null) : tomorrowMorning());
    const [note, setNote] = useState(status?.away_note ?? "");
    const [problem, setProblem] = useState<string | null>(null);
    const save = useGoAway();
    const backNow = useBackNow();
    const mine = useMyTickets(!away && mode === "away");

    useEffect(() => {
        const nowAway = isAway(status);
        setMode(nowAway ? "away" : "available");
        setUntil(nowAway ? (status?.away_until ?? null) : tomorrowMorning());
        setNote(status?.away_note ?? "");
        setProblem(null);
    }, [status?.away_until, status?.away_note]);

    const changed =
        mode === "away"
            ? !away ||
              (until !== null && new Date(until).getTime() !== new Date(status?.away_until ?? 0).getTime()) ||
              (note.trim() || null) !== (status?.away_note ?? null)
            : away;

    const submit = () => {
        if (mode === "available") {
            backNow.mutate(undefined, {
                onSuccess: () => {
                    toast("You're back. New work comes to you again.");
                    onDone?.();
                },
            });
            return;
        }
        if (!until || new Date(until).getTime() <= Date.now()) {
            setProblem("Pick a time in the future.");
            return;
        }
        setProblem(null);
        const { claimed } = countMine(mine.data);
        save.mutate(
            { away_until: until, away_note: note.trim() || null },
            {
                onSuccess: () => {
                    toast(away ? "Away updated." : goneText(claimed), {
                        icon: <Moon className="size-4 text-amber-700 dark:text-amber-400" />,
                    });
                    onDone?.();
                },
            },
        );
    };

    const busy = save.isPending || backNow.isPending;
    const label = mode === "available" ? (away ? "Back now" : "Go away") : away ? "Save" : "Go away";
    return {
        away,
        mode,
        setMode,
        until,
        setUntil,
        note,
        setNote,
        problem,
        submit,
        busy,
        label,
        changed,
        error: save.error ?? backNow.error,
    };
}

function StatusBody({
    status,
    form,
    collapsibleClient,
}: {
    status: StaffStatus | undefined;
    form: ReturnType<typeof useStatusForm>;
    collapsibleClient: boolean;
}) {
    const access = useSupportAccess();
    return (
        <>
            <StatusChoice
                mode={form.mode}
                onMode={form.setMode}
                until={form.until}
                onUntil={form.setUntil}
                note={form.note}
                onNote={form.setNote}
                problem={form.problem}
            />
            {form.mode === "away" && !form.away && access.manage && <AwayWarning enabled />}
            <ErrorNote error={form.error} />
            <PushCard status={status} access={access} />
            <LanguagesCard />
            <ConnectClientCard collapsible={collapsibleClient} />
            <MyActivity />
        </>
    );
}

function PhoneStatusBody({ status, form }: { status: StaffStatus | undefined; form: ReturnType<typeof useStatusForm> }) {
    const access = useSupportAccess();
    const warn = form.mode === "away" && !form.away && access.manage;
    const mine = useMyTickets(warn);
    const { claimed } = countMine(mine.data);
    return (
        <>
            <StatusChoice
                mode={form.mode}
                onMode={form.setMode}
                until={form.until}
                onUntil={form.setUntil}
                note={form.note}
                onNote={form.setNote}
                problem={form.problem}
                phone
            />
            {warn && <p className="text-xs text-muted-foreground">{claimedGoBack(claimed)}.</p>}
            <ErrorNote error={form.error} />
            <PhonePush status={status} />
            <LanguagesCard />
            <ConnectClientCard collapsible />
            <MyActivity />
        </>
    );
}

function SubmitButton({ form }: { form: ReturnType<typeof useStatusForm> }) {
    return (
        <Button onClick={form.submit} disabled={form.busy || !form.changed}>
            {form.busy ? <Spinner /> : form.label === "Go away" || form.label === "Save" ? <Moon /> : null}
            {form.label}
        </Button>
    );
}

export function MyStatusSheet() {
    const [open, setOpen] = useMyStatusOpen();
    if (!open) return null;
    return <OpenSheet close={() => setOpen(false)} />;
}

function OpenSheet({ close }: { close: () => void }) {
    const status = useMyStatus();
    const form = useStatusForm(status.data, close);
    const phone = useIsMobile();
    if (phone) {
        return (
            <BottomSheet
                open
                onOpenChange={(next) => !next && close()}
                title="My status"
                footer={
                    <>
                        <Button variant="outline" onClick={close}>
                            Cancel
                        </Button>
                        <SubmitButton form={form} />
                    </>
                }
            >
                <QueryState query={status} what="My status" rows={4}>
                    <PhoneStatusBody status={status.data} form={form} />
                </QueryState>
            </BottomSheet>
        );
    }
    return (
        <InsetSheet
            open
            onOpenChange={(next) => !next && close()}
            width={460}
            title="My status"
            description="Visible to other staff in assign menus and on your tickets."
            footer={
                <>
                    <span className="ml-auto" />
                    <Button variant="outline" onClick={close}>
                        Cancel
                    </Button>
                    <SubmitButton form={form} />
                </>
            }
        >
            <QueryState query={status} what="My status" rows={4}>
                <StatusBody status={status.data} form={form} collapsibleClient />
            </QueryState>
        </InsetSheet>
    );
}

export function MyStatusForm() {
    const status = useMyStatus();
    const form = useStatusForm(status.data);
    return (
        <QueryState query={status} what="My status" rows={4}>
            <div className="flex flex-col gap-3">
                <StatusBody status={status.data} form={form} collapsibleClient={false} />
                <div className="flex justify-end gap-2 border-t pt-4">
                    <SubmitButton form={form} />
                </div>
            </div>
        </QueryState>
    );
}
