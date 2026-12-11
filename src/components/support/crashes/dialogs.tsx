import { useEffect, useMemo, useState } from "react";
import { EyeOff, Link2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { OptionCard } from "@/components/support/tools/ui";
import { useDebounced } from "@/components/gift-codes/api";
import { ticketCount, useIssues } from "@/components/support/issues/data";
import {
    RETURN_AFTER,
    issueRef,
    shortException,
    shortFrame,
    shortHash,
    useIgnoreCrash,
    useLinkCrash,
    type Crash,
} from "@/components/support/crashes/data";

function crashLine(crash: Crash): string {
    const frame = shortFrame(crash.top_frame);
    return frame ? `${shortException(crash.exception)} at ${frame}` : shortException(crash.exception);
}

function linkedText(count: number | null): string {
    if (count === null) return "Open";
    return `Open · ${count} linked ${count === 1 ? "ticket" : "tickets"}`;
}

export function LinkCrashDialog({ crash, onClose }: { crash: Crash | null; onClose: () => void }) {
    const open = crash !== null;
    const [everywhere, setEverywhere] = useState(false);
    const scoped = !!crash?.project_id && !everywhere;
    const [search, setSearch] = useState("");
    const q = useDebounced(search.trim(), 300) || undefined;
    const issues = useIssues({ state: "open", project: scoped ? (crash?.project_id ?? undefined) : undefined, q }, open);
    const link = useLinkCrash();
    const [picked, setPicked] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        setEverywhere(false);
        setSearch("");
        setPicked(crash?.issue?.id ?? null);
        link.reset();
    }, [open, crash?.fingerprint]);

    const options = useMemo(() => {
        const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
        return (issues.data ?? [])
            .filter((issue) => issue.state === "open" && !issue.gone_at)
            .filter((issue) => {
                const text = `${issue.repo} #${issue.number ?? ""} ${issue.title}`.toLowerCase();
                return words.every((word) => text.includes(word.replace(/^#/, "")));
            })
            .sort((a, b) => (ticketCount(b) ?? 0) - (ticketCount(a) ?? 0));
    }, [issues.data, search]);

    const submit = () => {
        if (!crash || !picked) return;
        const issue = options.find((item) => item.id === picked) ?? issues.data?.find((item) => item.id === picked);
        link.mutate(
            { fingerprint: crash.fingerprint, issueId: picked },
            {
                onSuccess: () => {
                    toast.success(issue ? `Linked to ${issueRef(issue)}.` : "Linked.");
                    onClose();
                },
            },
        );
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={(next) => !next && onClose()}
            width={440}
            title={crash ? `Link ${shortHash(crash.fingerprint)} to an issue` : "Link to an issue"}
            description={crash ? crashLine(crash) : undefined}
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button size="sm" disabled={!picked || link.isPending} onClick={submit}>
                        {link.isPending ? <Spinner /> : <Link2 />}
                        Link
                    </Button>
                </>
            }
        >
            <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search open issues"
                    aria-label="Search open issues"
                    maxLength={200}
                    className="h-8 pl-8"
                />
            </div>
            {crash?.project_id && (
                <div className="flex items-center gap-2">
                    <Switch id="crash-link-everywhere" checked={everywhere} onCheckedChange={setEverywhere} />
                    <Label htmlFor="crash-link-everywhere" className="font-normal">
                        Show issues from every project
                    </Label>
                </div>
            )}
            <div role="radiogroup" aria-label="Issue" className="flex max-h-72 flex-col gap-1.5 overflow-y-auto">
                {issues.isPending ? (
                    <div className="flex justify-center py-4">
                        <Spinner />
                    </div>
                ) : options.length === 0 ? (
                    <p className="rounded-md border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
                        {search.trim() ? "No open issue matches that." : scoped ? "This project has no open issues." : "No open issues."}
                    </p>
                ) : (
                    options.map((issue) => (
                        <OptionCard
                            key={issue.id}
                            selected={picked === issue.id}
                            onSelect={() => setPicked(issue.id)}
                            title={
                                <span className="min-w-0 truncate">
                                    {scoped ? "" : `${issue.repo} `}
                                    {issue.number ? `#${issue.number} ` : ""}
                                    {issue.title}
                                </span>
                            }
                            text={linkedText(ticketCount(issue))}
                        />
                    ))
                )}
            </div>
            <ErrorNote error={issues.error ?? link.error} />
            <p className="text-xs text-muted-foreground">New tickets with this crash will match the issue you pick.</p>
        </InsetDialog>
    );
}

export function IgnoreCrashDialog({ crash, onClose }: { crash: Crash | null; onClose: () => void }) {
    const open = crash !== null;
    const ignore = useIgnoreCrash();

    useEffect(() => {
        if (open) ignore.reset();
    }, [open]);

    const submit = () => {
        if (!crash) return;
        ignore.mutate(
            { fingerprint: crash.fingerprint, ignore: true },
            {
                onSuccess: () => {
                    toast.success("Crash ignored.");
                    onClose();
                },
            },
        );
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={(next) => !next && onClose()}
            width={400}
            title="Ignore this crash?"
            description={crash ? `${crashLine(crash)}.` : undefined}
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button size="sm" disabled={ignore.isPending} onClick={submit}>
                        {ignore.isPending ? <Spinner /> : <EyeOff />}
                        Ignore
                    </Button>
                </>
            }
        >
            <p className="flex items-start gap-2 text-sm">
                <EyeOff className="mt-0.5 size-3.5 shrink-0" />
                <span>It's hidden from Crashes. If it gets {RETURN_AFTER} new tickets in 7 days, it comes back.</span>
            </p>
            <ErrorNote error={ignore.error} />
        </InsetDialog>
    );
}
