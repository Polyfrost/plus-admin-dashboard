import { useEffect, useState, type ReactNode } from "react";
import { FlaskConical, Info, ListChecks, ShieldAlert, Timer, TrendingUp, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { SupportError, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import type { SettingsHistoryRow } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InsetDialog, Spinner } from "@/components/support/shared";
import { shortDate } from "@/components/support/settings/agent/ui";
import type { Regression } from "@/components/support/settings/rollout/data";

export interface CohortView {
    resolved: number;
    thumbs_down: number | null;
    flags: number | null;
    reopens: number | null;
    harmful: number;
}

export interface RunningCanary {
    id: string;
    prompt_version: string;
    model: string | null;
    share: number;
    started_at: string;
    started_by: number | null;
    started_by_name: string | null;
    day: number;
    max_days: number;
    canary: CohortView;
    live: CohortView;
    judged: boolean;
    crossed: string | null;
    promote_from: string;
    promote_resolved: number;
    can_promote: boolean;
    gate_passed: boolean | null;
}

export interface EndedCanary {
    prompt_version: string | null;
    ended_at: string;
    reason: string | null;
    ended_by: number | null;
}

export interface CanaryState {
    live_prompt_version: string | null;
    live_model: string | null;
    running: RunningCanary | null;
    last_ended: EndedCanary | null;
}

export type EndReason = "canary_promote" | "canary_stop" | "canary_rollback" | "canary_expired";

export interface Numbers {
    resolved: number | null;
    thumbs_down: number | null;
    flags: number | null;
    reopens: number | null;
    harmful: number | null;
}

export interface Ending {
    reason: EndReason;
    prompt: string | null;
    started_at: string | null;
    ended_at: string;
    actor: string | null;
    limit: string | null;
    canary: Numbers | null;
    live: Numbers | null;
}

interface StartBody {
    prompt_version: string;
    model?: string;
    share: number;
}

const DEFAULT_SHARE = 10;
const MAX_SHARE = 50;
export const PROMOTE_DAYS = 3;
const DAY = 86_400_000;
const ENDS: EndReason[] = ["canary_promote", "canary_stop", "canary_rollback", "canary_expired"];

const ERRORS: Record<string, string> = {
    canary_running: "A canary is already running. Stop or promote it first.",
    already_live: "That version is already live.",
    gate_failed: "The regression gate scored this version lower than the live one, so it can't run as a canary.",
    no_canary: "No canary is running anymore.",
    not_ready: "Promote opens after day 3 and 100 resolved.",
};

export function canaryError(error: unknown, fallback: string): string {
    if (error instanceof SupportError) {
        if (error.code && ERRORS[error.code]) return ERRORS[error.code];
        if (error.notBuilt) return "The canary isn't built in the backend yet.";
        return error.message;
    }
    return fallback;
}

export function pct(value: number | null | undefined): string {
    if (value === null || value === undefined) return "–";
    return `${(value * 100).toFixed(1)}%`;
}

export function canaryDay(startedAt: string | null, endedAt: string): number | null {
    if (!startedAt) return null;
    return Math.max(1, Math.floor((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / DAY) + 1);
}

function obj(value: unknown): Record<string, unknown> | null {
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function num(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readNumbers(value: unknown): Numbers | null {
    const data = obj(value);
    if (!data) return null;
    return {
        resolved: num(data.resolved),
        thumbs_down: num(data.thumbs_down),
        flags: num(data.flags),
        reopens: num(data.reopens),
        harmful: num(data.harmful),
    };
}

export function readEnding(rows: SettingsHistoryRow[], fallback: EndedCanary | null): Ending | null {
    const reasonOf = (row: SettingsHistoryRow) => {
        const reason = obj(row.data)?.reason;
        return typeof reason === "string" && ENDS.includes(reason as EndReason) ? (reason as EndReason) : null;
    };
    const last = rows.find((row) => reasonOf(row) !== null);
    if (!last) {
        if (!fallback || !fallback.reason || !ENDS.includes(fallback.reason as EndReason)) return null;
        return {
            reason: fallback.reason as EndReason,
            prompt: fallback.prompt_version,
            started_at: null,
            ended_at: fallback.ended_at,
            actor: null,
            limit: null,
            canary: null,
            live: null,
        };
    }
    const group = rows.filter((row) => row.created_at === last.created_at && reasonOf(row) === reasonOf(last));
    const before = (leaf: string) => group.find((row) => row.key === `support_agent.canary.${leaf}`)?.before;
    const data = obj(last.data) ?? {};
    const numbers = obj(data.numbers);
    const prompt = before("prompt_version");
    const started = before("started_at");
    return {
        reason: reasonOf(last)!,
        prompt: typeof prompt === "string" ? prompt : (fallback?.prompt_version ?? null),
        started_at: typeof started === "string" ? started : null,
        ended_at: last.created_at,
        actor: last.actor_name,
        limit: typeof data.limit === "string" ? data.limit : null,
        canary: readNumbers(numbers?.canary),
        live: readNumbers(numbers?.live),
    };
}

export function useCanary() {
    return useSupportQuery<CanaryState>(["canary"], "/admin/support/agent/canary", { staleTime: 30_000, refetchInterval: 60_000 });
}

const INVALIDATE = [["canary"], ["rollout"], ["agent-settings"], ["history"]];

export function useCanaryAction() {
    return useSupportMutation<"promote" | "stop", CanaryState>(
        (session, action) =>
            action === "promote"
                ? supportRequest<CanaryState>(session, "POST", "/admin/support/agent/canary/promote")
                : supportRequest<CanaryState>(session, "DELETE", "/admin/support/agent/canary"),
        INVALIDATE,
    );
}

function useStartCanary() {
    return useSupportMutation<StartBody, CanaryState>(
        (session, body) => supportRequest<CanaryState>(session, "PUT", "/admin/support/agent/canary", body),
        INVALIDATE,
    );
}

function Rule({ icon, children }: { icon: ReactNode; children: ReactNode }) {
    return (
        <div className="flex items-start gap-2.5 text-[13px] leading-[19px]">
            <span className="mt-0.5 shrink-0 text-muted-foreground [&>svg]:size-3.5">{icon}</span>
            <span>{children}</span>
        </div>
    );
}

function gateHelp(state: CanaryState | undefined, regression: Regression | null | undefined, prompt: string): string | null {
    const parts: string[] = [];
    if (state?.live_prompt_version) parts.push(`Live: ${state.live_prompt_version}.`);
    const version = prompt.trim();
    if (version && regression?.last_version === version && regression.last_run_at) {
        parts.push(
            regression.last_passed === false
                ? `It failed the regression gate on ${shortDate(regression.last_run_at)}.`
                : `It passed the regression gate on ${shortDate(regression.last_run_at)}.`,
        );
    }
    return parts.length ? parts.join(" ") : null;
}

export function StartCanaryDialog({
    open,
    onOpenChange,
    state,
    regression,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    state: CanaryState | undefined;
    regression: Regression | null | undefined;
}) {
    const start = useStartCanary();
    const [prompt, setPrompt] = useState("");
    const [model, setModel] = useState("");
    const [percent, setPercent] = useState(String(DEFAULT_SHARE));
    const suggested = regression?.last_passed && regression.last_version && regression.last_version !== state?.live_prompt_version ? regression.last_version : "";

    useEffect(() => {
        if (!open) return;
        setPrompt(suggested);
        setModel("");
        setPercent(String(DEFAULT_SHARE));
        start.reset();
    }, [open]);

    const shareValue = Number(percent);
    const shareValid = Number.isInteger(shareValue) && shareValue >= 1 && shareValue <= MAX_SHARE;
    const valid = prompt.trim().length > 0 && shareValid;
    const help = gateHelp(state, regression, prompt);

    const submit = () => {
        if (!valid) return;
        const body: StartBody = { prompt_version: prompt.trim(), share: shareValue };
        if (model.trim()) body.model = model.trim();
        start.mutate(body, {
            onSuccess: () => {
                toast.success(`Canary started: prompt ${body.prompt_version} on ${shareValue}% of players.`);
                onOpenChange(false);
            },
        });
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={540}
            title="Start a canary"
            description="Try a new prompt version or model on some players before everyone gets it."
            footerLeft={
                <>
                    <Info className="size-3" />
                    One at a time · runs next to the persona test
                </>
            }
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button size="sm" disabled={!valid || start.isPending} onClick={submit}>
                        {start.isPending ? <Spinner /> : <FlaskConical />}
                        Start canary
                    </Button>
                </>
            }
        >
            <form
                className="flex flex-col gap-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="canary-prompt">Prompt version</Label>
                    <Input
                        id="canary-prompt"
                        value={prompt}
                        onChange={(event) => setPrompt(event.target.value)}
                        list="canary-prompt-versions"
                        maxLength={100}
                        autoComplete="off"
                    />
                    {suggested && (
                        <datalist id="canary-prompt-versions">
                            <option value={suggested} />
                        </datalist>
                    )}
                    {help && <span className="text-xs text-muted-foreground">{help}</span>}
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="canary-model">
                        Model <span className="font-normal text-muted-foreground">(optional)</span>
                    </Label>
                    <Input
                        id="canary-model"
                        value={model}
                        onChange={(event) => setModel(event.target.value)}
                        placeholder={state?.live_model ? `Same as live: ${state.live_model}` : "Same as live"}
                        maxLength={100}
                        autoComplete="off"
                    />
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="canary-share">Share of players</Label>
                    <div className="relative w-[120px]">
                        <Input
                            id="canary-share"
                            inputMode="numeric"
                            value={percent}
                            onChange={(event) => setPercent(event.target.value.replace(/[^\d]/g, ""))}
                            className="pr-7"
                            aria-invalid={!shareValid || undefined}
                        />
                        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                    </div>
                    <span className={shareValid ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
                        {shareValid ? "Picked by contact ID. A player stays in or out for the whole canary." : `Pick a share from 1 to ${MAX_SHARE}%.`}
                    </span>
                </div>
                <button type="submit" hidden />
            </form>
            <div className="h-px bg-border" />
            <div className="flex flex-col gap-2.5">
                <span className="text-xs font-medium text-muted-foreground">How it ends</span>
                <Rule icon={<TrendingUp />}>Promote opens after 3 days and 100 resolved tickets, if no limit was crossed.</Rule>
                <Rule icon={<Undo2 />}>
                    It rolls back on its own if, once it has 30 resolved tickets, its 7-day reopen rate goes above live, thumbs-down reaches 10%, or flagged
                    replies reach 2%. It's checked every hour.
                </Rule>
                <Rule icon={<ShieldAlert />}>Any harmful flag or verdict on a canary ticket rolls it back right away.</Rule>
                <Rule icon={<Timer />}>With no decision after 14 days, it stops on its own.</Rule>
                <Rule icon={<ListChecks />}>Every resolved canary ticket goes to the review queue.</Rule>
            </div>
            {start.error && (
                <p role="alert" className="text-sm text-destructive">
                    {canaryError(start.error, "Couldn't start the canary.")}
                </p>
            )}
        </InsetDialog>
    );
}
