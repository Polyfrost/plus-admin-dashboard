import { Field, Toggle, fromLocalInput, inputClass, toLocalInput } from "@/components/store/shared";
import { RewardFields, describeReward, newReward } from "./DailyRewards";
import type { KindDef } from "./kinds";
import type { Reward } from "./types";

export interface LuckyDropConfig {
    reward: Reward;
    one_in: number;
    min_playtime_seconds: number;
    rolls_from: string;
    rolls_until: string;
    claim_window_hours: number;
    biased: boolean;
}

const DAY_MS = 86_400_000;

function startOfHour(offset: number): string {
    const date = new Date(Date.now() + offset);
    date.setMinutes(0, 0, 0);
    return date.toISOString();
}

export const luckyDrop: KindDef<LuckyDropConfig> = {
    label: "Lucky drop",
    description:
        "Everyone who plays gets one roll per UTC day for a rare reward. Only winners see the event, and they claim it in game.",
    defaults: () => ({
        reward: newReward("cosmetic"),
        one_in: 1000,
        min_playtime_seconds: 1800,
        rolls_from: startOfHour(0),
        rolls_until: startOfHour(10 * DAY_MS),
        claim_window_hours: 168,
        biased: true,
    }),
    Editor: LuckyDropEditor,
    summary: (config, name) => `1 in ${config.one_in.toLocaleString()} per day · ${describeReward(config.reward, name)}`,
    slots: () => ["Lucky drop"],
    problem: (config) => {
        if (config.reward.type === "cosmetic" && !config.reward.cosmetic_id) return "Pick the cosmetic to win.";
        if (!Number.isInteger(config.one_in) || config.one_in < 1) return "The odds must be a whole number, 1 or more.";
        if (!config.rolls_from || !config.rolls_until) return "Set when rolling starts and ends.";
        if (Date.parse(config.rolls_until) <= Date.parse(config.rolls_from)) return "Rolling has to end after it starts.";
        if (config.claim_window_hours < 1) return "Give winners at least an hour to claim.";
        return null;
    },
};

function LuckyDropEditor({ config, onChange }: { config: LuckyDropConfig; onChange: (next: LuckyDropConfig) => void }) {
    const set = (next: Partial<LuckyDropConfig>) => onChange({ ...config, ...next });

    return (
        <div className="flex flex-col gap-4">
            <RewardFields reward={config.reward} onChange={(reward) => set({ reward })} />
            <div className="flex flex-wrap gap-3">
                <Field label="Odds: 1 in" help="Per player, per day. 1000 is a 0.1% chance.">
                    <input
                        type="number"
                        min={1}
                        max={4294967295}
                        step={1}
                        value={config.one_in}
                        onChange={(e) => set({ one_in: Number(e.target.value) })}
                        required
                        className={inputClass}
                    />
                </Field>
                <Field label="Play time needed (minutes)" help="In game that day, before the roll happens.">
                    <input
                        type="number"
                        min={0}
                        max={1440}
                        value={config.min_playtime_seconds / 60}
                        onChange={(e) => set({ min_playtime_seconds: Math.round(Number(e.target.value) * 60) })}
                        required
                        className={inputClass}
                    />
                </Field>
            </div>
            <div className="flex flex-wrap gap-3">
                <Field label="Rolling starts (your local time)">
                    <input
                        type="datetime-local"
                        value={toLocalInput(config.rolls_from)}
                        onChange={(e) => set({ rolls_from: fromLocalInput(e.target.value) ?? "" })}
                        required
                        className={inputClass}
                    />
                </Field>
                <Field label="Rolling ends (your local time)">
                    <input
                        type="datetime-local"
                        value={toLocalInput(config.rolls_until)}
                        onChange={(e) => set({ rolls_until: fromLocalInput(e.target.value) ?? "" })}
                        required
                        className={inputClass}
                    />
                </Field>
                <Field label="Time to claim (hours)" help="Counted from when rolling ends.">
                    <input
                        type="number"
                        min={1}
                        max={65535}
                        value={config.claim_window_hours}
                        onChange={(e) => set({ claim_window_hours: Number(e.target.value) })}
                        required
                        className={inputClass}
                    />
                </Field>
            </div>
            <Toggle
                label="Use boosted odds"
                description="Applies the multipliers from the Boosted players list."
                checked={config.biased}
                onChange={(biased) => set({ biased })}
            />
        </div>
    );
}
