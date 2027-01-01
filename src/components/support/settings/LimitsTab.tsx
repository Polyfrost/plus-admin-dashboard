import { useEffect, useState } from "react";
import { Bot, Check, Gauge, History, Hourglass, Lock, LockOpen, Pencil, Shield, ShieldAlert, ShieldPlus, SlidersHorizontal, Timer } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSupportAccess } from "@/lib/support/access";
import { SupportError } from "@/lib/support/api";
import { CATEGORIES, categoryLabel } from "@/lib/support/copy";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorNote, NotBuilt, QueryState, Spinner } from "@/components/support/shared";
import { ChangeList, SaveDialog } from "@/components/support/settings/agent/common";
import {
    useAgentSettings,
    useAgentStatus,
    useConfirmLegal,
    useSaveAgent,
    useSaveWaitSettings,
    useSettingFocus,
    useWaitSettings,
    type AgentConfig,
    type AgentStatus,
} from "@/components/support/settings/agent/data";
import { NumberFields, SaveNumbers, useNumbers, type NumSpec } from "@/components/support/settings/agent/numbers";
import { Alert, Card, Head, Meter, NumField, Pill, type PillTone } from "@/components/support/settings/agent/ui";
import { ListEditor, linkError, phraseError } from "@/components/support/settings/limits/ListEditor";
import { SuggestedSites } from "@/components/support/settings/limits/SuggestedSites";
import { KeyPoolSection } from "@/components/support/settings/limits/KeyPool";
import { KillSwitchButton } from "@/components/support/settings/agent/KillSwitch";
import { SettingsActions, SettingsDescription } from "@/components/support/settings/agent/SettingsActions";

const CAPS: NumSpec[] = [
    { path: "caps.replies_per_ticket", label: "Check in after", suffix: "replies", help: "Then Frost decides each turn whether to go on or hand off." },
    { path: "caps.ownership_days", label: "Agent ownership", suffix: "days", help: "Paused while escalated or in an incident." },
    { path: "caps.turns_per_contact_per_day", label: "Turns per contact", suffix: "per day", help: "Then Frost hands off." },
    { path: "caps.turns_per_hour", label: "Turns in total", suffix: "per hour", help: "Then new tickets go Up for grabs." },
];

const PACING: NumSpec[] = [
    { path: "pacing.opus_off_percent", label: "Opus off at", suffix: "%", help: "Sonnet hands off instead." },
    { path: "pacing.new_tickets_off_percent", label: "To staff at", suffix: "%", help: "New crash, bug and performance tickets go Up for grabs." },
    { path: "pacing.hard_stop_percent", label: "Hard stop at", suffix: "%", help: "No turns run." },
];

const CAPS_AND_PACING = [...CAPS, ...PACING];

const MORE: NumSpec[] = [
    { path: "budget.turn_input_tokens", label: "Input tokens per turn", suffix: "tokens", help: "A turn at its budget replies with what it has." },
    { path: "budget.ticket_input_tokens", label: "Input tokens per ticket", suffix: "tokens", help: "A ticket at its budget hands off." },
    { path: "budget.turn_log_bytes", label: "Log text per turn", suffix: "KB", factor: 1024 },
    { path: "budget.ticket_log_bytes", label: "Log text per ticket", suffix: "KB", factor: 1024 },
    { path: "watchdog_minutes", label: "Watchdog", suffix: "minutes", help: "Added to the quiet window. An unanswered ticket hands off after this." },
    { path: "error_trip", label: "Circuit breaker", suffix: "failed turns", help: "In a row before Frost turns itself off." },
    { path: "caps.linked_first_percent", label: "Linked contacts first at", suffix: "% of the hourly cap", help: "Past this, Discord-only contacts wait." },
];

const LINK_APPROVAL: NumSpec = {
    path: "link_approval_timeout_secs",
    label: "Link approval",
    suffix: "minutes",
    factor: 60,
    help: "Then Frost sends without the link.",
};

const PACING_STEPS: { label: string; tone: PillTone }[] = [
    { label: "Normal", tone: "green" },
    { label: "Opus off", tone: "amber" },
    { label: "To staff", tone: "amber" },
    { label: "Hard stop", tone: "red" },
];

