import { useEffect, useState, type ReactNode } from "react";
import { FlaskConical, Info, ListChecks, ShieldAlert, Timer, TrendingUp, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { SupportError, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import type { SettingsHistoryRow } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
    model?: string | null;
    ended_at: string;
    reason: string | null;
    ended_by: number | null;
    ended_by_name?: string | null;
    day?: number | null;
    resolved?: number | null;
    limit?: string | null;
    numbers?: { canary: CohortView; live: CohortView } | null;
}

export interface VersionOption {
    version: string;
    first_seen_at: string | null;
    last_seen_at: string | null;
    gate_passed: boolean | null;
}

export interface GateResult {
    prompt_version: string;
    model: string | null;
    passed: boolean;
    stale: boolean;
}

type Gate = boolean | "stale" | null;

export interface CanaryOptions {
    live_prompt_version: string | null;
    live_model: string | null;
    prompt_versions: VersionOption[];
    models: string[];
    baseline_version: string;
    gates: GateResult[];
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
    day: number | null;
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
const SAME_MODEL = "__live";
const DEFAULT_MODEL = "sonnet";
const MODEL_TIERS = ["haiku", "sonnet", "opus"];
const MAX_SHARE = 50;
export const PROMOTE_DAYS = 3;
const DAY = 86_400_000;
const ENDS: EndReason[] = ["canary_promote", "canary_stop", "canary_rollback", "canary_expired"];

const ERRORS: Record<string, string> = {
    canary_running: "A canary is already running. Stop or promote it first.",
    already_live: "That version and model are already live.",
    gate_failed: "The regression gate scored this version lower than the live one, so it can't run as a canary.",
    gate_not_run: "This version hasn't been through the regression gate with this model yet. Run the regression set against live first.",
    gate_stale: "The regression set changed since this version's last gate run. Run the regression set against live again first.",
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

const EMPTY: Numbers = { resolved: null, thumbs_down: null, flags: null, reopens: null, harmful: null };

export function readEnding(rows: SettingsHistoryRow[], fallback: EndedCanary | null): Ending | null {
    const reasonOf = (row: SettingsHistoryRow) => {
        const reason = obj(row.data)?.reason;
        return typeof reason === "string" && ENDS.includes(reason as EndReason) ? (reason as EndReason) : null;
    };
    if (fallback?.reason && ENDS.includes(fallback.reason as EndReason)) {
        const canary = readNumbers(fallback.numbers?.canary);
        return {
            reason: fallback.reason as EndReason,
            prompt: fallback.prompt_version,
            started_at: null,
            ended_at: fallback.ended_at,
            day: fallback.day ?? null,
            actor: fallback.ended_by_name ?? null,
            limit: fallback.limit ?? null,
            canary: canary ?? (fallback.resolved != null ? { ...EMPTY, resolved: fallback.resolved } : null),
            live: readNumbers(fallback.numbers?.live),
        };
    }
    const last = rows.find((row) => reasonOf(row) !== null);
    if (!last) return null;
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
        day: num(data.day),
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

function useCanaryOptions(open: boolean) {
    return useSupportQuery<CanaryOptions>(["canary", "options"], open ? "/admin/support/agent/canary/options" : null, { staleTime: 60_000 });
}

function sameModel(a: string, b: string): boolean {
    if (a === b) return true;
    const tier = (tier: string, id: string) => MODEL_TIERS.includes(tier) && id.split("-").includes(tier);
    return tier(a, b) || tier(b, a);
}

export function modelName(model: string): string {
    const lower = model.toLowerCase();
    if (lower.includes("opus")) return "Opus";
    if (lower.includes("sonnet")) return "Sonnet";
    if (lower.includes("haiku")) return "Haiku";
    return model;
}

function gateFor(options: CanaryOptions | undefined, option: VersionOption, model: string | null): Gate {
    if (!options?.gates) return option.gate_passed;
    const gate = options.gates.find((item) => item.prompt_version === option.version && item.model === model);
    if (!gate) return null;
    return gate.passed && gate.stale ? "stale" : gate.passed;
}

function versionLabel(option: VersionOption, live: string | null, passed: Gate): string {
    if (option.version === live) return `${option.version} · live`;
    const parts = [option.version];
    if (option.first_seen_at) parts.push(`first seen ${shortDate(option.first_seen_at)}`);
    if (passed === false) parts.push("failed the gate");
    if (passed === "stale") parts.push("gate out of date");
    return parts.join(" · ");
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

function gateHelp(
    live: string | null | undefined,
    regression: Regression | null | undefined,
    prompt: string,
    option: VersionOption | undefined,
    model: string,
    options: CanaryOptions | undefined,
    gateModel: string | null,
): string | null {
    const parts: string[] = [];
    if (live) parts.push(`Live: ${live}.`);
    const version = prompt.trim();
    if (version && version === live && !model) {
        parts.push("Pick a different model to try the live version on it.");
        return parts.join(" ");
    }
    if (version && option && options?.gates) {
        const passed = gateFor(options, option, gateModel);
        const against = `against ${options.baseline_version === live ? "live" : options.baseline_version}${gateModel ? ` with ${modelName(gateModel)}` : ""}`;
        if (passed === true) parts.push(`It passed the regression gate ${against}.`);
        else if (passed === false) parts.push(`It failed the regression gate ${against}.`);
        else if (passed === "stale") parts.push(`Out of date, run again. The regression set changed after it passed ${against}.`);
        else if (gateModel) parts.push("Not run for this model yet.");
        else parts.push("It hasn't been through the regression gate yet.");
        return parts.join(" ");
    }
    const dated = version && regression?.last_version === version && regression.last_run_at ? ` on ${shortDate(regression.last_run_at)}` : "";
    const passed = option?.gate_passed ?? (dated ? regression?.last_passed : null);
    if (version && passed === false) parts.push(`It failed the regression gate${dated}.`);
    else if (version && passed === true) parts.push(`It passed the regression gate${dated}.`);
    else if (version && option && option.version !== live) parts.push("It hasn't been through the regression gate yet.");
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
    const options = useCanaryOptions(open);
    const [prompt, setPrompt] = useState("");
    const [model, setModel] = useState("");
    const [percent, setPercent] = useState(String(DEFAULT_SHARE));
    const live = options.data?.live_prompt_version ?? state?.live_prompt_version ?? options.data?.baseline_version ?? null;
    const liveModel = options.data?.live_model ?? state?.live_model ?? DEFAULT_MODEL;
    const versions = options.data?.prompt_versions ?? [];
    const models = (options.data?.models ?? []).filter((item) => !sameModel(item, liveModel));
    const suggested = regression?.last_passed && regression.last_version && regression.last_version !== live ? regression.last_version : "";
    const gateModel = model.trim() || liveModel;

    useEffect(() => {
        if (!open) return;
        setPrompt("");
        setModel("");
        setPercent(String(DEFAULT_SHARE));
        start.reset();
    }, [open]);

    useEffect(() => {
        if (!open || prompt || !options.data) return;
        const pick =
            versions.find((option) => option.version === suggested) ??
            versions.find((option) => option.version !== live && gateFor(options.data, option, liveModel) !== false);
        if (pick) setPrompt(pick.version);
    }, [open, options.data]);

    const shareValue = Number(percent);
    const shareValid = Number.isInteger(shareValue) && shareValue >= 1 && shareValue <= MAX_SHARE;
    const valid = prompt.trim().length > 0 && (prompt.trim() !== live || model.trim().length > 0) && shareValid;
    const help = gateHelp(
        live,
        regression,
        prompt,
        versions.find((option) => option.version === prompt.trim()),
        model.trim(),
        options.data,
        gateModel,
    );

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
                    {options.error ? (
                        <Input
                            id="canary-prompt"
                            value={prompt}
                            onChange={(event) => setPrompt(event.target.value)}
                            maxLength={100}
                            autoComplete="off"
                        />
                    ) : (
                        <Select value={prompt} onValueChange={setPrompt} disabled={options.isPending}>
                            <SelectTrigger id="canary-prompt" className="w-full">
                                <SelectValue placeholder={options.isPending ? "Loading versions…" : "Pick a prompt version"} />
                            </SelectTrigger>
                            <SelectContent>
                                {versions.map((option) => (
                                    <SelectItem key={option.version} value={option.version} disabled={option.version === live && !model}>
                                        {versionLabel(option, live, gateFor(options.data, option, gateModel))}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}
                    {options.error ? (
                        <span className="text-xs text-muted-foreground">Couldn't load the prompt versions. Type one instead.</span>
                    ) : (
                        help && <span className="text-xs text-muted-foreground">{help}</span>
                    )}
                </div>
                <div className="flex flex-col gap-1.5">
                    <Label htmlFor="canary-model">
                        Model <span className="font-normal text-muted-foreground">(optional)</span>
                    </Label>
                    <Select value={model || SAME_MODEL} onValueChange={(next) => setModel(next === SAME_MODEL ? "" : next)} disabled={options.isPending}>
                        <SelectTrigger id="canary-model" className="w-full">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={SAME_MODEL}>Same as live: {modelName(liveModel)}</SelectItem>
                            {models.map((item) => (
                                <SelectItem key={item} value={item}>
                                    {modelName(item) === item ? item : `${modelName(item)} · ${item}`}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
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
