import { useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ExternalLink, Github, Lock, Sparkles, XIcon } from "lucide-react";
import { canManageIssue, useIssue, useIssueAccess, useIssueEvents, type IssueDetail } from "@/lib/issues-api";
import { SupportError } from "@/lib/support/api";
import { isTyping } from "@/lib/support/shortcuts";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { ErrorNote, QueryState, Spinner, Tag, useInsetLeft } from "@/components/support/shared";
import { Block, Hint } from "@/components/support/ticket/sidebar/common";
import { PhoneSheetProvider } from "@/components/support/ticket/sidebar/ui";
import { issueRef } from "@/components/issues/parts";
import { DrawerBreakdown, breakdownTotal, oneDecimal } from "@/components/issues/drawer/Breakdown";
import { EventLog } from "@/components/issues/drawer/EventLog";
import { Markdown } from "@/components/issues/drawer/Markdown";
import { FixVersionDialog, PriorityDialog, SeverityDialog } from "@/components/issues/drawer/dialogs";
import { EnvironmentsBlock } from "@/components/issues/drawer/Environments";
import { FingerprintsBlock } from "@/components/issues/drawer/Fingerprints";
import { SendToTicketsDialog, useSendAccess } from "@/components/issues/drawer/SendToTickets";
import { WorkaroundBlock } from "@/components/issues/drawer/Workaround";
import {
    DetailsBlock,
    PriorityBlock,
    PrsBlock,
    SeverityBlock,
    SignalsBlock,
    SupportBlock,
    useCanFixVersion,
    usePinToggle,
    type DrawerDialog,
} from "@/components/issues/drawer/sections";

const WIDTH = 780;
const LONG_BODY = 2400;

const POPUP_SHADOW =
    "shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent),0_10px_30px_-10px_rgb(0_0_0/22%)] dark:shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent),0_10px_30px_-8px_rgb(0_0_0/60%)]";

function openOnGithub(url: string) {
    window.open(url, "_blank", "noopener,noreferrer");
}

function otherDialogOpen(): boolean {
    return document.querySelectorAll("[role=dialog][data-state=open], [role=alertdialog][data-state=open], [role=menu][data-state=open]").length > 1;
}

function Description({ body }: { body: string | null }) {
    const [all, setAll] = useState(false);
    if (!body?.trim()) return <Hint>No description.</Hint>;
    const long = body.length > LONG_BODY;
    return (
        <div className="flex min-w-0 flex-col gap-2">
            <div className={cn("relative min-w-0", long && !all && "max-h-[420px] overflow-hidden [mask-image:linear-gradient(to_bottom,#000_70%,transparent)]")}>
                <Markdown source={body} />
            </div>
            {long && (
                <Button size="xs" variant="outline" className="self-start" onClick={() => setAll((value) => !value)}>
                    {all ? "Show less" : "Show all"}
                </Button>
            )}
        </div>
    );
}