const ORDINALS = ["1st", "2nd", "3rd"];

const money = (value: number) => `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function ManageGate() {
    return (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <LockOpen className="size-3" />
            Manage support
        </span>
    );
}

export function LimitsTab() {
    const settings = useAgentSettings();
    return (
        <QueryState query={settings} what="Agent settings" rows={6}>
            {settings.data && <Limits config={settings.data} />}
        </QueryState>
    );
}

function Limits({ config }: { config: AgentConfig }) {
    const access = useSupportAccess();
    const focused = useSettingFocus(true);
    const status = useAgentStatus();
    const manage = access.manage;
    const admin = access.admin;

    const [poolNode, setPoolNode] = useState<HTMLDivElement | null>(null);
    const [capsNode, setCapsNode] = useState<HTMLDivElement | null>(null);
    const lead = useLeadSection(admin ? [poolNode, capsNode] : [capsNode, poolNode]);
    const poolLeads = lead !== null && lead === poolNode;

    const pool = (
        <div ref={setPoolNode} className="flex flex-col gap-4">
            {admin && status.data && !status.data.legal_check_confirmed && <LegalCheck />}
            <KeyPoolSection config={config} status={status.data} statusError={status.error} admin={admin} focused={focused} />
        </div>
    );

    return (
        <div className="flex flex-col gap-4">
            {poolLeads ? (
                <SettingsDescription text="Which Console organization pays for Frost right now." />
            ) : (
                <SettingsActions>
                    <KillSwitchButton />
                </SettingsActions>
            )}
            {admin && pool}
            <div ref={setCapsNode} className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-3">
                    <RightNow config={config} status={status.data} error={status.error} />
                    <CapsCard config={config} canEdit={manage} focused={focused} />
                    <MoreLimits config={config} canEdit={manage} focused={focused} />
                </div>
                <div className="flex min-w-0 flex-col gap-3">
                    <SafetyKeys config={config} admin={admin} focused={focused} />
                    <Waits config={config} canEdit={manage} focused={focused} />
                    <MoreSafety config={config} admin={admin} focused={focused} />
                </div>
            </div>
            {!admin && pool}
        </div>
    );
}

function useLeadSection(nodes: (HTMLElement | null)[]): HTMLElement | null {
    const [lead, setLead] = useState<HTMLElement | null>(null);
    const [first, second] = nodes;
    useEffect(() => {
        const list = [first, second].filter((node): node is HTMLElement => node !== null);
        if (list.length === 0) return;
        const update = () => {
            const line = Math.min(window.innerHeight / 3, 240);
            setLead(list.find((node) => node.getBoundingClientRect().bottom > line) ?? list[list.length - 1]);
        };
        update();
        document.addEventListener("scroll", update, true);
        window.addEventListener("resize", update);
        return () => {
            document.removeEventListener("scroll", update, true);
            window.removeEventListener("resize", update);
        };
    }, [first, second]);
    return lead;
}

function LegalCheck() {
    const confirm = useConfirmLegal();
    return (
        <Alert
            tone="warn"
            icon={<ShieldAlert />}
            title="Check with legal before the key pool goes live"
            actions={
                <Button
                    variant="outline"
                    size="sm"
                    disabled={confirm.isPending}
                    onClick={() => confirm.mutate(undefined, { onSuccess: () => toast.success("Legal check marked as confirmed.") })}
                >
                    {confirm.isPending ? <Spinner /> : <Check />}
                    Mark confirmed
                </Button>
            }
        >
            Credits may only be used by the account they're tied to and can't be transferred. Polyfrost owns all 7 organizations, which fits. The
            terms don't say whether one company may split its usage across several plans' credits. Confirm with Polyfrost's legal contact or
            Anthropic. Only admins see this until it's confirmed.
            {confirm.error ? <ErrorNote error={confirm.error} className="mt-1" /> : null}
        </Alert>
    );
}

function RightNow({ config, status, error }: { config: AgentConfig; status: AgentStatus | undefined; error: unknown }) {
    const notBuilt = error instanceof SupportError && error.notBuilt;
    const cap = config.caps.turns_per_hour;
    const linked = config.caps.linked_first_percent;
    const step = PACING_STEPS[Math.min(PACING_STEPS.length - 1, Math.max(0, status?.pacing_step ?? 0))];
    const paying = status ? status.key_pool.findIndex((entry) => entry.state === "in_use") : -1;
    const payer = paying >= 0 && status ? status.key_pool[paying] : null;
    return (
        <Card>
            <Head
                icon={<Gauge />}
                title="Right now"
                right={
                    status ? (
                        <Pill tone="green" dot>
                            Live
                        </Pill>
                    ) : null
                }
            />
            {status ? (
                <div className="mt-3 flex flex-col gap-4">
                    <Meter
                        label="Turns this hour"
                        right={`${status.turns_this_hour} of ${cap}`}
                        percent={(status.turns_this_hour / Math.max(1, cap)) * 100}
                        tick={linked}
                        help={`Past ${Math.round((cap * linked) / 100)} (${linked}%), linked contacts' turns go first and Discord-only contacts wait.`}
                    />
                    <Meter
                        label="Today's budget"
                        right={
                            <>
                                {money(status.spend_today_usd)} of {money(status.budget_today_usd)} ·{" "}
                                <Pill tone={step.tone} square>
                                    {step.label}
                                </Pill>
                            </>
                        }
                        percent={(status.spend_today_usd / Math.max(0.01, status.budget_today_usd)) * 100}
                        help={`Each plan's credit left, spread over the days to its grant and weighted by weekday. Counts Frost's turns plus screening, the daily audit and issue guesses.${
                            payer ? ` Paid from ${payer.organization}, the ${ORDINALS[paying] ?? `${paying + 1}th`} of ${status.key_pool.length}.` : ""
                        }`}
                    />
                    <div className="flex items-center gap-2 text-[13px]">
                        <Bot className="size-3.5" />
                        <span>{status.tickets_owned} tickets owned</span>
                        <span className="text-muted-foreground">·</span>
                        <span>{status.at_reply_cap_this_week} handed off at a cap this week</span>
                    </div>
                </div>
            ) : notBuilt ? (
                <NotBuilt what="Live turns and spend" className="mt-3" />
            ) : error ? (
                <ErrorNote error={error} className="mt-3" />
            ) : (
                <div className="mt-3 h-32 animate-pulse rounded-lg bg-muted/50" />
            )}
        </Card>
    );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function useWeekdayWeights(config: AgentConfig) {
    const stored = config.pacing.weekday_weights;
    const [draft, setDraft] = useState<string[] | null>(null);
    const text = (index: number) => draft?.[index] ?? String(stored[index] ?? "");
    const values = WEEKDAYS.map((_, index) => (text(index) === "" ? Number.NaN : Number(text(index))));
    const bad = (index: number) => !Number.isFinite(values[index]) || values[index] <= 0 || values[index] > 10;
    const changed = draft !== null && values.some((value, index) => value !== stored[index]);
    return {
        text,
        set: (index: number, value: string) =>
            setDraft((previous) => {
                const next = previous ?? WEEKDAYS.map((_, day) => String(stored[day] ?? ""));
                return next.map((entry, day) => (day === index ? value : entry));
            }),
        bad: (index: number) => changed && bad(index),
        changed,
        invalid: changed && WEEKDAYS.some((_, index) => bad(index)),
        reset: () => setDraft(null),
        patch: () => (changed ? { pacing: { weekday_weights: values } } : {}),
        rows: () =>
            changed
                ? [{ label: "Weekday weights", before: stored.join(", "), after: WEEKDAYS.map((_, index) => text(index)).join(", ") }]
                : [],
    };
}

