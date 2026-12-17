import { useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { putIssueSettings, useIssueAccess, useIssueSettings, type IssueSettings } from "@/lib/issues-api";
import { useTopBarItems } from "@/lib/support/crumbs";
import { useSupportMutation } from "@/lib/support/api";
import { Button } from "@/components/ui/button";
import { LinkTabs, Page, PageHeader } from "@/components/page";
import { EmptyState, ErrorNote, InsetDialog, QueryState, Spinner } from "@/components/support/shared";
import { ChangeList } from "@/components/support/settings/agent/common";
import { GithubAccountCard } from "@/components/issues/github/GithubCard";
import { useScoringDraft, type ScoringDraft } from "@/components/issues/scoring/draft";
import { ScoringHistory } from "@/components/issues/scoring/History";
import { ReachCard } from "@/components/issues/scoring/ReachCard";
import { BandsCard, GuessCard, IdleCard, LabelsCard, WeightsCard, WindowCard } from "@/components/issues/scoring/Sections";

const TABS = [
    { id: "settings", label: "Settings" },
    { id: "history", label: "History" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const DESCRIPTIONS: Record<TabId, string> = {
    settings: "How an issue's score and band are worked out. Saving rescores every issue.",
    history: "Every change to the scoring: who, when, and the values before and after.",
};

export function ScoringPage() {
    const access = useIssueAccess();
    const search = useSearch({ strict: false }) as { tab?: string };
    const tab: TabId = search.tab === "history" ? "history" : "settings";
    useTopBarItems({ live: false, status: false });

    if (!access.manage) {
        return (
            <div className="flex min-h-[calc(100svh-3rem)] items-center justify-center p-6">
                <EmptyState icon={<Lock />} title="You can't change the scoring" description="Ask an admin for Manage issues." />
            </div>
        );
    }

    return (
        <Page className="max-w-none">
            <div className="hidden md:block">
                <PageHeader title="Scoring" description={DESCRIPTIONS[tab]} />
            </div>
            <LinkTabs to="/issues/scoring" tabs={TABS} active={tab} />
            {tab === "settings" ? <SettingsTab /> : <ScoringHistory />}
        </Page>
    );
}

function SettingsTab() {
    const settings = useIssueSettings();
    return (
        <QueryState query={settings} what="Scoring" rows={6}>
            {settings.data && <Editor settings={settings.data} />}
        </QueryState>
    );
}

function Editor({ settings }: { settings: IssueSettings }) {
    const draft = useScoringDraft(settings);
    const [confirming, setConfirming] = useState(false);
    const save = useSupportMutation<IssueSettings, IssueSettings>((session, next) => putIssueSettings(session, next), [["issues"]]);

    const confirm = () => {
        save.mutate(draft.next, {
            onSuccess: () => {
                setConfirming(false);
                draft.reset();
                toast.success("Scoring saved. Issues are being rescored.");
            },
        });
    };

    return (
        <>
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-4">
                    <WeightsCard draft={draft} canEdit />
                    <IdleCard draft={draft} canEdit />
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                    <BandsCard draft={draft} canEdit />
                    <WindowCard draft={draft} canEdit />
                    <LabelsCard draft={draft} original={settings.labels} canEdit />
                    <GuessCard draft={draft} model={settings.ai.model} canEdit />
                    <ReachCard draft={draft} saved={Object.keys(settings.reach)} canEdit />
                    <GithubAccountCard />
                </div>
            </div>
            {draft.dirty && <SaveBar draft={draft} onSave={() => setConfirming(true)} />}
            <InsetDialog
                open={confirming}
                onOpenChange={(open) => {
                    if (!save.isPending) setConfirming(open);
                }}
                width={480}
                title="Change the scoring?"
                description="Every issue is rescored."
                footer={
                    <>
                        <Button variant="outline" onClick={() => setConfirming(false)} disabled={save.isPending}>
                            Cancel
                        </Button>
                        <Button onClick={confirm} disabled={save.isPending}>
                            {save.isPending && <Spinner />}
                            Save changes
                        </Button>
                    </>
                }
            >
                <div className="max-h-[40svh] overflow-y-auto">
                    <ChangeList rows={draft.changes} />
                </div>
                <ErrorNote error={save.error} />
            </InsetDialog>
        </>
    );
}

function SaveBar({ draft, onSave }: { draft: ScoringDraft; onSave: () => void }) {
    const count = draft.changes.length;
    return (
        <div
            role="region"
            aria-label="Unsaved changes"
            className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-background px-4 py-3 md:-mx-6 md:-mb-6 md:px-6"
        >
            <span className="text-sm">
                <span className="font-medium">{count === 1 ? "1 unsaved change" : `${count} unsaved changes`}</span>
                {draft.invalid && <span className="ml-2 text-destructive">Fix the highlighted fields to save.</span>}
            </span>
            <div className="ml-auto flex items-center gap-2">
                <Button variant="ghost" onClick={draft.reset}>
                    Discard
                </Button>
                <Button onClick={onSave} disabled={draft.invalid}>
                    Save changes
                </Button>
            </div>
        </div>
    );
}
