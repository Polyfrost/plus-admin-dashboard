import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import {
    BANDS,
    DATA_LOSS_KINDS,
    setPriority,
    setSeverity,
    useIssueMutation,
    type Band,
    type DataLossKind,
    type IssueDetail,
    type Severity,
} from "@/lib/issues-api";
import { supportRequest, useSupportMutation } from "@/lib/support/api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ErrorNote, Spinner, Tag } from "@/components/support/shared";
import { AdaptiveDialog } from "@/components/support/tools/mobile";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { RadioRow } from "@/components/support/ticket/sidebar/ui";
import { ISSUE_INVALIDATE } from "@/components/support/issues/data";
import { BAND_LABELS, BandChip, SEVERITY_LABELS, issueRef } from "@/components/issues/parts";

const SEVERITY_HELP: Record<Exclude<Severity, "unknown">, string> = {
    game_breaking: "Can't launch, play or join, or it crashes on a common action.",
    experience_breaking: "A feature is broken, or performance drops a lot.",
    minor: "Visual glitches, edge cases, or an easy workaround.",
};

const DATA_LOSS_TEXT: Record<DataLossKind, { title: string; help: string }> = {
    worlds: { title: "Worlds", help: "Saves corrupted or deleted" },
    purchases: { title: "Purchases and cosmetics", help: "Owned cosmetics or purchases missing" },
    configs: { title: "Configs", help: "Settings reset or wiped" },
};

const BAND_HELP: Record<Band, string> = {
    p0: "Drop other work.",
    p1: "Next up.",
    p2: "Soon.",
    p3: "When there's time.",
};

export function SeverityDialog({ issue, open, onOpenChange }: { issue: IssueDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
    const save = useIssueMutation((session, body: { severity: Severity; data_loss_kinds: DataLossKind[]; note?: string }) =>
        setSeverity(session, issue.id, body),
    );
    const [severity, setSeverityValue] = useState<Severity | null>(null);
    const [kinds, setKinds] = useState<DataLossKind[]>([]);
    const [note, setNote] = useState("");

    useEffect(() => {
        if (!open) return;
        setSeverityValue(issue.severity === "unknown" ? null : issue.severity);
        setKinds(issue.data_loss_kinds);
        setNote(issue.severity_origin === "override" ? (issue.severity_note ?? "") : "");
        save.reset();
    }, [open]);

    const toggle = (kind: DataLossKind, on: boolean) =>
        setKinds((current) => (on ? DATA_LOSS_KINDS.filter((item) => item === kind || current.includes(item)) : current.filter((item) => item !== kind)));

    const submit = () => {
        if (!severity) return;
        const trimmed = note.trim();
        save.mutate(
            { severity, data_loss_kinds: kinds, ...(trimmed ? { note: trimmed } : {}) },
            {
                onSuccess: () => {
                    toast.success(`Severity set on ${issueRef(issue)}.`);
                    onOpenChange(false);
                },
            },
        );
    };

    return (
        <AdaptiveDialog
            open={open}
            onOpenChange={onOpenChange}
            width={460}
            autoFocus={false}
            title="Change severity"
            description="Your choice wins over Haiku's guess until you clear it. The score updates right away."
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={submit} disabled={!severity || save.isPending}>
                        {save.isPending ? <Spinner /> : <Check />}
                        Save
                    </Button>
                </>
            }
        >
            <div className="flex flex-col gap-1.5">
                <span className="text-sm leading-5 font-medium">Severity</span>
                <div role="radiogroup" aria-label="Severity" className="flex flex-col gap-1.5">
                    {(Object.keys(SEVERITY_HELP) as Exclude<Severity, "unknown">[]).map((value) => (
                        <RadioRow
                            key={value}
                            title={SEVERITY_LABELS[value]}
                            description={SEVERITY_HELP[value]}
                            selected={severity === value}
                            onSelect={() => setSeverityValue(value)}
                        />
                    ))}
                </div>
            </div>
            <div className="flex flex-col gap-1.5">
                <span className="text-sm leading-5 font-medium">Data loss</span>
                <div className="flex flex-col gap-2">
                    {DATA_LOSS_KINDS.map((kind) => (
                        <label key={kind} className="flex items-start gap-2.5 text-[13px] leading-[18px]">
                            <Checkbox checked={kinds.includes(kind)} onCheckedChange={(checked) => toggle(kind, checked === true)} className="mt-px" />
                            <span className="flex flex-col">
                                <span className="font-medium">{DATA_LOSS_TEXT[kind].title}</span>
                                <span className="text-xs text-muted-foreground">{DATA_LOSS_TEXT[kind].help}</span>
                            </span>
                        </label>
                    ))}
                </div>
                <p className="text-xs text-muted-foreground">{kinds.length === 0 ? "Nothing ticked: saved as no data loss." : "The highest kind counts toward the score."}</p>
            </div>
            <FormField label="Note (optional)" htmlFor="issue-severity-note" help="Shown with the severity and in the history. Up to 500 characters.">
                <Textarea
                    id="issue-severity-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Only happens with shaders on, so it's less common than it looks."
                    maxLength={500}
                    className="min-h-14"
                />
            </FormField>
            <ErrorNote error={save.error} />
        </AdaptiveDialog>
    );
}