function CapsCard({ config, canEdit, focused }: { config: AgentConfig; canEdit: boolean; focused: string | null }) {
    const numbers = useNumbers(config, CAPS_AND_PACING);
    const weights = useWeekdayWeights(config);
    const form = {
        ...numbers,
        invalid: numbers.invalid || weights.invalid,
        reset: () => {
            numbers.reset();
            weights.reset();
        },
    };
    return (
        <Card setting="support_agent.caps" className={focused === "support_agent.caps" || focused === "support_agent.pacing" ? "ring-2 ring-primary" : undefined}>
            <Head icon={<SlidersHorizontal />} title="Caps" right={<ManageGate />} />
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <NumberFields form={form} specs={CAPS} canEdit={canEdit} focused={focused} idPrefix="caps" />
                <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2">
                    <span className="text-sm font-medium">When a cap pauses Frost</span>
                    <span className="text-[13px] leading-[18px] text-muted-foreground">
                        New tickets show "Agent paused" in Up for grabs until it resets. Admins get a panel feed post and a Web Push.
                    </span>
                </div>
            </div>
            <p className="mt-3.5 text-[13px] font-medium" data-setting="support_agent.pacing">
                Daily pacing <span className="text-xs font-normal text-muted-foreground">· % of today's budget, resets at 00:00 UTC</span>
            </p>
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <NumberFields form={form} specs={PACING} canEdit={canEdit} focused={focused} idPrefix="pacing" />
            </div>
            <div
                data-setting="support_agent.pacing.weekday_weights"
                className={cn("mt-3 flex flex-col gap-1.5 rounded-md", focused === "support_agent.pacing.weekday_weights" && "ring-2 ring-primary ring-offset-4 ring-offset-card")}
            >
                <span className="text-sm font-medium">Weekday weights</span>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                    {WEEKDAYS.map((day, index) => (
                        <NumField
                            key={day}
                            id={`pacing-weekday-${index}`}
                            label={<span className="text-xs font-normal text-muted-foreground">{day}</span>}
                            value={weights.text(index)}
                            onChange={(value) => weights.set(index, value)}
                            disabled={!canEdit}
                            invalid={weights.bad(index)}
                            decimal
                        />
                    ))}
                </div>
                <span className="text-xs text-muted-foreground">
                    Each day's share of the budget. 1 is an average day, so 1.2 gets a fifth more. Each one is above 0 and at most 10.
                </span>
            </div>
            <SaveNumbers
                form={form}
                label="Save caps"
                canEdit={canEdit}
                always
                extraPatch={weights.patch()}
                extraRows={weights.rows()}
                dirtyExtra={weights.changed}
                onSaved={weights.reset}
            />
        </Card>
    );
}

