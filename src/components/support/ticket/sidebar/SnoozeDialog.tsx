import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AlarmClock, Calendar, Clock, Rocket } from "lucide-react";
import { toast } from "sonner";
import { DAY, HOUR, dateTime, fromLocalInput, toLocalInput } from "@/lib/support/format";
import type { ClientInfo } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { isBundles, notBuiltError, putTicket, useAction, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField, ModField, ProjectSelect, projectOptions } from "@/components/support/ticket/sidebar/fields";

function at(base: Date, days: number, hour: number): Date {
    const date = new Date(base);
    date.setDate(date.getDate() + days);
    date.setHours(hour, 0, 0, 0);
    return date;
}

function presets(now: Date): { key: string; label: string; at: Date }[] {
    const list: { key: string; label: string; at: Date }[] = [];
    if (now.getHours() < 17) list.push({ key: "today", label: "Later today, 18:00", at: at(now, 0, 18) });
    list.push({ key: "tomorrow", label: "Tomorrow, 09:00", at: at(now, 1, 9) });
    list.push({ key: "3d", label: "In 3 days", at: new Date(now.getTime() + 3 * DAY) });
    const untilMonday = ((8 - now.getDay()) % 7) || 7;
    list.push({ key: "monday", label: "Next Monday, 09:00", at: at(now, untilMonday, 9) });
    return list;
}

export function reachText(info: ClientInfo | null): string | null {
    if (!info?.mc_version) return null;
    const game = [info.mc_version, info.loader].filter(Boolean).join(" ");
    if (info.instance_type?.toLowerCase().includes("bundle")) return `their OneClient bundle for ${game}`;
    return `their ${game} game`;
}

function TabButton({ on, icon, children, onClick }: { on: boolean; icon: ReactNode; children: ReactNode; onClick: () => void }) {
    return (
        <button
            type="button"
            role="tab"
            aria-selected={on}
            onClick={onClick}
            className={cn(
                "inline-flex h-full items-center gap-1.5 rounded-md border border-transparent px-2.5 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&>svg]:size-3.5",
                on ? "border-input bg-background text-foreground dark:bg-input/30" : "text-muted-foreground hover:text-foreground",
            )}
        >
            {icon}
            {children}
        </button>
    );
}

export function SnoozePopover({
    open,
    onOpenChange,
    children,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    children: ReactNode;
}) {
    const anchor = useRef<HTMLSpanElement>(null);
    const [offset, setOffset] = useState(16);
    useLayoutEffect(() => {
        const node = anchor.current;
        if (!open || !node) return;
        const panel = node.closest("aside, [data-slot=sheet-content]");
        const left = node.getBoundingClientRect().left;
        setOffset(16 + Math.max(0, left - (panel?.getBoundingClientRect().left ?? left)));
    }, [open]);

    return (
        <Popover open={open} onOpenChange={onOpenChange}>
            <PopoverTrigger asChild>
                <span ref={anchor} className="inline-flex">
                    {children}
                </span>
            </PopoverTrigger>
            <PopoverContent
                side="left"
                align="end"
                alignOffset={-76}
                sideOffset={offset}
                className="w-[380px] max-w-[calc(100vw-2rem)] gap-4 rounded-xl p-4 shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent),0_10px_30px_-8px_rgb(0_0_0/60%)] ring-0"
            >
                {open && <SnoozeForm onDone={() => onOpenChange(false)} />}
            </PopoverContent>
        </Popover>
    );
}