export function PriorityDialog({ issue, open, onOpenChange }: { issue: IssueDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
    const save = useIssueMutation((session, body: { band: Band; note?: string }) => setPriority(session, issue.id, body.band, body.note));
    const [band, setBand] = useState<Band>(issue.manual_band ?? issue.band ?? "p3");
    const [note, setNote] = useState("");

    useEffect(() => {
        if (!open) return;
        setBand(issue.manual_band ?? issue.band ?? "p3");
        setNote("");
        save.reset();
    }, [open]);

    const submit = () => {
        const trimmed = note.trim();
        save.mutate(trimmed ? { band, note: trimmed } : { band }, {
            onSuccess: () => {
                toast.success(`${issueRef(issue)} set to ${BAND_LABELS[band]}.`);
                onOpenChange(false);
            },
        });
    };

    return (
        <AdaptiveDialog
            open={open}
            onOpenChange={onOpenChange}
            width={420}
            autoFocus={false}
            title="Set priority"
            description={
                issue.score === null
                    ? "This issue isn't scored yet. Once it is, the score and its band still show. Within a band, issues sort by score."
                    : `The score of ${issue.score.toLocaleString()} and its band still show. Within a band, issues sort by score.`
            }
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={submit} disabled={save.isPending}>
                        {save.isPending ? <Spinner /> : <Check />}
                        Set {BAND_LABELS[band]}
                    </Button>
                </>
            }
        >
            <div role="radiogroup" aria-label="Priority" className="flex flex-col gap-1.5">
                {BANDS.map((value) => (
                    <RadioRow
                        key={value}
                        title={
                            <>
                                <BandChip band={value} />
                                <span className="font-normal text-muted-foreground">{BAND_HELP[value]}</span>
                            </>
                        }
                        selected={band === value}
                        onSelect={() => setBand(value)}
                        end={value === issue.computed_band ? <Tag tone="outline">From the score</Tag> : undefined}
                    />
                ))}
            </div>
            <FormField label="Note (optional)" htmlFor="issue-priority-note" help="Shown in the history. Up to 500 characters.">
                <Textarea
                    id="issue-priority-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Blocks the 1.6.0 release."
                    maxLength={500}
                    className="min-h-14"
                />
            </FormField>
            <ErrorNote error={save.error} />
        </AdaptiveDialog>
    );
}

export function FixVersionDialog({ issue, open, onOpenChange }: { issue: IssueDetail; open: boolean; onOpenChange: (open: boolean) => void }) {
    const current = issue.support?.fixed_in_version ?? "";
    const supportIssueId = issue.support?.support_issue_id;
    const save = useSupportMutation(
        (session, version: string) => supportRequest(session, "PUT", `/admin/support/issues/${supportIssueId}`, { fixed_in_version: version }),
        ISSUE_INVALIDATE,
    );
    const [version, setVersion] = useState(current);

    useEffect(() => {
        if (!open) return;
        setVersion(current);
        save.reset();
    }, [open]);

    const trimmed = version.trim();

    const submit = () => {
        if (!trimmed) return;
        save.mutate(trimmed, {
            onSuccess: () => {
                toast.success(`${issueRef(issue)} is now fixed in ${trimmed}.`);
                onOpenChange(false);
            },
        });
    };

    return (
        <AdaptiveDialog
            open={open}
            onOpenChange={onOpenChange}
            width={420}
            title="Change fix version"
            description="Linked tickets that haven't heard yet get the fix message when this version reaches them."
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={submit} disabled={!supportIssueId || !trimmed || trimmed === current || save.isPending}>
                        {save.isPending ? <Spinner /> : <Check />}
                        Save
                    </Button>
                </>
            }
        >
            <FormField label="Version" htmlFor="issue-fix-version">
                <Input id="issue-fix-version" value={version} onChange={(event) => setVersion(event.target.value)} placeholder="1.4.32" maxLength={64} />
            </FormField>
            <ErrorNote error={save.error} />
        </AdaptiveDialog>
    );
}