function MoreLimits({ config, canEdit, focused }: { config: AgentConfig; canEdit: boolean; focused: string | null }) {
    const form = useNumbers(config, MORE);
    return (
        <Card setting="support_agent.budget" className={focused === "support_agent.budget" ? "ring-2 ring-primary" : undefined}>
            <Head icon={<Hourglass />} title="Budgets and timers" right={<ManageGate />} />
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <NumberFields form={form} specs={MORE} canEdit={canEdit} focused={focused} idPrefix="more" />
            </div>
            <SaveNumbers form={form} label="Save budgets and timers" canEdit={canEdit} />
        </Card>
    );
}

function SafetyKeys({ config, admin, focused }: { config: AgentConfig; admin: boolean; focused: string | null }) {
    const isFocused = (key: string) => focused === `support_agent.${key}`;
    const lower = (entry: string) => entry.trim().toLowerCase();
    return (
        <Card>
            <Head
                icon={<Shield />}
                title="Safety keys"
                right={
                    <Pill tone="gray" icon={<Lock />}>
                        Needs Administrator
                    </Pill>
                }
            />
            <p className="mt-1 mb-3.5 text-xs text-muted-foreground">
                {admin
                    ? "These decide what Frost may say. Every change goes to History."
                    : "You can read these. Only admins change them, and every change goes to History."}
            </p>
            <div className="flex flex-col gap-3">
                <ListEditor
                    title="Link allowlist"
                    path="link_allowlist"
                    values={config.link_allowlist}
                    canEdit={admin}
                    validate={(entry) => linkError(entry, false)}
                    normalize={lower}
                    highlight={isFocused("link_allowlist")}
                    preview={8}
                    unit="hosts"
                    description="Other links wait for a staff member to approve them. Discord invites and mentions are always blocked."
                />
                <SuggestedSites admin={admin} />
                <ListEditor
                    title="Human-only keywords"
                    path="human_only_keywords"
                    values={config.human_only_keywords}
                    canEdit={admin}
                    validate={phraseError}
                    highlight={isFocused("human_only_keywords")}
                    preview={6}
                    description="A player who writes one of these goes straight to staff. Keep the same entries in each supported language."
                />
                {config.human_only_categories && (
                    <HumanOnlyCategories
                        values={config.human_only_categories}
                        admin={admin}
                        highlight={isFocused("human_only_categories")}
                    />
                )}
                <ListEditor
                    title="Self-harm and threats"
                    path="self_harm_keywords"
                    values={config.self_harm_keywords}
                    canEdit={admin}
                    validate={phraseError}
                    highlight={isFocused("self_harm_keywords")}
                    preview={6}
                    description="These go straight to staff too, and the ticket also gets high priority and alerts admins."
                />
                <ListEditor
                    title="Data loss and account security"
                    path="data_loss_keywords"
                    values={config.data_loss_keywords}
                    canEdit={admin}
                    validate={phraseError}
                    highlight={isFocused("data_loss_keywords")}
                    preview={6}
                    description="The ticket gets high priority. Frost asks once for the details staff need, then hands off."
                />
                <ListEditor
                    title="Money patterns"
                    path="money_patterns"
                    values={config.money_patterns}
                    canEdit={admin}
                    validate={phraseError}
                    highlight={isFocused("money_patterns")}
                    preview={6}
                />
                <ListEditor
                    title="Secret patterns"
                    path="secret_patterns"
                    values={config.secret_patterns}
                    canEdit={admin}
                    validate={phraseError}
                    highlight={isFocused("secret_patterns")}
                    preview={6}
                />
                <Screening config={config} admin={admin} focused={focused} />
            </div>
        </Card>
    );
}