function SnoozeForm({ onDone }: { onDone: () => void }) {
    const { ticket } = useTicket();
    const action = useAction();
    const projects = useProjects();
    const options = projectOptions(projects.data, ticket.project_ids);

    const [mode, setMode] = useState<"time" | "release">("time");
    const [now] = useState(() => new Date());
    const list = presets(now);
    const [preset, setPreset] = useState<string>(list[0].key);
    const [custom, setCustom] = useState(() => toLocalInput(new Date(now.getTime() + 4 * HOUR).toISOString()));
    const [projectId, setProjectId] = useState(ticket.project_ids[0] ?? "");
    const [version, setVersion] = useState("");
    const [mod, setMod] = useState("");

    const project = projects.data?.find((candidate) => candidate.id === projectId);
    const bundles = isBundles(project);
    const iso = preset === "custom" ? fromLocalInput(custom) : list.find((item) => item.key === preset)?.at.toISOString() ?? null;
    const timeValid = !!iso && new Date(iso).getTime() > Date.now();
    const releaseValid = !!projectId && !!version.trim() && (!bundles || !!mod.trim());
    const player = ticket.contact?.display_name ?? ticket.contact_name ?? "The player";
    const projectLabel = options.find((option) => option.id === projectId)?.name ?? "the project";
    const reach = ticket.view === "full" ? reachText(ticket.client_info) : null;

    const submit = async () => {
        const result = await action.run("snooze", async (session) => {
            if (mode === "time") {
                const updated = await putTicket(session, ticket.id, { snoozed_until: iso });
                if (updated && !updated.snoozed_until) throw notBuiltError();
                return updated;
            }
            const updated = await putTicket(session, ticket.id, {
                snooze_release: { project_id: projectId, mod_id: bundles ? mod.trim() : null, version: version.trim() },
            });
            if (updated && updated.status !== "on_hold") throw notBuiltError();
            return updated;
        });
        if (result.ok) {
            toast.success("Snoozed. It's On hold until then.");
            onDone();
        }
    };

    return (
        <>
            <div>
                <h3 className="pr-6 text-base leading-none font-medium">Snooze #{ticket.number}</h3>
                <p className="mt-2 text-sm text-muted-foreground">Goes On hold now and back to Open later.</p>
            </div>
            <div role="tablist" className="flex h-8 w-full items-center rounded-lg bg-muted p-[3px] text-muted-foreground">
                <TabButton on={mode === "time"} icon={<Clock />} onClick={() => setMode("time")}>
                    Until a time
                </TabButton>
                <TabButton on={mode === "release"} icon={<Rocket />} onClick={() => setMode("release")}>
                    Until a release
                </TabButton>
            </div>
            {mode === "time" ? (
                <div className="flex flex-col gap-3">
                    <div role="radiogroup" aria-label="Until a time" className="-mx-1.5 flex flex-col">
                        {[...list, { key: "custom", label: "Pick a date and time…", at: null }].map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                role="radio"
                                aria-checked={preset === item.key}
                                onClick={() => setPreset(item.key)}
                                className={cn(
                                    "flex min-h-7 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent [&>svg]:size-3.5 [&>svg]:text-muted-foreground",
                                    preset === item.key && "bg-accent",
                                )}
                            >
                                {item.key === "custom" ? <Calendar /> : <Clock />}
                                <span>{item.label}</span>
                            </button>
                        ))}
                    </div>
                    {preset === "custom" && (
                        <FormField label="Until" htmlFor="snooze-at" error={custom && !timeValid ? "Pick a time in the future." : undefined}>
                            <Input id="snooze-at" type="datetime-local" value={custom} onChange={(event) => setCustom(event.target.value)} />
                        </FormField>
                    )}
                    {iso && timeValid && (
                        <p className="text-xs leading-4 text-muted-foreground">
                            Comes back {dateTime(iso)}. You get a notification. {player} gets no message, so tell them what you're waiting for.
                        </p>
                    )}
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    <div className="flex gap-2.5">
                        <FormField label="Project" htmlFor="snooze-project" className="flex-1">
                            <ProjectSelect id="snooze-project" value={projectId} onChange={setProjectId} options={options} />
                        </FormField>
                        <FormField label="Version" htmlFor="snooze-version" className="w-[120px] shrink-0">
                            <Input
                                id="snooze-version"
                                value={version}
                                onChange={(event) => setVersion(event.target.value)}
                                placeholder="1.4.31"
                                autoFocus
                            />
                        </FormField>
                    </div>
                    <ModField id="snooze-mod" project={project} value={mod} onChange={setMod} />
                    <p className="text-xs leading-4 text-muted-foreground">
                        Comes back when {projectLabel} {version.trim() || "that version"} reaches this player{reach ? `: ${reach}` : ""}. You
                        get a notification. {player} gets no message, so tell them what you're waiting for.
                    </p>
                </div>
            )}
            <ErrorNote error={action.error} />
            <div className="-mx-4 -mb-4 flex items-center justify-end gap-2 rounded-b-xl border-t bg-muted/50 p-4">
                <Button variant="outline" onClick={onDone}>
                    Cancel
                </Button>
                <Button onClick={() => void submit()} disabled={action.busy !== null || (mode === "time" ? !timeValid : !releaseValid)}>
                    {action.busy ? <Spinner /> : <AlarmClock />}
                    Snooze
                </Button>
            </div>
        </>
    );
}
