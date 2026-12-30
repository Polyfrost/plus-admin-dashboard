import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { Fragment, useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Search, ShieldAlert } from "lucide-react";
import { useMe, useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { PAGES, hasAny } from "@/lib/permissions";
import { useMyStatus, useSupportAccess } from "@/lib/support/access";
import { useCurrentTopBarItems } from "@/lib/support/crumbs";
import { SupportEventsProvider } from "@/lib/support/events";
import { MOD_KEY, SHORTCUT_GROUPS, useShortcut } from "@/lib/support/shortcuts";
import { StreamIndicator, StatusMenu } from "@/components/support/TopBarStatus";
import { EmptyState, InsetDialog } from "@/components/support/shared";
import { AwayBanner } from "@/components/support/me/AwayCard";
import { MyStatusSheet } from "@/components/support/me/MyStatusSheet";
import { usePush } from "@/components/support/me/PushCard";
import { useWorkerApi } from "@/components/support/me/push";
import { DowngradeToasts } from "@/components/support/settings/agent/DowngradeToasts";
import { HandoverNotices } from "@/components/support/queue/HandoverNotice";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Toaster } from "@/components/ui/sonner";

export const Route = createFileRoute("/support")({
    component: SupportLayout,
});

function SupportLayout() {
    const access = useSupportAccess();
    const session = useSession();
    useWorkerApi(session.env);
    if (!access.view && !access.dev && !access.rules && !access.issues) return <NoAccess />;
    const status = access.manage || access.dev;
    return (
        <SupportEventsProvider>
            <TopBarSlot status={status} />
            {status && <StatusBanner />}
            <ShortcutList />
            {status && <MyStatusSheet />}
            {access.admin && <DowngradeToasts />}
            {access.manage && <HandoverNotices />}
            <Toaster
                position="bottom-right"
                offset={16}
                style={
                    {
                        "--normal-bg": "var(--popover)",
                        "--normal-text": "var(--popover-foreground)",
                        "--normal-border": "var(--border)",
                        "--border-radius": "var(--radius)",
                        "--width": "420px",
                    } as CSSProperties
                }
            />
            <Outlet />
        </SupportEventsProvider>
    );
}

function NoAccess() {
    const permissions = useMe().data?.permissions ?? 0n;
    const open = PAGES.filter((page) => !page.to.startsWith("/support") && hasAny(permissions, page.perm));
    const back = open.find((page) => page.to === "/players") ?? open[0];
    return (
        <div className="flex min-h-[calc(100svh-3rem)] flex-col">
            <EmptyState
                icon={<ShieldAlert />}
                title="You can't open Support"
                description="Your roles don't include View support. Ask an admin to add it in Access."
                action={
                    back && (
                        <Button variant="outline" size="sm" asChild>
                            <Link to={back.to}>
                                <ArrowLeft />
                                Back to {back.label}
                            </Link>
                        </Button>
                    )
                }
            />
        </div>
    );
}

function StatusBanner() {
    const status = useMyStatus();
    usePush(status.data);
    return <AwayBanner status={status.data} />;
}

function TopBarSlot({ status }: { status: boolean }) {
    const [target, setTarget] = useState<HTMLElement | null>(null);
    const queue = useRouterState({ select: (state) => /^\/support\/tickets\/?$/.test(state.location.pathname) });
    const items = useCurrentTopBarItems();
    useEffect(() => setTarget(document.getElementById("topbar-actions")), []);
    if (!target) return null;
    return createPortal(
        <>
            <span className={cn("contents", !items.live && "max-md:hidden")}>
                <StreamIndicator />
            </span>
            {queue && items.search && (
                <Button
                    variant="ghost"
                    size="icon-sm"
                    className="md:hidden"
                    aria-label="Search tickets"
                    onClick={() => window.dispatchEvent(new Event("support:queue-search"))}
                >
                    <Search />
                </Button>
            )}
            {status && (
                <span className={cn("contents", !items.status && "max-md:hidden")}>
                    <StatusMenu />
                </span>
            )}
        </>,
        target,
    );
}

function ShortcutList() {
    const [open, setOpen] = useState(false);
    useShortcut("?", () => setOpen(true));
    return (
        <InsetDialog
            open={open}
            onOpenChange={setOpen}
            width={640}
            title="Keyboard shortcuts"
            description={`Single keys work when you're not typing. ${MOD_KEY} shortcuts work in the reply box too.`}
        >
            <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
                {SHORTCUT_GROUPS.map((column, index) => (
                    <div key={index} className="flex flex-col gap-3">
                        {column.map((group) => (
                            <section key={group.title} aria-label={group.title}>
                                <h3 className="mt-1.5 mb-1 text-xs font-medium text-muted-foreground">{group.title}</h3>
                                <dl>
                                    {group.rows.map((row) => (
                                        <div
                                            key={row.label}
                                            className="flex h-8 items-center justify-between gap-3 border-b text-sm"
                                        >
                                            <dt>{row.label}</dt>
                                            <dd className="flex items-center gap-1">
                                                {row.keys.map((key) => (
                                                    <Fragment key={key}>
                                                        <Kbd className="rounded-[4px]">{key}</Kbd>
                                                    </Fragment>
                                                ))}
                                                {row.alt && (
                                                    <>
                                                        <span className="px-0.5 text-xs text-muted-foreground">or</span>
                                                        {row.alt.map((key) => (
                                                            <Kbd key={key} className="rounded-[4px]">
                                                                {key}
                                                            </Kbd>
                                                        ))}
                                                    </>
                                                )}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            </section>
                        ))}
                    </div>
                ))}
            </div>
        </InsetDialog>
    );
}