function HumanOnlyCategories({ values, admin, highlight }: { values: string[]; admin: boolean; highlight: boolean }) {
    const [draft, setDraft] = useState<string[] | null>(null);
    const [confirming, setConfirming] = useState(false);
    const save = useSaveAgent();
    const options = [...CATEGORIES, ...values.filter((value) => !CATEGORIES.includes(value))];
    const picked = options.filter((option) => (draft ?? values).includes(option));
    const dirty = draft !== null && (picked.length !== values.length || picked.some((value) => !values.includes(value)));
    const names = (items: string[]) => (items.length ? items.map(categoryLabel).join(", ") : "None");
    const confirm = (reason: string) =>
        save.mutate(
            { patch: { human_only_categories: picked }, reason },
            {
                onSuccess: () => {
                    setConfirming(false);
                    setDraft(null);
                    toast.success("Human-only categories saved.");
                },
            },
        );
    return (
        <div
            data-setting="support_agent.human_only_categories"
            className={cn("flex min-w-0 flex-col gap-2 rounded-md", highlight && "ring-2 ring-primary ring-offset-4 ring-offset-card")}
        >
            <div className="flex items-center gap-2">
                <span className="text-[13px] font-medium">Human-only categories</span>
                <span className="text-xs text-muted-foreground">{values.length}</span>
                {draft === null && (
                    <Button variant="ghost" size="xs" className="ml-auto" disabled={!admin} onClick={() => setDraft(values)}>
                        <Pencil />
                        Edit
                    </Button>
                )}
            </div>
            {draft === null ? (
                <div className="flex min-h-8 flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-input px-2 py-1.5">
                    {values.length === 0 ? (
                        <span className="px-1 text-xs text-muted-foreground">Empty</span>
                    ) : (
                        values.map((value) => (
                            <span key={value} className="inline-flex h-[22px] max-w-full items-center truncate rounded-md bg-muted px-2 text-xs">
                                {categoryLabel(value)}
                            </span>
                        ))
                    )}
                </div>
            ) : (
                <div className="flex flex-col gap-2 rounded-lg border p-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {options.map((option) => (
                            <label key={option} className="flex items-center gap-2 text-[13px]">
                                <Checkbox
                                    checked={picked.includes(option)}
                                    onCheckedChange={(checked) =>
                                        setDraft(checked === true ? [...picked, option] : picked.filter((value) => value !== option))
                                    }
                                />
                                {categoryLabel(option)}
                            </label>
                        ))}
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                        <Button variant="ghost" onClick={() => setDraft(null)}>
                            Cancel
                        </Button>
                        <Button onClick={() => setConfirming(true)} disabled={!dirty}>
                            Save
                        </Button>
                    </div>
                </div>
            )}
            <p className="text-xs text-muted-foreground">Tickets in these categories go straight to staff. Frost never answers them.</p>
            <SaveDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Save human-only categories?"
                description="Frost uses the new list from its next request."
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            >
                <ChangeList rows={[{ label: "Human-only categories", before: names(values), after: names(picked) }]} />
            </SaveDialog>
        </div>
    );
}

