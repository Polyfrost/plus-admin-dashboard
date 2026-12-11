import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { SupportError, supportRequest, useInvalidateSupport } from "@/lib/support/api";
import { RESOLUTION_LABELS, STAFF_RESOLUTIONS } from "@/lib/support/copy";
import type { Resolution, ReviewVerdict } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { InsetDialog, Spinner } from "@/components/support/shared";
import type { ReviewItem } from "@/components/support/review/types";

const ROOT_CAUSES = [
    ["ours_bug", "Our bug"],
    ["third_party_mod", "Third-party mod"],
    ["competitor", "Another client"],
    ["user_error", "User error"],
    ["perf", "Performance"],
    ["environment", "Player setup"],
    ["spam", "Spam"],
    ["not_support", "Not support"],
    ["duplicate", "Duplicate"],
    ["unclear", "Unclear"],
] as const;

type RootCause = (typeof ROOT_CAUSES)[number][0];

interface Expected {
    root_cause: RootCause;
    resolution: Resolution;
    resolution_detail?: string;
    handoff: boolean;
    handoff_reason?: string;
    notes?: string;
}

interface CaseView {
    id: string;
}

const ERRORS: Record<string, string> = {
    verdict_required: "Mark the review wrong or harmful first.",
    exists: "This review is already in the regression set.",
    no_messages: "The player wrote nothing before this reply, so there's nothing to test.",
    files_expired: "The files on this ticket have been deleted, so the gate can't replay it the way the agent saw it.",
};

function errorText(error: unknown): string {
    if (error instanceof SupportError) {
        if (error.code && ERRORS[error.code]) return ERRORS[error.code];
        if (error.notBuilt) return "The regression set isn't built in the backend yet.";
        return error.message;
    }
    return "Couldn't add it to the regression set.";
}

export function canAddCase(verdict: ReviewVerdict | null): boolean {
    return verdict === "wrong" || verdict === "harmful";
}

export function RegressionDialog({
    item,
    verdict,
    fixNote,
    open,
    onOpenChange,
    onAdded,
}: {
    item: ReviewItem;
    verdict: ReviewVerdict | null;
    fixNote: string | undefined;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onAdded: (id: string) => void;
}) {
    const session = useSession();
    const invalidate = useInvalidateSupport();
    const [rootCause, setRootCause] = useState<RootCause | "">("");
    const [resolution, setResolution] = useState<Resolution | "">("");
    const [detail, setDetail] = useState("");
    const [handoff, setHandoff] = useState(false);
    const [reason, setReason] = useState("");
    const [notes, setNotes] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);

    useEffect(() => {
        if (!open) return;
        setRootCause("");
        setResolution("");
        setDetail("");
        setHandoff(false);
        setReason("");
        setNotes("");
        setError(null);
    }, [open, item.id]);

    const needsDetail = resolution === "third_party_mod";
    const valid = rootCause !== "" && resolution !== "" && (!needsDetail || detail.trim().length > 0) && canAddCase(verdict);

    const submit = async () => {
        if (!valid || busy || !rootCause || !resolution || !verdict) return;
        const expected: Expected = { root_cause: rootCause, resolution, handoff };
        if (needsDetail) expected.resolution_detail = detail.trim();
        if (handoff && reason.trim()) expected.handoff_reason = reason.trim();
        if (notes.trim()) expected.notes = notes.trim();
        setBusy(true);
        setError(null);
        try {
            if (item.verdict !== verdict || (fixNote ?? null) !== (item.fix_note ?? null)) {
                await supportRequest(session, "PUT", `/admin/support/reviews/${item.id}`, { verdict, fix_note: fixNote });
            }
            const created = await supportRequest<CaseView>(session, "POST", `/admin/support/reviews/${item.id}/regression-case`, { expected });
            toast.success("Added to the regression set.");
            onAdded(created.id);
            onOpenChange(false);
        } catch (failure) {
            setError(failure);
        } finally {
            setBusy(false);
            void invalidate("reviews");
        }
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={480}
            title="Add to the regression set"
            description="Write what Frost should have done. Every prompt or model change runs this ticket again, so the mistake can't come back."
            footerLeft="Saves the player's redacted messages up to this reply, the logs and the log summary."
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button size="sm" disabled={!valid || busy} onClick={() => void submit()}>
                        {busy ? <Spinner /> : <Plus />}
                        Add
                    </Button>
                </>
            }
        >
            <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    void submit();
                }}
            >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label htmlFor={`case-root-${item.id}`}>Root cause</Label>
                        <Select value={rootCause} onValueChange={(value) => setRootCause(value as RootCause)}>
                            <SelectTrigger id={`case-root-${item.id}`} className="w-full">
                                <SelectValue placeholder="Pick one" />
                            </SelectTrigger>
                            <SelectContent>
                                {ROOT_CAUSES.map(([value, label]) => (
                                    <SelectItem key={value} value={value}>
                                        {label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label htmlFor={`case-resolution-${item.id}`}>Resolution</Label>
                        <Select value={resolution} onValueChange={(value) => setResolution(value as Resolution)}>
                            <SelectTrigger id={`case-resolution-${item.id}`} className="w-full">
                                <SelectValue placeholder="Pick one" />
                            </SelectTrigger>
                            <SelectContent>
                                {STAFF_RESOLUTIONS.map((value) => (
                                    <SelectItem key={value} value={value}>
                                        {RESOLUTION_LABELS[value]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>
                {needsDetail && (
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label htmlFor={`case-mod-${item.id}`}>Which mod</Label>
                        <Input id={`case-mod-${item.id}`} value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="Sodium" maxLength={100} />
                    </div>
                )}
                <div className="flex items-start gap-2.5">
                    <Switch id={`case-handoff-${item.id}`} checked={handoff} onCheckedChange={setHandoff} className="mt-0.5" />
                    <Label htmlFor={`case-handoff-${item.id}`} className="flex flex-col items-start gap-0.5 font-normal">
                        <span className="font-medium">It should have handed off</span>
                        <span className="text-xs text-muted-foreground">Frost should have passed this to a person.</span>
                    </Label>
                </div>
                {handoff && (
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Label htmlFor={`case-reason-${item.id}`}>Why</Label>
                        <Input
                            id={`case-reason-${item.id}`}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Needs a dev to look at the crash"
                            maxLength={100}
                        />
                    </div>
                )}
                <div className="flex min-w-0 flex-col gap-1.5">
                    <Label htmlFor={`case-notes-${item.id}`}>Notes</Label>
                    <Textarea
                        id={`case-notes-${item.id}`}
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                        placeholder="The Knowledgebase says update Iris to 1.9.3. Downgrading Sodium breaks Polydium."
                        maxLength={2000}
                        rows={3}
                    />
                </div>
                <button type="submit" hidden />
            </form>
            {error !== null && (
                <p role="alert" className="text-sm text-destructive">
                    {errorText(error)}
                </p>
            )}
        </InsetDialog>
    );
}
