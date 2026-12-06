import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Field, Toggle, fromLocalInput, inputClass, optionalNumber, toLocalInput } from "@/components/store/shared";
import { FormDialog } from "@/components/store/kit";
import { newReward } from "@/components/events/DailyRewards";
import { scheduledAt } from "@/components/events/EventDialog";
import type { Reward } from "@/components/events/types";
import {
    MAX_CODE_LENGTH,
    MIN_CODE_LENGTH,
    capacityOf,
    codesLabel,
    minCodeLength,
    prefixLabel,
    randomChars,
    type GiftCodeGroup,
    useGiftMutation,
} from "./api";
import {
    AmountField,
    RecipientFields,
    RewardsEditor,
    amountProblem,
    recipientBody,
    rewardsProblem,
    type RecipientValues,
} from "./parts";

function ScheduleFields({
    max,
    setMax,
    startsAt,
    setStartsAt,
    endsAt,
    setEndsAt,
}: {
    max: string;
    setMax: (next: string) => void;
    startsAt: string;
    setStartsAt: (next: string) => void;
    endsAt: string;
    setEndsAt: (next: string) => void;
}) {
    return (
        <div className="flex flex-wrap gap-3">
            <Field label="Max redemptions per code" help="Blank for unlimited.">
                <input type="number" min={1} value={max} onChange={(e) => setMax(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Starts" help="Blank to work right away.">
                <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Ends" help="Blank to never end.">
                <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inputClass} />
            </Field>
        </div>
    );
}

const PREFIX = /^[A-Z0-9]{2,12}$/;

export function GenerateCodesDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (group: GiftCodeGroup) => void }) {
    const [name, setName] = useState("");
    const [prefix, setPrefix] = useState("");
    const [count, setCount] = useState("100");
    const [length, setLength] = useState("8");
    const [max, setMax] = useState("1");
    const [startsAt, setStartsAt] = useState("");
    const [endsAt, setEndsAt] = useState("");
    const [enabled, setEnabled] = useState(true);
    const [rewards, setRewards] = useState<Reward[]>([newReward("cosmetic")]);
    const [recipient, setRecipient] = useState<RecipientValues>({ kind: "other", recipient: "", notes: "", onePerPlayer: true });
    const [sample] = useState(() => randomChars(MAX_CODE_LENGTH));

    const codeLength = Number(length);
    const lengthOk = Number.isInteger(codeLength) && codeLength >= MIN_CODE_LENGTH && codeLength <= MAX_CODE_LENGTH;
    const example = `${prefix ? `${prefix}-` : ""}${sample.slice(0, lengthOk ? codeLength : 8)}`;
    const needed = amountProblem(count) ? MIN_CODE_LENGTH : minCodeLength(Number(count));

    const changeCount = (next: string) => {
        setCount(next);
        if (amountProblem(next)) return;
        const least = minCodeLength(Number(next));
        if (!(Number(length) >= least)) setLength(String(least));
    };

    const create = useGiftMutation<void>(() => ({
        method: "POST",
        path: "/v1/admin/gift-code-groups",
        body: {
            name,
            prefix: prefix || null,
            rewards,
            max_redemptions: optionalNumber(max),
            starts_at: fromLocalInput(startsAt),
            ends_at: fromLocalInput(endsAt),
            enabled,
            code_length: codeLength,
            count: Number(count),
            ...recipientBody(recipient),
        },
    }));

    const problem = !name.trim()
        ? "Give it a name."
        : prefix && !PREFIX.test(prefix)
          ? "The prefix needs 2 to 12 letters or digits."
          : !lengthOk
            ? `Codes need ${MIN_CODE_LENGTH} to ${MAX_CODE_LENGTH} random characters.`
            : codeLength < needed
              ? `Use at least ${needed} random characters for this many codes.`
              : (amountProblem(count) ?? rewardsProblem(rewards));

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && !create.isPending && onClose()}
            title="Generate codes"
            description="Makes a group of random codes that share the same rewards and schedule. Each code works on its own, so you can hand them out one per person."
            onSubmit={() =>
                create.mutate(undefined, {
                    onSuccess: (data) => onCreated(data as GiftCodeGroup),
                })
            }
            submitLabel={amountProblem(count) ? "Generate codes" : `Generate ${codesLabel(Number(count))}`}
            pending={create.isPending}
            disabled={problem !== null}
            error={create.error}
            wide
        >
            <div className="flex flex-wrap gap-3 pt-4">
                <Field label="Name" help="Only staff see it.">
                    <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Hone giveaway" className={inputClass} />
                </Field>
                <Field label="Prefix" help="Optional. 2 to 12 letters or digits, put before every code.">
                    <input
                        value={prefix}
                        onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))}
                        placeholder="HONE"
                        className={cn(inputClass, "font-mono")}
                    />
                </Field>
                <Field
                    label="Random characters"
                    help={`${MIN_CODE_LENGTH} to ${MAX_CODE_LENGTH}, not counting the prefix. This many codes need at least ${needed}.`}
                >
                    <input
                        type="number"
                        min={needed}
                        max={MAX_CODE_LENGTH}
                        required
                        value={length}
                        onChange={(e) => setLength(e.target.value)}
                        className={inputClass}
                    />
                </Field>
            </div>
            <p className="text-sm text-muted-foreground">
                Codes will look like <span className="font-mono text-foreground">{example}</span>
            </p>
            <AmountField value={count} onChange={changeCount} />
            <RecipientFields values={recipient} onChange={setRecipient} />
            <ScheduleFields max={max} setMax={setMax} startsAt={startsAt} setStartsAt={setStartsAt} endsAt={endsAt} setEndsAt={setEndsAt} />
            <Toggle label="Enabled" description="Disabled codes can't be redeemed." checked={enabled} onChange={setEnabled} />
            <RewardsEditor rewards={rewards} onChange={setRewards} />
            {problem && <p className="text-sm text-muted-foreground">{problem}</p>}
        </FormDialog>
    );
}