const SCREENING: NumSpec[] = [
    { path: "screening.cutoff_flags", label: "Flags before a cutoff", suffix: "flags" },
    { path: "screening.cutoff_window_days", label: "Within", suffix: "days" },
    { path: "screening.cutoff_days", label: "Cutoff length", suffix: "days", help: "Their tickets go straight to staff." },
];

function Screening({ config, admin, focused }: { config: AgentConfig; admin: boolean; focused: string | null }) {
    const [editing, setEditing] = useState(false);
    const form = useNumbers(config, SCREENING);
    const { cutoff_flags, cutoff_window_days, cutoff_days, jailbreak_list } = config.screening;
    return (
        <div data-setting="support_agent.screening" className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
                <span className="text-[13px] font-medium">Screening</span>
                <span className="text-xs text-muted-foreground">and jailbreak list</span>
                <Button variant="ghost" size="xs" className="ml-auto" disabled={!admin} onClick={() => setEditing(!editing)}>
                    <Pencil />
                    {editing ? "Done" : "Edit"}
                </Button>
            </div>
            {!editing ? (
                <span className="text-[13px] leading-[18px] text-muted-foreground">
                    {cutoff_flags} flags in {cutoff_window_days} days cut a contact off from Frost for {cutoff_days} days. Jailbreak list:{" "}
                    {jailbreak_list.length} strings.
                </span>
            ) : (
                <div className="flex flex-col gap-3 rounded-lg border p-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <NumberFields form={form} specs={SCREENING} canEdit={admin} focused={focused} idPrefix="screening" />
                    </div>
                    <SaveNumbers form={form} label="Save cutoff" canEdit={admin} />
                    <ListEditor
                        title="Jailbreak list"
                        path="screening.jailbreak_list"
                        values={jailbreak_list}
                        canEdit={admin}
                        validate={phraseError}
                        description="Known strings the local filter flags before the classifier runs."
                    />
                </div>
            )}
        </div>
    );
}

function MoreSafety({ config, admin, focused }: { config: AgentConfig; admin: boolean; focused: string | null }) {
    const lower = (entry: string) => entry.trim().toLowerCase();
    return (
        <Card>
            <Head
                icon={<ShieldPlus />}
                title="More safety lists"
                right={
                    <Pill tone="gray" icon={<Lock />}>
                        Needs Administrator
                    </Pill>
                }
            />
            <div className="mt-3 flex flex-col gap-3">
                <ListEditor
                    title="Shared hosts and link shorteners"
                    path="shared_hosts"
                    values={config.shared_hosts}
                    canEdit={admin}
                    validate={(entry) => linkError(entry, true)}
                    normalize={lower}
                    highlight={focused === "support_agent.shared_hosts"}
                    mono
                    unit="hosts"
                    description="Anyone can post on these. Their links are approved one at a time, and Always allow isn't offered for them."
                />
                <ListEditor
                    title="Asks for a person"
                    path="human_keywords"
                    values={config.human_keywords}
                    canEdit={admin}
                    validate={phraseError}
                    highlight={focused === "support_agent.human_keywords"}
                    description="A player who writes one of these goes straight to staff. Keep one entry per supported language."
                />
            </div>
        </Card>
    );
}

