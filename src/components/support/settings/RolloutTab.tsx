import { useSupportAccess } from "@/lib/support/access";
import { QueryState } from "@/components/support/shared";
import { useAgentSettings, useHistory, type AgentConfig } from "@/components/support/settings/agent/data";
import { useRollout } from "@/components/support/settings/rollout/data";
import { BlockedAlert, EvalByCategory, EvalByTier, LaunchCard, PersonaCard } from "@/components/support/settings/rollout/cards";
import { RegressionSetCard } from "@/components/support/settings/rollout/regression";

export function RolloutTab() {
    const settings = useAgentSettings();
    return (
        <QueryState query={settings} what="Agent settings" rows={6}>
            {settings.data && <Rollout config={settings.data} />}
        </QueryState>
    );
}

function Rollout({ config }: { config: AgentConfig }) {
    const access = useSupportAccess();
    const rollout = useRollout();
    const modes = useHistory("support_agent.category_modes");
    const persona = useHistory("support_agent.persona_test");
    const personaStarted = persona.data?.items.find((row) => row.after === true)?.created_at ?? null;
    const data = rollout.data;
    return (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[520px_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-3">
                <LaunchCard config={config} rollout={data} history={modes.data?.items ?? []} personaStarted={personaStarted} admin={access.admin} />
                <BlockedAlert regression={data?.regression} />
                {access.admin && <RegressionSetCard />}
            </div>
            <div className="flex min-w-0 flex-col gap-3">
                <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
                    <EvalByCategory data={data?.pre_launch_eval ?? null} error={rollout.error} />
                    <EvalByTier data={data?.pre_launch_eval ?? null} error={rollout.error} />
                </div>
                <PersonaCard persona={data?.persona_test ?? null} error={rollout.error} admin={access.admin} />
            </div>
        </div>
    );
}
