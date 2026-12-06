import { useState } from "react";
import { Dices } from "lucide-react";
import { toast } from "sonner";
import { adminRequest } from "@/lib/store-api";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Toggle, inputClass, optionalNumber, toLocalInput } from "@/components/store/shared";
import { FormDialog } from "@/components/store/kit";
import { newReward } from "@/components/events/DailyRewards";
import { scheduledAt } from "@/components/events/EventDialog";
import type { Reward } from "@/components/events/types";
import { useGiftMutation, type GiftCode } from "./api";
import { RewardsEditor, rewardsProblem } from "./parts";

export function GiftCodeDialog({ initial, onClose }: { initial?: GiftCode; onClose: () => void }) {
    const session = useSession();
    const [name, setName] = useState(initial?.name ?? "");
    const [code, setCode] = useState(initial?.code ?? "");
    const [generating, setGenerating] = useState(false);
    const [rewards, setRewards] = useState<Reward[]>(initial?.rewards ?? [newReward("cosmetic")]);
    const [max, setMax] = useState(initial?.max_redemptions?.toString() ?? "");
    const [startsAt, setStartsAt] = useState(toLocalInput(initial?.starts_at));
    const [endsAt, setEndsAt] = useState(toLocalInput(initial?.ends_at));
    const [enabled, setEnabled] = useState(initial?.enabled ?? true);

    const save = useGiftMutation<void>(() => ({
        method: "POST",
        path: initial ? `/v1/admin/gift-codes/${initial.id}` : "/v1/admin/gift-codes",
        body: {
            name,
            code: code.trim() || null,
            rewards,
            max_redemptions: optionalNumber(max),
            starts_at: scheduledAt(startsAt, initial?.starts_at),
            ends_at: scheduledAt(endsAt, initial?.ends_at),
            enabled,
        },
    }));

    const generate = async () => {
        setGenerating(true);
        try {
            const result = (await adminRequest(session, "GET", "/v1/admin/gift-codes/generate")) as { code: string };
            setCode(result.code);
        } catch (error) {
            toast.error(`Couldn't generate a code: ${(error as Error).message}`);
        } finally {
            setGenerating(false);
        }
    };

    const problem = !name.trim() ? "Give it a name." : rewardsProblem(rewards);

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={initial ? `Edit ${initial.name}` : "New gift code"}
            description={initial ? "Players who already redeemed it keep what they got." : "Players redeem the code once each for every reward below."}
            onSubmit={() =>
                save.mutate(undefined, {
                    onSuccess: () => {
                        toast.success(initial ? `Saved ${name}` : `Created ${name}`);
                        onClose();
                    },
                })
            }
            submitLabel={initial ? "Save" : "Create"}
            pending={save.isPending}
            disabled={problem !== null || generating}
            error={save.error}
            wide
        >
            <div className="flex flex-wrap gap-3 pt-4">
                <Field label="Name" help="Only staff see it.">
                    <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Winter giveaway" className={inputClass} />
                </Field>
                <Field label="Code" help={initial ? "4 to 32 letters, digits or hyphens. No hyphen at the start or end." : "Leave blank to get a random one when you save."}>
                    <div className="flex gap-2">
                        <input
                            value={code}
                            onChange={(e) => setCode(e.target.value.toUpperCase())}
                            disabled={generating}
                            required={!!initial}
                            minLength={4}
                            maxLength={32}
                            pattern="[A-Za-z0-9]([A-Za-z0-9\-]*[A-Za-z0-9])?"
                            placeholder={initial ? undefined : "WINTER-2026"}
                            className={cn(inputClass, "font-mono")}
                        />
                        <Button type="button" variant="outline" onClick={() => void generate()} disabled={generating}>
                            <Dices />
                            {generating ? "Generating…" : "Generate"}
                        </Button>
                    </div>
                </Field>
            </div>
            <div className="flex flex-wrap gap-3">
                <Field label="Max redemptions" help="Across all players. Blank for unlimited.">
                    <input type="number" min={1} value={max} onChange={(e) => setMax(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Starts" help="Blank to work right away.">
                    <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Ends" help="Blank to never end.">
                    <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inputClass} />
                </Field>
            </div>
            <Toggle label="Enabled" description="A disabled code can't be redeemed." checked={enabled} onChange={setEnabled} />
            <RewardsEditor rewards={rewards} onChange={setRewards} />
            {problem && <p className="text-sm text-muted-foreground">{problem}</p>}
        </FormDialog>
    );
}