function hourLabel(hour: number): string {
    return `${String(hour).padStart(2, "0")}:00`;
}

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function Waits({ config, canEdit, focused }: { config: AgentConfig; canEdit: boolean; focused: string | null }) {
    const form = useNumbers(config, [LINK_APPROVAL]);
    const server = useWaitSettings();
    const saveServer = useSaveWaitSettings();
    const saveAgent = useSaveAgent();
    const support = server.data;
    const current = support?.queue?.max_per_contact;
    const [queue, setQueue] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const queueText = queue ?? (current === undefined ? "" : String(current));
    const queueDirty = queue !== null && queue !== String(current ?? "");
    const queueValue = Number(queueText);
    const queueBad = queueDirty && (!queueText || queueValue < 1 || queueValue > 1000);
    const nextCurrent = support?.escalation?.next_after_hours;
    const [next, setNext] = useState<string | null>(null);
    const nextText = next ?? (nextCurrent === undefined ? "" : String(nextCurrent));
    const nextDirty = next !== null && next !== String(nextCurrent ?? "");
    const nextValue = Number(nextText);
    const nextBad = nextDirty && (!nextText || !Number.isInteger(nextValue) || nextValue < 1 || nextValue > 720);
    const overdueCurrent = support?.escalation_overdue_secs === undefined ? undefined : Math.round(support.escalation_overdue_secs / 3600);
    const [overdue, setOverdue] = useState<string | null>(null);
    const overdueText = overdue ?? (overdueCurrent === undefined ? "" : String(overdueCurrent));
    const overdueDirty = overdue !== null && overdue !== String(overdueCurrent ?? "");
    const overdueValue = Number(overdueText);
    const overdueBad = overdueDirty && (!overdueText || !Number.isInteger(overdueValue) || overdueValue < 1 || overdueValue > 720);
    const coverCurrent = support?.cover_hours_utc;
    const [cover, setCover] = useState<[number, number] | null>(null);
    const coverValue = cover ?? coverCurrent ?? null;
    const coverDirty = !!cover && !!coverCurrent && (cover[0] !== coverCurrent[0] || cover[1] !== coverCurrent[1]);
    const serverDirty = queueDirty || nextDirty || overdueDirty || coverDirty;
    const dirty = form.changed.length > 0 || serverDirty;
    const invalid = form.invalid || queueBad || nextBad || overdueBad;
    const busy = saveServer.isPending || saveAgent.isPending;
    const loadError = server.error ? "Couldn't load this setting." : undefined;

    const confirm = async (reason: string) => {
        try {
            if (form.changed.length) await saveAgent.mutateAsync({ patch: form.patch(), reason });
            if (serverDirty) {
                await saveServer.mutateAsync({
                    patch: {
                        ...(queueDirty && { queue: { max_per_contact: queueValue } }),
                        ...(nextDirty && { escalation: { next_after_hours: nextValue } }),
                        ...(overdueDirty && { escalation_overdue_secs: overdueValue * 3600 }),
                        ...(coverDirty && cover && { cover_hours_utc: cover }),
                    },
                    reason,
                });
            }
            setOpen(false);
            form.reset();
            setQueue(null);
            setNext(null);
            setOverdue(null);
            setCover(null);
            toast.success("Saved. The change is in History.");
        } catch {
            return;
        }
    };

    const coverText = (value: readonly [number, number] | null | undefined) => (value ? `${hourLabel(value[0])} to ${hourLabel(value[1])} UTC` : "");

    return (
        <Card>
            <Head icon={<Timer />} title="Waits and queues" right={<ManageGate />} />
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <NumberFields form={form} specs={[LINK_APPROVAL]} canEdit={canEdit} focused={focused} idPrefix="waits" />
                <NumField
                    id="waits-queue"
                    label="Message queue"
                    suffix="per player"
                    value={queueText}
                    onChange={setQueue}
                    disabled={!canEdit || current === undefined}
                    invalid={queueBad}
                    setting="support.queue"
                    highlight={focused === "support.queue"}
                    help={current === undefined ? loadError : `Past ${queueText || current}, extras are dropped.`}
                />
                <NumField
                    id="waits-next-maintainer"
                    label="Next maintainer after"
                    suffix="hours"
                    value={nextText}
                    onChange={setNext}
                    disabled={!canEdit || nextCurrent === undefined}
                    invalid={nextBad}
                    setting="support.escalation"
                    highlight={focused === "support.escalation"}
                    help={
                        nextCurrent === undefined
                            ? loadError
                            : "No maintainer note or reply by then: the next maintainer who isn't away is asked too."
                    }
                />
                <NumField
                    id="waits-escalation-overdue"
                    label="Escalation overdue after"
                    suffix="hours"
                    value={overdueText}
                    onChange={setOverdue}
                    disabled={!canEdit || overdueCurrent === undefined}
                    invalid={overdueBad}
                    setting="support.escalation_overdue_secs"
                    highlight={focused === "support.escalation_overdue_secs"}
                    help={overdueCurrent === undefined ? loadError : "Then it goes to the panel feed as overdue."}
                />
                <div
                    data-setting="support.cover_hours_utc"
                    className={cn(
                        "flex min-w-0 flex-col gap-1.5 rounded-md sm:col-span-2",
                        focused === "support.cover_hours_utc" && "ring-2 ring-primary ring-offset-4 ring-offset-card",
                    )}
                >
                    <span id="waits-cover-label" className="text-sm font-medium">
                        Cover hours
                    </span>
                    <div className="flex items-center gap-2" role="group" aria-labelledby="waits-cover-label">
                        {([0, 1] as const).map((index) => (
                            <span key={index} className="contents">
                                {index === 1 && <span className="text-sm text-muted-foreground">to</span>}
                                <Select
                                    value={coverValue ? String(coverValue[index]) : ""}
                                    onValueChange={(value) => {
                                        if (!coverValue) return;
                                        const nextCover: [number, number] = [coverValue[0], coverValue[1]];
                                        nextCover[index] = Number(value);
                                        setCover(nextCover);
                                    }}
                                    disabled={!canEdit || !coverCurrent}
                                >
                                    <SelectTrigger size="sm" className="w-[92px]" aria-label={index === 0 ? "Cover starts" : "Cover ends"}>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {HOURS.map((hour) => (
                                            <SelectItem key={hour} value={String(hour)}>
                                                {hourLabel(hour)}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </span>
                        ))}
                        <span className="text-sm text-muted-foreground">UTC</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                        {coverCurrent ? "Outside these hours, the expected wait adds that fewer people are on." : loadError}
                    </span>
                </div>
            </div>
            {canEdit && (
                <div className="mt-3 flex items-center justify-end gap-2">
                    <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                        <History className="size-3" />
                        Changes go to History
                    </span>
                    <Button size="sm" disabled={!dirty || invalid} onClick={() => setOpen(true)}>
                        Save
                    </Button>
                </div>
            )}
            <SaveDialog
                open={open}
                onOpenChange={setOpen}
                title="Save waits and queues"
                busy={busy}
                error={saveAgent.error ?? saveServer.error}
                onConfirm={(reason) => void confirm(reason)}
            >
                <ChangeList
                    rows={[
                        ...form.rows(),
                        ...(queueDirty ? [{ label: "Message queue", before: `${current ?? ""} per player`, after: `${queueText} per player` }] : []),
                        ...(nextDirty ? [{ label: "Next maintainer after", before: `${nextCurrent ?? ""} hours`, after: `${nextText} hours` }] : []),
                        ...(overdueDirty
                            ? [{ label: "Escalation overdue after", before: `${overdueCurrent ?? ""} hours`, after: `${overdueText} hours` }]
                            : []),
                        ...(coverDirty ? [{ label: "Cover hours", before: coverText(coverCurrent), after: coverText(cover) }] : []),
                    ]}
                />
            </SaveDialog>
        </Card>
    );
}