function History({ id }: { id: string }) {
    const { pages, items } = useIssueEvents(id);
    return (
        <Block title="History">
            <QueryState query={{ isPending: pages.isPending, error: pages.data ? null : pages.error }} what="History" rows={2}>
                {items.length ? <EventLog events={items} issueId={id} /> : <Hint>Nothing changed yet.</Hint>}
                {pages.hasNextPage && (
                    <Button size="xs" variant="outline" className="self-start" disabled={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>
                        {pages.isFetchingNextPage && <Spinner />}
                        Show older
                    </Button>
                )}
                {pages.isFetchNextPageError && <ErrorNote error={pages.error} />}
            </QueryState>
        </Block>
    );
}

function Header({ issue, pending }: { issue: IssueDetail | undefined; pending: boolean }) {
    return (
        <div className="relative flex shrink-0 flex-col gap-1.5 p-4 pb-3">
            <DialogPrimitive.Title className="pr-8 text-base leading-6 font-medium break-words">{issue?.title ?? (pending ? "Loading issue" : "Issue not available")}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">{issue ? `${issueRef(issue)} details` : "Issue details"}</DialogPrimitive.Description>
            {issue && (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Github className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate font-mono text-xs text-muted-foreground" title={`${issue.repo}#${issue.number}`}>
                        {issue.repo}#{issue.number}
                    </span>
                    <Tag square tone={issue.state === "open" ? "green" : "violet"}>
                        {issue.state === "open" ? "Open" : "Closed"}
                    </Tag>
                    <Tag square tone="gray">
                        {issue.source === "support" ? "Support" : "External"}
                    </Tag>
                    <Button size="xs" variant="outline" className="ml-auto" asChild>
                        <a href={issue.url} target="_blank" rel="noopener noreferrer">
                            Open on GitHub
                            <ExternalLink />
                        </a>
                    </Button>
                </div>
            )}
            <DialogPrimitive.Close asChild>
                <Button variant="ghost" size="icon-sm" className="absolute top-3 right-3">
                    <XIcon />
                    <span className="sr-only">Close</span>
                </Button>
            </DialogPrimitive.Close>
        </div>
    );
}

function Body({ issue, act, phone }: { issue: IssueDetail; act?: DrawerDialog; phone: boolean }) {
    const access = useIssueAccess();
    const canManage = canManageIssue(access, issue);
    const canFix = useCanFixVersion(issue);
    const send = useSendAccess(issue);
    const [dialog, setDialog] = useState<DrawerDialog | null>(null);
    const pin = usePinToggle(issue);
    const acted = useRef(false);

    useEffect(() => {
        if (acted.current || !act || !canManage) return;
        const timer = window.setTimeout(() => {
            acted.current = true;
            setDialog(act);
        }, 120);
        return () => window.clearTimeout(timer);
    }, [act, canManage]);

    const latest = useRef({ issue, canManage, pin });
    latest.current = { issue, canManage, pin };

    useEffect(() => {
        const listener = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
            if (isTyping(event.target) || otherDialogOpen()) return;
            const current = latest.current;
            if (event.key === "o") {
                event.preventDefault();
                openOnGithub(current.issue.url);
                return;
            }
            if (!current.canManage) return;
            if (event.key === "p") {
                event.preventDefault();
                current.pin.toggle();
            } else if (event.key === "s") {
                event.preventDefault();
                setDialog("severity");
            } else if (event.key === "m") {
                event.preventDefault();
                setDialog("priority");
            }
        };
        window.addEventListener("keydown", listener);
        return () => window.removeEventListener("keydown", listener);
    }, []);

    const opener = (name: DrawerDialog) => ({
        open: dialog === name,
        onOpenChange: (open: boolean) => setDialog(open ? name : null),
    });

    return (
        <div className={cn("flex min-w-0 flex-col overflow-x-hidden px-4", phone ? "gap-3 pb-[max(1rem,env(safe-area-inset-bottom))]" : "gap-3.5 pb-4")}>
            {issue.summary && (
                <div className="flex min-w-0 items-start gap-2 text-[13px] leading-5">
                    {issue.summary_ai !== false ? (
                        <Tag square tone="violet" icon={<Sparkles />} className="mt-px">
                            AI summary
                        </Tag>
                    ) : (
                        <Tag square tone="gray" className="mt-px">
                            Summary
                        </Tag>
                    )}
                    <p className="min-w-0 break-words text-muted-foreground">{issue.summary}</p>
                </div>
            )}
            <div className="@container min-w-0">
                <div className="grid min-w-0 grid-cols-1 items-start gap-3.5 @min-[700px]:grid-cols-[372px_minmax(0,1fr)] @min-[700px]:gap-4">
                    <div className={cn("flex min-w-0 flex-col", phone ? "gap-3" : "gap-3.5")}>
                        <PriorityBlock issue={issue} canManage={canManage} dialog={dialog} onOpen={setDialog} pin={pin} />
                        <Block
                            title="Score breakdown"
                            actions={
                                issue.breakdown.length > 0 &&
                                issue.score !== null && <span className="text-xs text-muted-foreground">Adds up to {oneDecimal(breakdownTotal(issue.breakdown))}</span>
                            }
                        >
                            {issue.breakdown.length > 0 && issue.score !== null ? <DrawerBreakdown entries={issue.breakdown} score={issue.score} /> : <Hint>Not scored yet.</Hint>}
                        </Block>
                        <SeverityBlock issue={issue} canManage={canManage} dialog={dialog} onOpen={setDialog} />
                        <SignalsBlock issue={issue} canManage={canManage} />
                    </div>
                    <div className={cn("flex min-w-0 flex-col border-t pt-3.5 @min-[700px]:border-t-0 @min-[700px]:pt-0", phone ? "gap-3" : "gap-3.5")}>
                        <EnvironmentsBlock issue={issue} />
                        <SupportBlock issue={issue} canFix={canFix} canSend={send.canSend} dialog={dialog} onOpen={setDialog} />
                        <FingerprintsBlock issue={issue} canManage={canManage} />
                        <WorkaroundBlock issue={issue} canManage={canManage} />
                        <PrsBlock issue={issue} />
                        <DetailsBlock issue={issue} />
                    </div>
                </div>
            </div>
            <Block title="Description">
                <Description body={issue.body} />
            </Block>
            <History id={issue.id} />
            {!canManage && (
                <p className="flex items-center gap-1.5 border-t pt-3.5 text-xs text-muted-foreground">
                    <Lock className="size-3 shrink-0" />
                    Read only: changes need Manage issues or a maintainer role on this project.
                </p>
            )}
            {canManage && (
                <>
                    <SeverityDialog issue={issue} {...opener("severity")} />
                    <PriorityDialog issue={issue} {...opener("priority")} />
                </>
            )}
            {canFix && <FixVersionDialog issue={issue} {...opener("fix")} />}
            {send.canSend && <SendToTicketsDialog issue={issue} project={send.project} canBuild={send.canBuild} {...opener("send")} />}
        </div>
    );
}