export function EditGroupDialog({ group, onClose }: { group: GiftCodeGroup; onClose: () => void }) {
    const [name, setName] = useState(group.name);
    const [max, setMax] = useState(group.max_redemptions?.toString() ?? "");
    const [startsAt, setStartsAt] = useState(toLocalInput(group.starts_at));
    const [endsAt, setEndsAt] = useState(toLocalInput(group.ends_at));
    const [enabled, setEnabled] = useState(group.enabled);
    const [rewards, setRewards] = useState<Reward[]>(group.rewards);
    const [recipient, setRecipient] = useState<RecipientValues>({
        kind: group.recipient_kind,
        recipient: group.recipient ?? "",
        notes: group.notes ?? "",
        onePerPlayer: group.one_per_player,
    });

    const save = useGiftMutation<void>(() => ({
        method: "POST",
        path: `/v1/admin/gift-code-groups/${group.id}`,
        body: {
            name,
            rewards,
            max_redemptions: optionalNumber(max),
            starts_at: scheduledAt(startsAt, group.starts_at),
            ends_at: scheduledAt(endsAt, group.ends_at),
            enabled,
            ...recipientBody(recipient),
        },
    }));

    const problem = !name.trim() ? "Give it a name." : rewardsProblem(rewards);
    const shape = prefixLabel(group.prefix);

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={`Edit ${group.name}`}
            description={`Changes apply to every code in the group (${codesLabel(group.codes)}). Players who already redeemed one keep what they got.`}
            onSubmit={() =>
                save.mutate(undefined, {
                    onSuccess: () => {
                        toast.success(`Saved ${name}`);
                        onClose();
                    },
                })
            }
            submitLabel="Save"
            pending={save.isPending}
            disabled={problem !== null}
            error={save.error}
            wide
        >
            <div className="flex flex-wrap gap-3 pt-4">
                <Field label="Name" help="Only staff see it.">
                    <input value={name} onChange={(e) => setName(e.target.value)} required className={inputClass} />
                </Field>
            </div>
            <p className="text-sm text-muted-foreground">
                {shape ? (
                    <>
                        Codes start with <span className="font-mono text-foreground">{shape}</span> and have {group.code_length} random characters.
                    </>
                ) : (
                    <>Codes have {group.code_length} random characters and no prefix.</>
                )}{" "}
                That can't change after the group is made.
            </p>
            <RecipientFields values={recipient} onChange={setRecipient} />
            <ScheduleFields max={max} setMax={setMax} startsAt={startsAt} setStartsAt={setStartsAt} endsAt={endsAt} setEndsAt={setEndsAt} />
            <Toggle
                label="Enabled"
                description="Turning it off stops every code in the group. Codes you disabled one by one stay off when you turn it back on."
                checked={enabled}
                onChange={setEnabled}
            />
            <RewardsEditor rewards={rewards} onChange={setRewards} />
            {problem && <p className="text-sm text-muted-foreground">{problem}</p>}
        </FormDialog>
    );
}

export function AddCodesDialog({
    group,
    onClose,
    onBackground,
}: {
    group: GiftCodeGroup;
    onClose: () => void;
    onBackground: (group: GiftCodeGroup, added: number) => void;
}) {
    const [count, setCount] = useState("10");
    const add = useGiftMutation<void>(() => ({
        method: "POST",
        path: `/v1/admin/gift-code-groups/${group.id}/codes`,
        body: { count: Number(count) },
    }));
    const existing = group.codes + group.pending_codes;
    const capacity = capacityOf(group.code_length);
    const room = Math.max(0, capacity - existing);
    const tooShort = !amountProblem(count) && existing + Number(count) > capacity;
    const lengthNote = `Codes in this group have ${group.code_length} random characters, enough for ${codesLabel(capacity)} in total. ${
        room ? `You can add up to ${room.toLocaleString()} more.` : "It's full."
    } For more, generate a new group with longer codes.`;
    const problem = amountProblem(count) ?? (tooShort ? lengthNote : null);
    const shape = prefixLabel(group.prefix);

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && !add.isPending && onClose()}
            title={`Add codes to ${group.name}`}
            description={
                <>
                    New codes get the group's rewards and schedule
                    {shape && (
                        <>
                            {" "}
                            and start with <span className="font-mono">{shape}</span>
                        </>
                    )}
                    . The group has {codesLabel(existing)} now.
                </>
            }
            onSubmit={() =>
                add.mutate(undefined, {
                    onSuccess: (data) => {
                        const { created, pending } = data as { created: number; pending: number };
                        if (pending > 0) onBackground({ ...group, pending_codes: pending }, Number(count));
                        else toast.success(`Added ${codesLabel(created || Number(count))} to ${group.name}`);
                        onClose();
                    },
                })
            }
            submitLabel="Add codes"
            pending={add.isPending}
            disabled={problem !== null}
            error={add.error}
        >
            <div className="pt-4">
                <AmountField value={count} onChange={setCount} />
            </div>
            {problem && <p className="text-sm text-muted-foreground">{problem}</p>}
        </FormDialog>
    );
}
