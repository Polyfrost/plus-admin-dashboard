import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDown, History, Inbox, Lock, Power, Timer, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { useSupportAccess } from "@/lib/support/access";
import { CATEGORIES } from "@/lib/support/copy";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { QueryState } from "@/components/support/shared";
import { SaveDialog } from "@/components/support/settings/agent/common";
import {
    useAgentSettings,
    useAgentStatus,
    useCoverage,
    useHistory,
    useProjectList,
    useSaveAgent,
    useSaveServerSettings,
    useServerSettings,
    useSettingFocus,
    type AgentConfig,
} from "@/components/support/settings/agent/data";
import { KillSwitchButton, KillSwitchCard } from "@/components/support/settings/agent/KillSwitch";
import { CategoryModes, DropAlertText, catName, dropTitle, findDrops } from "@/components/support/settings/agent/CategoryModes";
import { ProjectOverrides } from "@/components/support/settings/agent/ProjectOverrides";
import { NumberFields, SaveNumbers, useNumbers, type NumSpec } from "@/components/support/settings/agent/numbers";
import { Alert, Card, Head, MTable, ModeBadge, Pill } from "@/components/support/settings/agent/ui";

const TIMING: NumSpec[] = [
    { path: "quiet_window_secs", label: "Quiet window before a turn", suffix: "seconds" },
    { path: "pause_minutes", label: "Pause length", suffix: "minutes" },
];

const PERSONA_DAYS = 14;

export function AgentTab() {
    const settings = useAgentSettings();
    return (
        <QueryState query={settings} what="Agent settings" rows={6}>
            {settings.data && <AgentSettingsView config={settings.data} />}
        </QueryState>
    );
}

function AgentSettingsView({ config }: { config: AgentConfig }) {
    const access = useSupportAccess();
    const coverage = useCoverage();
    const projects = useProjectList();
    const status = useAgentStatus();
    const categoryHistory = useHistory("support_agent.category_modes");
    const projectHistory = useHistory("support_agent.project_modes");
    const focused = useSettingFocus(true);
    const canEdit = access.manage;

    const listed = coverage.data?.categories.map((entry) => entry.category) ?? CATEGORIES;
    const categories = [...listed, ...Object.keys(config.category_modes).filter((key) => !listed.includes(key))];
    const history = categoryHistory.data?.items ?? [];
    const drops = findDrops(config, history);

    return (
        <>
        <div className="flex flex-col gap-2.5 md:hidden">
            {!config.enabled && (
                <Alert tone="dest" icon={<Power />} title="Frost is off everywhere">
                    The kill switch beats every mode below.
                </Alert>
            )}
            {!canEdit && (
                <Alert tone="info" icon={<Lock />} title="You can view these settings">
                    Changing them needs Manage support.
                </Alert>
            )}
            {categories.map((category) => (
                <div key={category} className="flex items-center gap-2 text-[13px] leading-[18px]">
                    <span className="min-w-0 flex-1 truncate">{catName(category)}</span>
                    <ModeBadge mode={config.category_modes[category] ?? config.mode} />
                </div>
            ))}
            {canEdit && (
                <div className="mt-1.5">
                    <KillSwitchButton size="sm" />
                </div>
            )}
        </div>
        <div className="hidden flex-col gap-4 md:flex">
            {!config.enabled && (
                <Alert tone="dest" icon={<Power />} title="Frost is off everywhere">
                    The kill switch beats every mode below. The modes are kept and apply again once Frost is back on.
                </Alert>
            )}
            {!canEdit && (
                <Alert tone="info" icon={<Lock />} title="You can view these settings">
                    Changing them needs Manage support.
                </Alert>
            )}
            {drops.map((drop) => (
                <Alert
                    key={drop.category}
                    tone="warn"
                    icon={<ArrowDown />}
                    title={dropTitle(drop)}
                    actions={
                        <>
                            <Button variant="outline" size="sm" asChild>
                                <Link to="/support/tickets" search={{ tab: "review" } as never}>
                                    Open reviews
                                </Link>
                            </Button>
                            <Button variant="ghost" size="sm" asChild>
                                <Link to="/support/settings" search={{ tab: "history", key: drop.row.key }}>
                                    <History />
                                    History
                                </Link>
                            </Button>
                        </>
                    }
                >
                    <DropAlertText drop={drop} />
                </Alert>
            ))}
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_270px]">
                {!canEdit ? (
                    <ReadOnlyModes config={config} categories={categories} coverage={coverage.data} />
                ) : (
                <div className="min-w-0 overflow-hidden rounded-[12px] border bg-card">
                    <CategoryModes
                        config={config}
                        categories={categories}
                        coverage={coverage.data}
                        coverageError={coverage.error}
                        history={history}
                        status={status.data}
                        drops={drops}
                        canEdit={canEdit}
                        canSend={access.admin}
                        focused={focused}
                    />
                </div>
                )}
                <div className="flex min-w-0 flex-col gap-3">
                    <PersonaTest config={config} canEdit={canEdit} highlight={focused === "support_agent.persona_test"} />
                    <TimingCard config={config} canEdit={canEdit} focused={focused} />
                    {access.admin && <FeedCard highlight={focused === "support.feed_all_tickets"} />}
                    <KillSwitchCard config={config} canEdit={canEdit} highlight={focused === "support_agent.enabled"} />
                </div>
            </div>
            <ProjectOverrides
                config={config}
                projects={projects.data}
                projectsError={projects.error}
                history={projectHistory.data?.items ?? []}
                categories={categories}
                drops={drops}
                canEdit={canEdit}
                canSend={access.admin}
                focused={focused}
            />
        </div>
        </>
    );
}

