import { useState } from "react";
import {
    ArrowDown,
    ArrowRightLeft,
    ArrowUp,
    Bell,
    CircleSlash,
    Coins,
    Info,
    ListChecks,
    Lock,
    Pause,
    Pencil,
    Plus,
    RefreshCw,
    Shield,
    Siren,
    TriangleAlert,
    X,
    Zap,
} from "lucide-react";
import { toast } from "sonner";
import { SupportError } from "@/lib/support/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ErrorNote, NotBuilt } from "@/components/support/shared";
import { SaveDialog } from "@/components/support/settings/agent/common";
import {
    useConfirmOverflow,
    useIncidents,
    useSaveAgent,
    type AgentConfig,
    type AgentKey,
    type AgentStatus,
    type PoolUsage,
} from "@/components/support/settings/agent/data";
import { Card, GateRow, Head, MTable, Pill, Track, hhmm, isToday, shortDate } from "@/components/support/settings/agent/ui";

const money = (value: number) => `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

function StateBadge({ usage }: { usage: PoolUsage }) {
    if (usage.state === "in_use") {
        return (
            <Pill tone="green" dot>
                In use
            </Pill>
        );
    }
    if (usage.state === "empty") {
        return (
            <Pill tone="gray" square>
                {usage.empty_until ? `Empty until ${shortDate(usage.empty_until)}` : "Empty"}
            </Pill>
        );
    }
    return (
        <Pill tone="outline" square>
            {usage.state === "reserve" ? "Overflow only" : "Waiting"}
        </Pill>
    );
}

function sentLabel(iso: string | null | undefined): string {
    if (!iso) return "Not yet";
    return isToday(iso) ? "Today" : shortDate(iso);
}

export function KeyPoolSection({
    config,
    status,
    statusError,
    admin,
    focused,
}: {
    config: AgentConfig;
    status: AgentStatus | undefined;
    statusError: unknown;
    admin: boolean;
    focused: string | null;
}) {
    const reserve = config.key_pool.length > 0 ? config.key_pool[config.key_pool.length - 1] : null;
    const reserveName = reserve && reserve.grant_day === null ? `the ${reserve.organization}` : "the last organization";
    return (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
            <div className="flex min-w-0 flex-col gap-3">
                <PoolCard config={config} status={status} statusError={statusError} admin={admin} highlight={focused === "support_agent.key_pool"} />
                <OverflowCard config={config} admin={admin} reserveName={reserveName} highlight={focused === "support_agent.overflow"} />
            </div>
            <div className="flex min-w-0 flex-col gap-3">
                <Card>
                    <Head icon={<ListChecks />} title="How it spends" />
                    <div className="mt-2.5 flex flex-col gap-2.5 text-[13px] leading-[18px]">
                        <div className="flex items-start gap-2">
                            <ArrowDown className="mt-0.5 size-3.5 shrink-0" />
                            <span>Every turn uses the first plan that still has balance.</span>
                        </div>
                        <div className="flex items-start gap-2">
                            <CircleSlash className="mt-0.5 size-3.5 shrink-0" />
                            <span>When the API says the balance is too low, that organization is empty until its next grant, and the pool moves on.</span>
                        </div>
                        <div className="flex items-start gap-2">
                            <RefreshCw className="mt-0.5 size-3.5 shrink-0" />
                            <span>A turn that fails on balance retries once on the next organization, so the player still gets one reply.</span>
                        </div>
                        <div className="flex items-start gap-2">
                            <Zap className="mt-0.5 size-3.5 shrink-0" />
                            <span>
                                {reserveName.charAt(0).toUpperCase() + reserveName.slice(1)} is used only for incident overflow or with Overflow on.
                                Otherwise an empty pool pauses Frost.
                            </span>
                        </div>
                    </div>
                </Card>
                <AlertsCard status={status} reserveName={reserveName} />
            </div>
        </div>
    );
}

function PoolCard({
    config,
    status,
    statusError,
    admin,
    highlight,
}: {
    config: AgentConfig;
    status: AgentStatus | undefined;
    statusError: unknown;
    admin: boolean;
    highlight: boolean;
}) {
    const [editing, setEditing] = useState(false);
    const pool = config.key_pool;
    const usageOf = (name: string) => status?.key_pool.find((entry) => entry.organization === name);
    const plans = (status?.key_pool ?? []).filter((entry) => entry.state !== "reserve");
    const monthly = plans.reduce((sum, entry) => sum + entry.credit_usd, 0);
    const notBuilt = statusError instanceof SupportError && statusError.notBuilt;
    return (
        <Card setting="support_agent.key_pool" className={highlight ? "ring-2 ring-primary" : undefined}>
            <Head
                icon={<Coins />}
                title="Key pool"
                right={
                    <>
                        <span className="text-xs text-muted-foreground">Spent in order, never round robin</span>
                        {admin && !editing && (
                            <Button variant="ghost" size="xs" onClick={() => setEditing(true)}>
                                <Pencil />
                                Edit
                            </Button>
                        )}
                    </>
                }
            />
            {editing ? (
                <PoolEditor pool={pool} onDone={() => setEditing(false)} />
            ) : pool.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                    No organizations yet. Until one is added, Frost has no key to use.
                </p>
            ) : (
                <div className="-mx-4 mt-2.5 overflow-x-auto">
                    <MTable
                        heads={[{ label: "", width: 36 }, { label: "Organization" }, { label: "Balance used", width: 170 }, { label: "Next grant", width: 110 }, { label: "State", width: 150 }]}
                    >
                        {pool.map((key, index) => {
                            const usage = usageOf(key.organization);
                            return (
                                <tr key={key.organization} data-sel={usage?.state === "in_use"}>
                                    <td className="text-muted-foreground tabular-nums">{index + 1}</td>
                                    <td>
                                        <div className="flex min-w-0 items-center gap-2">
                                            <span className="font-medium">{key.organization}</span>
                                            <span className="truncate font-mono text-xs text-muted-foreground">{key.key_ref}</span>
                                        </div>
                                    </td>
                                    <td>
                                        {usage ? (
                                            <div className="flex flex-col gap-1">
                                                <span className="text-xs tabular-nums">
                                                    {money(usage.used_usd)} of {money(usage.credit_usd)}
                                                </span>
                                                <Track percent={(usage.used_usd / Math.max(1, usage.credit_usd)) * 100} />
                                            </div>
                                        ) : (
                                            <span className="text-xs text-muted-foreground">No data</span>
                                        )}
                                    </td>
                                    <td className={key.grant_day === null ? "text-muted-foreground" : undefined}>
                                        {usage?.next_grant ? shortDate(usage.next_grant) : key.grant_day === null ? "No grant" : `Day ${key.grant_day}`}
                                    </td>
                                    <td>{usage ? <StateBadge usage={usage} /> : null}</td>
                                </tr>
                            );
                        })}
                    </MTable>
                </div>
            )}
            {notBuilt && <NotBuilt what="Balances and state" className="mt-3" />}
            <div className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
                <Info className="mt-0.5 size-3 shrink-0" />
                <span>
                    {monthly > 0 ? `${money(monthly)} a month from the plans. ` : ""}Keys are sops secrets. Usage comes from the Usage and Cost API, so
                    stats add up across all {pool.length}.
                </span>
            </div>
        </Card>
    );
}

const MAX_POOL = 20;
const MAX_TEXT = 200;
const DEFAULT_CREDIT = 200;

interface PoolRow {
    id: number;
    organization: string;
    key_ref: string;
    grant_day: string;
    credit: string;
}

function textError(value: string, what: string): string | null {
    if (!value.trim()) return `Add the ${what}.`;
    if ([...value.trim()].length > MAX_TEXT) return `Keep the ${what} under ${MAX_TEXT} characters.`;
    return null;
}

function rowError(row: PoolRow, index: number, rows: PoolRow[]): string | null {
    const organization = textError(row.organization, "organization");
    if (organization) return organization;
    if (rows.findIndex((other) => other.organization.trim() === row.organization.trim()) !== index) return "Each organization can only be listed once.";
    const key = textError(row.key_ref, "key reference");
    if (key) return key;
    if (!row.grant_day.trim()) return index === rows.length - 1 ? null : "Only the last organization can go without a grant day.";
    const day = Number(row.grant_day);
    if (!Number.isInteger(day) || day < 1 || day > 31) return "The grant day is a day of the month, 1 to 31.";
    const credit = Number(row.credit);
    if (!Number.isInteger(credit) || credit < 1) return "Monthly credit is a whole number of dollars, at least 1.";
    return null;
}

function toKey(row: PoolRow): AgentKey {
    const day = row.grant_day.trim() ? Number(row.grant_day) : null;
    return {
        organization: row.organization.trim(),
        key_ref: row.key_ref.trim(),
        grant_day: day,
        monthly_credit_usd: Number(row.credit) || DEFAULT_CREDIT,
    };
}

function PoolEditor({ pool, onDone }: { pool: AgentKey[]; onDone: () => void }) {
    const [rows, setRows] = useState<PoolRow[]>(() =>
        pool.map((key, index) => ({
            id: index,
            organization: key.organization,
            key_ref: key.key_ref,
            grant_day: key.grant_day === null ? "" : String(key.grant_day),
            credit: String(key.monthly_credit_usd ?? DEFAULT_CREDIT),
        })),
    );
    const [nextId, setNextId] = useState(pool.length);
    const [confirming, setConfirming] = useState(false);
    const save = useSaveAgent();

    const errors = rows.map((row, index) => rowError(row, index, rows));
    const valid = errors.every((error) => error === null);
    const keys = rows.map(toKey);
    const shape = (list: AgentKey[]) =>
        JSON.stringify(list.map((key) => [key.organization, key.key_ref, key.grant_day, key.monthly_credit_usd ?? DEFAULT_CREDIT]));
    const dirty = shape(keys) !== shape(pool);
    const before = new Set(pool.map((key) => key.organization));
    const after = new Set(keys.map((key) => key.organization));
    const added = keys.filter((key) => !before.has(key.organization)).map((key) => key.organization);
    const removed = pool.filter((key) => !after.has(key.organization)).map((key) => key.organization);

    const update = (id: number, change: Partial<PoolRow>) => setRows(rows.map((row) => (row.id === id ? { ...row, ...change } : row)));
    const move = (from: number, to: number) => {
        if (to < 0 || to >= rows.length) return;
        const next = [...rows];
        const [row] = next.splice(from, 1);
        next.splice(to, 0, row);
        setRows(next);
    };
    const add = () => {
        setRows([...rows, { id: nextId, organization: "", key_ref: "", grant_day: "", credit: String(DEFAULT_CREDIT) }]);
        setNextId(nextId + 1);
    };

    const confirm = (reason: string) => {
        save.mutate(
            { patch: { key_pool: keys }, reason },
            {
                onSuccess: () => {
                    setConfirming(false);
                    toast.success("Key pool saved.");
                    onDone();
                },
            },
        );
    };

    return (
        <div className="mt-2.5 flex flex-col gap-2 rounded-lg border p-2">
            {rows.length === 0 && (
                <p className="px-1 py-2 text-center text-sm text-muted-foreground">No organizations. Frost has no key to use until you add one.</p>
            )}
            {rows.map((row, index) => (
                <div key={row.id} className="flex flex-col gap-1.5 rounded-md border px-2 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="w-4 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                        <Input
                            value={row.organization}
                            onChange={(event) => update(row.id, { organization: event.target.value })}
                            placeholder="Organization"
                            aria-label={`Organization ${index + 1}`}
                            className="h-7 min-w-[8rem] flex-1 text-[13px] md:text-[13px]"
                        />
                        <Input
                            value={row.key_ref}
                            onChange={(event) => update(row.id, { key_ref: event.target.value })}
                            placeholder="Key reference"
                            aria-label={`Key reference for organization ${index + 1}`}
                            className="h-7 min-w-[8rem] flex-1 font-mono text-xs md:text-xs"
                        />
                        <span className="flex items-center gap-0.5">
                            <Button variant="ghost" size="icon-xs" aria-label="Move up" disabled={index === 0} onClick={() => move(index, index - 1)}>
                                <ArrowUp />
                            </Button>
                            <Button variant="ghost" size="icon-xs" aria-label="Move down" disabled={index === rows.length - 1} onClick={() => move(index, index + 1)}>
                                <ArrowDown />
                            </Button>
                            <Button variant="ghost" size="icon-xs" aria-label={`Remove ${row.organization || `organization ${index + 1}`}`} onClick={() => setRows(rows.filter((item) => item.id !== row.id))}>
                                <X />
                            </Button>
                        </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pl-5.5 text-xs text-muted-foreground">
                        <label className="flex items-center gap-1.5">
                            Grant day
                            <Input
                                value={row.grant_day}
                                inputMode="numeric"
                                onChange={(event) => update(row.id, { grant_day: event.target.value.replace(/\D/g, "").slice(0, 2) })}
                                placeholder="None"
                                className="h-7 w-16 text-[13px] tabular-nums md:text-[13px]"
                            />
                        </label>
                        {row.grant_day.trim() && (
                            <label className="flex items-center gap-1.5">
                                Monthly credit, $
                                <Input
                                    value={row.credit}
                                    inputMode="numeric"
                                    onChange={(event) => update(row.id, { credit: event.target.value.replace(/\D/g, "").slice(0, 7) })}
                                    className="h-7 w-20 text-[13px] tabular-nums md:text-[13px]"
                                />
                            </label>
                        )}
                        {!row.grant_day.trim() && index === rows.length - 1 && <span>No grant, so it's only used for overflow.</span>}
                    </div>
                    {errors[index] && <p className="pl-5.5 text-xs text-destructive">{errors[index]}</p>}
                </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Button variant="outline" size="sm" onClick={add} disabled={rows.length >= MAX_POOL}>
                    <Plus />
                    Add organization
                </Button>
                <span className="flex gap-2">
                    <Button variant="ghost" size="sm" onClick={onDone}>
                        Cancel
                    </Button>
                    <Button size="sm" onClick={() => setConfirming(true)} disabled={!dirty || !valid}>
                        Save
                    </Button>
                </span>
            </div>
            <SaveDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Save the key pool?"
                description="Frost spends from the new order from its next turn."
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            >
                <div className="flex flex-col gap-1.5 text-sm">
                    {added.length > 0 && <p className="break-words text-emerald-700 dark:text-emerald-300">Adding: {added.join(", ")}</p>}
                    {removed.length > 0 && <p className="break-words text-red-700 dark:text-red-300">Removing: {removed.join(", ")}</p>}
                    {!added.length && !removed.length && <p className="text-muted-foreground">Same organizations, with new order or details.</p>}
                </div>
            </SaveDialog>
        </div>
    );
}

function OverflowCard({ config, admin, reserveName, highlight }: { config: AgentConfig; admin: boolean; reserveName: string; highlight: boolean }) {
    const [pending, setPending] = useState<boolean | null>(null);
    const save = useSaveAgent();
    const incidents = useIncidents();
    const reconfirm = useConfirmOverflow();
    const overflowing = (incidents.data ?? []).filter(
        (incident) => incident.status !== "fixed" && incident.overflow_until && new Date(incident.overflow_until).getTime() > Date.now(),
    );
    const confirm = (reason: string) => {
        if (pending === null) return;
        save.mutate(
            { patch: { overflow: pending }, reason },
            {
                onSuccess: () => {
                    setPending(null);
                    toast.success(pending ? "Overflow is on." : "Overflow is off.");
                },
            },
        );
    };
    return (
        <Card setting="support_agent.overflow" className={highlight ? "ring-2 ring-primary" : undefined}>
            <Head
                icon={<Shield />}
                title="Overflow"
                right={
                    <Pill tone="gray" icon={<Lock />}>
                        Needs Administrator
                    </Pill>
                }
            />
            <div className="-mx-4 mt-2 -mb-4 flex flex-col">
                <GateRow
                    className="px-4 py-2.5"
                    icon={<Switch checked={config.overflow} disabled={!admin} onCheckedChange={setPending} aria-label="Overflow" />}
                    title="Overflow"
                    value={config.overflow ? "On" : "Off"}
                >
                    Lets every ticket use {reserveName} once the plans are empty.
                </GateRow>
                {overflowing.map((incident) => (
                    <GateRow
                        key={incident.id}
                        className="px-4 py-2.5"
                        icon={<Siren className="text-amber-700 dark:text-amber-400" />}
                        title={`Incident overflow · ${incident.title}`}
                        value={
                            admin ? (
                                <Button
                                    variant="outline"
                                    size="xs"
                                    className="text-foreground"
                                    disabled={reconfirm.isPending}
                                    onClick={() => reconfirm.mutate(incident.id, { onSuccess: () => toast.success("Incident overflow re-confirmed for 24 hours.") })}
                                >
                                    <RefreshCw />
                                    Re-confirm
                                </Button>
                            ) : undefined
                        }
                    >
                        Only that incident's tickets may use it. Lapses at {hhmm(incident.overflow_until)} unless re-confirmed.
                    </GateRow>
                ))}
            </div>
            {reconfirm.error ? <ErrorNote error={reconfirm.error} className="mt-6" /> : null}
            <SaveDialog
                open={pending !== null}
                onOpenChange={(open) => {
                    if (!open) setPending(null);
                }}
                title={pending ? "Turn overflow on?" : "Turn overflow off?"}
                description={
                    pending
                        ? `Once the plans are empty, every ticket's turns spend from ${reserveName}.`
                        : "Once the plans are empty, Frost pauses until the next grant, except on incidents with overflow."
                }
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            />
        </Card>
    );
}

