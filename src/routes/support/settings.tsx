import { Link, createFileRoute } from "@tanstack/react-router";
import { cn } from "@/lib/utils";
import { useTopBarItems } from "@/lib/support/crumbs";
import { Page, PageHeader } from "@/components/page";
import { AgentTab } from "@/components/support/settings/AgentTab";
import { LimitsTab } from "@/components/support/settings/LimitsTab";
import { ProjectsTab } from "@/components/support/settings/ProjectsTab";
import { KnowledgeTab } from "@/components/support/settings/KnowledgeTab";
import { ReleaseNotesTab } from "@/components/support/settings/ReleaseNotesTab";
import { DiscordTab } from "@/components/support/settings/DiscordTab";
import { HistoryTab } from "@/components/support/settings/HistoryTab";
import { RolloutTab } from "@/components/support/settings/RolloutTab";
import { NewProjectButton } from "@/components/support/settings/projects/NewProjectButton";
import { SettingsActions, SettingsActionsProvider } from "@/components/support/settings/agent/SettingsActions";
import { PhonePills } from "@/components/support/tools/mobile";

const TABS = [
    { id: "agent", label: "Agent" },
    { id: "limits", label: "Limits and safety" },
    { id: "rollout", label: "Rollout" },
    { id: "projects", label: "Projects" },
    { id: "knowledge", label: "Knowledge" },
    { id: "release-notes", label: "Release notes" },
    { id: "discord", label: "Discord" },
    { id: "history", label: "History" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export interface SettingsSearch {
    tab?: TabId;
    key?: string;
}

export const Route = createFileRoute("/support/settings")({
    component: SettingsRoute,
    validateSearch: (search: Record<string, unknown>): SettingsSearch => ({
        tab: TABS.find((candidate) => candidate.id === search.tab)?.id,
        key: typeof search.key === "number" ? String(search.key) : typeof search.key === "string" && search.key ? search.key : undefined,
    }),
});

const DESCRIPTIONS: Record<TabId, string> = {
    agent: "Mode per category, then per project. The stricter one wins.",
    limits: "Caps and spend keep Frost's volume and cost in bounds. Safety keys decide what Frost may say.",
    rollout: "Launch, the persona test and the regression suite.",
    projects: "Mods, bundled mods and areas tickets can belong to.",
    knowledge: "The Knowledgebase is the source of truth. When an article and a macro disagree, the article wins.",
    "release-notes": "Pulled from each project's CHANGELOG.md at the release tag. Nobody writes them here.",
    discord: "The chat pointer and the #support panel. Polyfrost Support 1 runs both.",
    history: "Every change to a support setting: who, when, and the values before and after.",
};

function SettingsTabs({ active }: { active: TabId }) {
    return (
        <nav aria-label="Sections" className="flex shrink-0 gap-1 overflow-x-auto border-b">
            {TABS.map((tab) => (
                <Link
                    key={tab.id}
                    to="/support/settings"
                    search={{ tab: tab.id }}
                    aria-current={tab.id === active ? "page" : undefined}
                    className={cn(
                        "-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                        tab.id === active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                >
                    {tab.label}
                </Link>
            ))}
        </nav>
    );
}

function SettingsRoute() {
    const search = Route.useSearch();
    useTopBarItems({ live: false, status: false });
    const navigate = Route.useNavigate();
    const tab = search.tab ?? "agent";
    return (
        <SettingsActionsProvider>
            {(slot, description) => (
                <Page className="max-w-none gap-0 p-0 md:gap-4 md:p-6">
                    <div className="hidden md:block">
                        <PageHeader title="Support settings" description={description ?? DESCRIPTIONS[tab]} actions={slot} />
                    </div>
                    <div className="hidden md:contents">
                        <SettingsTabs active={tab} />
                    </div>
                    <PhonePills
                        pills={TABS.map((item) => ({ id: item.id, label: item.label }))}
                        active={tab}
                        onPick={(id) => void navigate({ search: { tab: id as TabId }, replace: true })}
                    />
                    <div className="flex min-w-0 flex-col gap-4 max-md:p-3">
                    {tab === "agent" && <AgentTab />}
                    {tab === "limits" && <LimitsTab />}
                    {tab === "rollout" && <RolloutTab />}
                    {tab === "projects" && (
                        <>
                            <SettingsActions>
                                <NewProjectButton />
                            </SettingsActions>
                            <ProjectsTab />
                        </>
                    )}
                    {tab === "knowledge" && <KnowledgeTab />}
                    {tab === "release-notes" && <ReleaseNotesTab />}
                    {tab === "discord" && <DiscordTab />}
                    {tab === "history" && <HistoryTab />}
                    </div>
                </Page>
            )}
        </SettingsActionsProvider>
    );
}
