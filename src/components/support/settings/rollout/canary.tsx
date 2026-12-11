import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { toast } from "sonner";
import { SupportError, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InsetDialog, Spinner } from "@/components/support/shared";
import { shortDate } from "@/components/support/settings/agent/ui";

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

interface StartBody {
    prompt_version: string;
    model?: string;
    share: number;
}

const DEFAULT_SHARE = 10;
const MAX_SHARE = 50;

const ERRORS: Record<string, string> = {
    canary_running: "A canary is already running. Stop or promote it first.",
    already_live: "That version is already live.",
    gate_failed: "The regression suite scored this version lower than the live one, so it can't run as a canary.",
    no_canary: "No canary is running anymore.",
    not_ready: "A canary can be promoted after 3 days and 100 resolved tickets with no limit crossed.",
};

export const LIMIT_TEXT: Record<string, string> = {
    harmful: "a harmful reply",
    thumbs_down: "the thumbs-down limit",
    flags: "the flagged-reply limit",
    reopens: "the reopen limit",
};

export function canaryError(error: unknown, fallback: string): string {
    if (error instanceof SupportError) {
        if (error.code && ERRORS[error.code]) return ERRORS[error.code];
        if (error.notBuilt) return "The canary isn't built in the backend yet.";
        return error.message;
    }
    return fallback;
}

export function share(value: number | null): string {
    if (value === null) return "–";
    const scaled = value * 100;
    return `${scaled.toFixed(scaled < 10 ? 1 : 0)}%`;
}

export function versionName(prompt: string | null, model: string | null): string {
    const parts = [prompt ? `prompt ${prompt}` : "the default prompt", model].filter(Boolean);
    return parts.join(" with ");
}

export function endedText(ended: EndedCanary): string {
    const version = ended.prompt_version ? `Prompt ${ended.prompt_version}` : "The last canary";
    const when = shortDate(ended.ended_at);
    switch (ended.reason) {
        case "canary_promote":
            return `${version} was promoted on ${when}.`;
        case "canary_rollback":
            return `${version} rolled back on ${when} after crossing a limit.`;
        case "canary_expired":
            return `${version} ran 14 days without a decision and stopped on ${when}.`;
        default:
            return `${version} was stopped on ${when}.`;
    }
}

export function useCanary() {
    return useSupportQuery<CanaryState>(["canary"], "/admin/support/agent/canary", { staleTime: 30_000, refetchInterval: 60_000 });
}

export function useCanaryAction() {
    return useSupportMutation<"promote" | "stop", CanaryState>(
        (session, action) =>
            action === "promote"
                ? supportRequest<CanaryState>(session, "POST", "/admin/support/agent/canary/promote")
                : supportRequest<CanaryState>(session, "DELETE", "/admin/support/agent/canary"),
        [["canary"], ["rollout"], ["agent-settings"], ["history"]],
    );
}

function useStartCanary() {
    return useSupportMutation<StartBody, CanaryState>(
        (session, body) => supportRequest<CanaryState>(session, "PUT", "/admin/support/agent/canary", body),
        [["canary"], ["rollout"], ["agent-settings"], ["history"]],
    );
}

export function StartCanaryDialog({
    open,
    onOpenChange,
    state,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    state: CanaryState | undefined;
}) {
    const start = useStartCanary();
    const [prompt, setPrompt] = useState("");
    const [model, setModel] = useState("");
    const [percent, setPercent] = useState(String(DEFAULT_SHARE));

    useEffect(() => {
        if (!open) return;
        setPrompt("");
        setModel("");
        setPercent(String(DEFAULT_SHARE));
        start.reset();
    }, [open]);

    const shareValue = Number(percent);
    const shareValid = Number.isInteger(shareValue) && shareValue >= 1 && shareValue <= MAX_SHARE;
    const valid = prompt.trim().length > 0 && shareValid;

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

    const live = state ? versionName(state.live_prompt_version, state.live_model) : null;

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={420}
            title="Start a canary"
            description={`The new version runs on a share of players first. Every ticket it resolves goes to the review queue.${live ? ` Everyone else stays on ${live}.` : ""}`}
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button size="sm" disabled={!valid || start.isPending} onClick={submit}>
                        {start.isPending ? <Spinner /> : <Play />}
                        Start canary
                    </Button>
                </>
            }
        >
            <form
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_80px] gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label htmlFor="canary-prompt">Prompt version</Label>
                    <Input id="canary-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="v15" maxLength={100} />
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label htmlFor="canary-model">Model</Label>
                    <Input
                        id="canary-model"
                        value={model}
                        onChange={(event) => setModel(event.target.value)}
                        placeholder={state?.live_model ?? "Same as live"}
                        maxLength={100}
                    />
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label htmlFor="canary-share">Players</Label>
                    <div className="relative">
                        <Input
                            id="canary-share"
                            inputMode="numeric"
                            value={percent}
                            onChange={(event) => setPercent(event.target.value.replace(/[^\d]/g, ""))}
                            className="pr-6"
                            aria-invalid={!shareValid || undefined}
                        />
                        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                    </div>
                </div>
                <button type="submit" hidden />
            </form>
            {!shareValid && <p className="text-xs text-destructive">Pick a share from 1 to {MAX_SHARE}%.</p>}
            <p className="text-xs text-muted-foreground">
                It rolls back on its own if it crosses a limit. Promote opens after 3 days and 100 resolved tickets.
            </p>
            {start.error && (
                <p role="alert" className="text-sm text-destructive">
                    {canaryError(start.error, "Couldn't start the canary.")}
                </p>
            )}
        </InsetDialog>
    );
}