function AlertsCard({ status, reserveName }: { status: AgentStatus | undefined; reserveName: string }) {
    const incidents = useIncidents();
    const alerts = status?.pool_alerts;
    const lapse = (incidents.data ?? [])
        .map((incident) => incident.overflow_until)
        .filter((until): until is string => !!until && new Date(until).getTime() > Date.now())
        .sort()[0];
    const hours = lapse ? Math.max(1, Math.round((new Date(lapse).getTime() - Date.now()) / 3_600_000)) : null;
    return (
        <Card>
            <Head icon={<Bell />} title="Alerts to admins" right={<span className="text-xs text-muted-foreground">Panel feed and Web Push</span>} />
            <div className="-mx-4 mt-2 -mb-4 flex flex-col">
                <GateRow
                    className="px-4 py-2.5"
                    icon={<ArrowRightLeft />}
                    title={alerts?.switched_to ? `Moved to ${alerts.switched_to}` : "Moved to the next plan"}
                    value={sentLabel(alerts?.switched_at)}
                >
                    {alerts?.switched_at && alerts.switched_from
                        ? `${alerts.switched_from} ran out. Sent ${isToday(alerts.switched_at) ? "today" : `on ${shortDate(alerts.switched_at)}`} at ${hhmm(alerts.switched_at)}.`
                        : "Sent when a plan runs out and the pool moves on."}
                </GateRow>
                <GateRow
                    className="px-4 py-2.5"
                    icon={<TriangleAlert className="text-amber-700 dark:text-amber-400" />}
                    title={`Reached ${reserveName}`}
                    value={sentLabel(alerts?.reserve_at)}
                >
                    Sent when an admin's overflow or an incident's overflow first uses it.
                </GateRow>
                <GateRow
                    className="px-4 py-2.5"
                    icon={<Siren className="text-amber-700 dark:text-amber-400" />}
                    title="Incident overflow needs re-confirming"
                    value={hours !== null ? `In ${hours} h` : "Not yet"}
                >
                    Sent before it lapses, every 24 h.
                </GateRow>
                <GateRow
                    className="px-4 py-2.5"
                    icon={<Pause className="text-destructive" />}
                    title="Pool exhausted · Frost paused"
                    value={sentLabel(alerts?.exhausted_at)}
                >
                    Every plan empty and no overflow. Frost waits for the next grant.
                </GateRow>
            </div>
        </Card>
    );
}
