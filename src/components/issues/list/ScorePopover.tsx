import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { SupportError } from "@/lib/support/api";
import { useIssueScore, type IssueRow } from "@/lib/issues-api";
import { ErrorNote, NotBuilt, Spinner } from "@/components/support/shared";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { BAND_LABELS, BandChip, UNSCORED } from "@/components/issues/parts";
import { BreakdownTable } from "@/components/issues/drawer/Breakdown";

export function scoreText(score: number | null): string {
    if (score === null) return UNSCORED;
    return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

function Breakdown({ id }: { id: string }) {
    const score = useIssueScore(id);
    if (score.isPending) {
        return (
            <div className="flex justify-center p-3">
                <Spinner />
            </div>
        );
    }
    if (score.error instanceof SupportError && score.error.notBuilt) return <NotBuilt what="Score breakdown" />;
    if (score.error) return <ErrorNote error={score.error} />;
    if (score.data.score === null) return <p className="text-xs text-muted-foreground">Not scored yet. The score shows once the tracker gets to it.</p>;
    return <BreakdownTable entries={score.data.breakdown} score={score.data.score} compact />;
}

export function ScorePopover({ issue, className }: { issue: IssueRow; className?: string }) {
    const [open, setOpen] = useState(false);
    const timer = useRef<number | null>(null);
    const closed = issue.state === "closed";
    const clear = () => {
        if (timer.current !== null) window.clearTimeout(timer.current);
        timer.current = null;
    };
    const later = (value: boolean, delay: number) => {
        clear();
        timer.current = window.setTimeout(() => setOpen(value), delay);
    };
    useEffect(() => clear, []);
    const hover = window.matchMedia?.("(hover: hover)").matches ?? true;
    return (
        <Popover
            open={open}
            onOpenChange={(value) => {
                clear();
                setOpen(value);
            }}
        >
            <PopoverTrigger asChild>
                <button
                    type="button"
                    aria-label={issue.score === null ? "Not scored yet" : `Score ${scoreText(issue.score)}. Show the breakdown`}
                    onClick={(event) => event.stopPropagation()}
                    onMouseEnter={hover ? () => later(true, 250) : undefined}
                    onMouseLeave={hover ? () => later(false, 150) : undefined}
                    className={cn(
                        "cursor-help rounded-[4px] px-1 font-medium tabular-nums hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
                        closed && "text-muted-foreground",
                        className,
                    )}
                >
                    {scoreText(issue.score)}
                </button>
            </PopoverTrigger>
            <PopoverContent
                align="start"
                className="max-h-(--radix-popover-content-available-height) w-[440px] max-w-[calc(100vw-2rem)] gap-2 overflow-y-auto p-3"
                onOpenAutoFocus={(event) => event.preventDefault()}
                onClick={(event) => event.stopPropagation()}
                onMouseEnter={hover ? clear : undefined}
                onMouseLeave={hover ? () => later(false, 150) : undefined}
            >
                <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{issue.score === null ? "Not scored yet" : `Score ${scoreText(issue.score)}`}</span>
                    <BandChip band={issue.band} pinned={issue.pinned} manual={!!issue.manual_band} muted={closed} />
                    {issue.manual_band && issue.computed_band && issue.manual_band !== issue.computed_band && (
                        <span className="ml-auto truncate text-xs text-muted-foreground">
                            Score alone gives {BAND_LABELS[issue.computed_band]}
                        </span>
                    )}
                </div>
                {issue.manual_band && (
                    <p className="-mt-1 text-xs text-muted-foreground">
                        {issue.manual_by_name ? `Set by ${issue.manual_by_name}` : "Set by hand"}
                    </p>
                )}
                {open && <Breakdown id={issue.id} />}
            </PopoverContent>
        </Popover>
    );
}