function ReadOnlyModes({
    config,
    categories,
    coverage,
}: {
    config: AgentConfig;
    categories: string[];
    coverage: ReturnType<typeof useCoverage>["data"];
}) {
    return (
        <div className="min-w-0 overflow-hidden rounded-[12px] border bg-card">
            <MTable heads={[{ label: "Category" }, { label: "Mode" }, { label: "Coverage", right: true }]}>
                {categories.map((category) => {
                    const entry = coverage?.categories.find((item) => item.category === category);
                    return (
                        <tr key={category}>
                            <td>{catName(category)}</td>
                            <td>
                                <ModeBadge mode={config.category_modes[category] ?? config.mode} />
                            </td>
                            <td className="text-right tabular-nums">{entry && entry.total > 0 ? `${entry.covered} of ${entry.total}` : "–"}</td>
                        </tr>
                    );
                })}
            </MTable>
        </div>
    );
}

function TimingCard({ config, canEdit, focused }: { config: AgentConfig; canEdit: boolean; focused: string | null }) {
    const form = useNumbers(config, TIMING);
    return (
        <Card>
            <Head icon={<Timer />} title="Timing" />
            <div className="mt-2.5 flex flex-col gap-2">
                <NumberFields form={form} specs={TIMING} canEdit={canEdit} focused={focused} idPrefix="timing" />
            </div>
            <SaveNumbers form={form} label="Save timing" canEdit={canEdit} />
        </Card>
    );
}

function FeedCard({ highlight }: { highlight: boolean }) {
    const server = useServerSettings(true);
    const save = useSaveServerSettings();
    const [pending, setPending] = useState<boolean | null>(null);
    const current = server.data?.support?.feed_all_tickets;
    const confirm = (reason: string) => {
        if (pending === null) return;
        save.mutate(
            { patch: { support: { feed_all_tickets: pending } }, reason },
            {
                onSuccess: () => {
                    setPending(null);
                    toast.success(pending ? "The feed shows every ticket Frost owns." : "The feed shows Frost's tickets only when they need a person.");
                },
            },
        );
    };
    return (
        <Card setting="support.feed_all_tickets" className={highlight ? "ring-2 ring-primary" : undefined}>
            <Head
                icon={<Inbox />}
                title="Frost's tickets in the feed"
                right={
                    <Switch
                        checked={current ?? false}
                        disabled={current === undefined}
                        onCheckedChange={(checked) => setPending(checked)}
                        aria-label="Show all of Frost's tickets in the feed"
                    />
                }
            />
            <p className="mt-1.5 text-xs leading-4 text-muted-foreground">
                {current
                    ? "On. Every ticket Frost owns shows in the panel feed."
                    : "Off. Frost's tickets show only when they need a person, like a handoff, a flag or a draft to check."}
            </p>
            {server.error ? <p className="mt-1.5 text-xs text-destructive">Couldn't load this setting.</p> : null}
            <SaveDialog
                open={pending !== null}
                onOpenChange={(open) => {
                    if (!open) setPending(null);
                }}
                title={pending ? "Show all of Frost's tickets in the feed?" : "Show only Frost's tickets that need a person?"}
                description={
                    pending
                        ? "From now on, every open ticket Frost owns gets a feed item. The feed gets much busier."
                        : "From now on, Frost's tickets get a feed item only when they need a person."
                }
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            />
        </Card>
    );
}

function PersonaTest({ config, canEdit, highlight }: { config: AgentConfig; canEdit: boolean; highlight: boolean }) {
    const [pending, setPending] = useState<boolean | null>(null);
    const save = useSaveAgent();
    const history = useHistory("support_agent.persona_test");
    const started = history.data?.items.find((row) => row.after === true)?.created_at;
    const day = started ? Math.min(PERSONA_DAYS, Math.floor((Date.now() - new Date(started).getTime()) / 86_400_000) + 1) : null;
    const confirm = (reason: string) => {
        if (pending === null) return;
        save.mutate(
            { patch: { persona_test: pending }, reason },
            {
                onSuccess: () => {
                    setPending(null);
                    toast.success(pending ? "The persona test is running." : "The persona test is off. Everyone gets Frost.");
                },
            },
        );
    };
    return (
        <Card setting="support_agent.persona_test" className={highlight ? "ring-2 ring-primary" : undefined}>
            <Head
                icon={<UsersRound />}
                title="Persona test"
                right={
                    <Switch
                        checked={config.persona_test}
                        disabled={!canEdit}
                        onCheckedChange={(checked) => setPending(checked)}
                        aria-label="Persona test"
                    />
                }
            />
            <p className="mt-1.5 text-xs leading-4 text-muted-foreground">
                Arm F: Frost. Arm S: Support A, B and C. Each contact gets one arm, 50/50.
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-xs">
                {config.persona_test ? (
                    <>
                        <Pill tone="green" dot>
                            Running
                        </Pill>
                        {day !== null && (
                            <span className="text-muted-foreground">
                                Day {day} of {PERSONA_DAYS}
                            </span>
                        )}
                    </>
                ) : (
                    <>
                        <Pill tone="gray">Off</Pill>
                        <span className="text-muted-foreground">Every ticket gets Frost.</span>
                    </>
                )}
            </div>
            <SaveDialog
                open={pending !== null}
                onOpenChange={(open) => {
                    if (!open) setPending(null);
                }}
                title={pending ? "Start the persona test?" : "Stop the persona test?"}
                description={
                    pending
                        ? "New tickets get a persona from the contact's arm. Tickets that already have a persona keep it."
                        : "New tickets get Frost. Tickets that already have a persona keep it."
                }
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            />
        </Card>
    );
}