export function IssueDrawer({ id, act, onClose }: { id: string; act?: "severity" | "priority"; onClose: () => void }) {
    const phone = useIsMobile();
    const left = useInsetLeft(!phone);
    const query = useIssue(id);
    const gone = query.error instanceof SupportError && (query.error.status === 403 || query.error.status === 404);
    const issue = gone ? undefined : query.data;

    return (
        <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay
                    className={cn(
                        "fixed z-50 bg-black/10 backdrop-blur-[2px] dark:bg-black/30",
                        phone ? "inset-0" : "inset-y-0 right-0",
                    )}
                    style={phone ? undefined : { left }}
                />
                <DialogPrimitive.Content
                    onOpenAutoFocus={(event) => {
                        event.preventDefault();
                        (event.currentTarget as HTMLElement).focus();
                    }}
                    style={phone ? undefined : { width: WIDTH }}
                    className={cn(
                        "fixed z-50 flex flex-col bg-popover text-sm text-popover-foreground outline-none",
                        phone ? "inset-0" : "inset-y-0 right-0 max-w-full border-l",
                        POPUP_SHADOW,
                    )}
                >
                    <Header issue={issue} pending={query.isPending} />
                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                        <PhoneSheetProvider phone={phone}>
                            {issue ? (
                                <>
                                    {query.error && <ErrorNote error={query.error} className="px-4 pb-3" />}
                                    <Body key={issue.id} issue={issue} act={act} phone={phone} />
                                </>
                            ) : (
                                <div className="px-4 pb-4">
                                    <QueryState query={query} what="This issue" rows={6}>
                                        {null}
                                    </QueryState>
                                </div>
                            )}
                        </PhoneSheetProvider>
                    </div>
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
