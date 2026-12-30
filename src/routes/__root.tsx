import { createRootRouteWithContext, Link, Outlet, useLocation, useRouterState } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
    ArrowLeft,
    CalendarDays,
    ChevronDown,
    Gift,
    ChartColumn,
    ChevronsUpDown,
    CircleDot,
    Fingerprint,
    FlaskConical,
    Gauge,
    Inbox,
    LifeBuoy,
    Settings2,
    Siren,
    Workflow,
    Zap,
    Flag,
    History,
    Layers,
    Link2,
    LoaderCircle,
    LogOut,
    MessagesSquare,
    Monitor,
    Moon,
    Plug,
    ScrollText,
    Shield,
    Shirt,
    SlidersHorizontal,
    Store,
    Sun,
    UserCheck,
    Users,
    type LucideIcon,
} from "lucide-react";
import { Collapsible } from "radix-ui";
import { ENV_OPTIONS, meKey, signOut, useMe, useSession } from "@/lib/session";
import { finishMicrosoftSignIn, isMicrosoftCallback } from "@/lib/microsoft";
import { NAV, hasAny, toHex } from "@/lib/permissions";
import { adaptColor, readTheme, setTheme, type Theme } from "@/lib/theme";
import { supportAccess } from "@/lib/support/access";
import { useSupportQuery, ticketPath } from "@/lib/support/api";
import { useCurrentPageBack, useCurrentPageCrumb } from "@/lib/support/crumbs";
import type { IssueDetail, ViewList } from "@/lib/issues-api";
import { issueRef } from "@/components/issues/parts";
import { useAwayDot, useSupportNavBadges, type NavBadge } from "@/components/support/TopBarStatus";
import { PublicNameItem } from "@/components/support/ticket/composer/PublicName";
import { cn } from "@/lib/utils";
import { useTrackedAlert } from "@/components/players/TrackedPanel";
import { SignIn } from "@/components/SignIn";
import { MyImpersonationBanner } from "@/components/moderation/impersonations";
import { MyActivityDialog } from "@/components/audit/History";
import { ConnectClientDialog } from "@/components/support/me/ConnectClientCard";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuBadge,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarRail,
    SidebarTrigger,
    useSidebar,
} from "@/components/ui/sidebar";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

interface AppRouterContext {
    queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<AppRouterContext>()({
    component: RootRoute,
});

const ICONS: Record<string, LucideIcon> = {
    shirt: Shirt,
    sets: Layers,
    store: Store,
    users: Users,
    calendar: CalendarDays,
    gift: Gift,
    chat: MessagesSquare,
    link: Link2,
    userCheck: UserCheck,
    chart: ChartColumn,
    audit: ScrollText,
    shield: Shield,
    sliders: SlidersHorizontal,
    lifebuoy: LifeBuoy,
    inbox: Inbox,
    siren: Siren,
    issue: CircleDot,
    fingerprint: Fingerprint,
    gauge: Gauge,
    flask: FlaskConical,
    zap: Zap,
    workflow: Workflow,
    bars: ChartColumn,
    cog: Settings2,
    flag: Flag,
    history: History,
};

const COLLAPSED_KEY = "sidebar.collapsedGroups";

function readCollapsed(): string[] {
    try {
        const value: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
        return Array.isArray(value) ? value.filter((label) => typeof label === "string") : [];
    } catch {
        return [];
    }
}

function RootRoute() {
    const queryClient = useQueryClient();
    const session = useSession();
    const me = useMe();
    // Microsoft redirected back here: finish signing in before asking /me.
    const [callback, setCallback] = useState(isMicrosoftCallback);
    const [signInError, setSignInError] = useState<string | null>(null);
    const signedIn = !!me.data;
    const bare = useRouterState({ select: (state) => state.location.pathname === "/connect" });

    useEffect(() => {
        if (signedIn) return;
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] === "analytics" || query.queryKey[0] === "store" });
    }, [signedIn, queryClient]);

    useEffect(() => {
        if (!callback) return;
        void finishMicrosoftSignIn().then(async (error) => {
            setSignInError(error);
            await queryClient.invalidateQueries({ queryKey: meKey(session.env) });
            setCallback(false);
        });
    }, [callback, queryClient, session.env]);

    if (callback || me.isPending) {
        return (
            <div className="flex min-h-svh items-center justify-center text-muted-foreground" role="status">
                <LoaderCircle className="size-6 animate-spin" />
                <span className="sr-only">Signing in…</span>
            </div>
        );
    }

    if (!me.data) {
        return (
            <>
                <SignIn key={signInError} error={signInError ?? (me.error && me.error.message)} />
                <DevTools />
            </>
        );
    }

    if (bare) {
        return (
            <>
                <Outlet />
                <DevTools />
            </>
        );
    }

    return (
        <>
            <SidebarProvider>
                <AppSidebar />
                <SidebarInset className="min-w-0">
                    <TopBar />
                    <MyImpersonationBanner />
                    <main className="flex-1">
                        <Outlet />
                    </main>
                </SidebarInset>
            </SidebarProvider>
            <DevTools />
        </>
    );
}

function AppSidebar() {
    const me = useMe().data!;
    const session = useSession();
    const queryClient = useQueryClient();
    const pathname = useRouterState({ select: (state) => state.location.pathname });
    const envLabel = ENV_OPTIONS.find((option) => option.value === session.env)?.label ?? session.env;
    const topRole = me.roles.find((role) => role.color !== null) ?? me.roles[0];
    const tracked = useTrackedAlert();
    const badges: Record<string, NavBadge | undefined> = {
        ...useSupportNavBadges(me.permissions),
        ...(tracked > 0 && { "/players": { text: String(tracked), hot: true } }),
    };
    const away = useAwayDot(me.permissions);
    const access = supportAccess(me.permissions);
    const showPublicName = (access.manage || access.dev) && /^\/support(\/|$)/.test(pathname);
    const [activity, setActivity] = useState(false);
    const [clients, setClients] = useState(false);
    const [collapsed, setCollapsed] = useState(readCollapsed);
    const sidebar = useSidebar();
    const iconOnly = sidebar.state === "collapsed" && !sidebar.isMobile;
    const setGroupOpen = (label: string, open: boolean) => {
        const next = open ? collapsed.filter((other) => other !== label) : [...collapsed, label];
        setCollapsed(next);
        try {
            localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
        } catch {}
    };
    const activeTo = NAV.flatMap((section): readonly { to: string }[] => section.pages)
        .map((page) => page.to)
        .filter((to) => pathname.startsWith(to))
        .sort((a, b) => b.length - a.length)[0];

    return (
        <Sidebar collapsible="icon">
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild>
                            <Link to="/">
                                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground">
                                    P+
                                </div>
                                <div className="grid flex-1 text-left leading-tight">
                                    <span className="truncate font-semibold">Poly+ Admin</span>
                                    <span className="truncate text-xs text-muted-foreground">{envLabel}</span>
                                </div>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>
            <SidebarContent>
                {NAV.map((section) => {
                    const pages = section.pages.filter((page) => hasAny(me.permissions, page.perm));
                    if (!pages.length) return null;
                    return (
                        <Collapsible.Root
                            key={section.label}
                            asChild
                            disabled={iconOnly}
                            open={iconOnly || !collapsed.includes(section.label)}
                            onOpenChange={(open) => setGroupOpen(section.label, open)}
                        >
                            <SidebarGroup className="group/collapsible">
                                <SidebarGroupLabel
                                    asChild
                                    className="w-full hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                                >
                                    <Collapsible.Trigger>
                                        {section.label}
                                        <ChevronDown className="ml-auto transition-transform group-data-[state=closed]/collapsible:-rotate-90" />
                                    </Collapsible.Trigger>
                                </SidebarGroupLabel>
                                <Collapsible.Content asChild>
                                    <SidebarMenu>
                                        {pages.map((page) => {
                                            const Icon = ICONS[page.icon];
                                            const badge = badges[page.to];
                                            return (
                                                <SidebarMenuItem key={page.to}>
                                                    <SidebarMenuButton
                                                        asChild
                                                        tooltip={page.label}
                                                        isActive={page.to === activeTo}
                                                    >
                                                        <Link to={page.to}>
                                                            <Icon />
                                                            <span>{page.label}</span>
                                                        </Link>
                                                    </SidebarMenuButton>
                                                    {badge && (
                                                        <SidebarMenuBadge
                                                            className={
                                                                badge.hot
                                                                    ? "right-2 rounded-[6px] bg-primary text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground"
                                                                    : "right-2 rounded-[6px] text-sidebar-foreground"
                                                            }
                                                        >
                                                            {badge.text}
                                                        </SidebarMenuBadge>
                                                    )}
                                                </SidebarMenuItem>
                                            );
                                        })}
                                    </SidebarMenu>
                                </Collapsible.Content>
                            </SidebarGroup>
                        </Collapsible.Root>
                    );
                })}
            </SidebarContent>
            <SidebarFooter>
                <SidebarMenu>
                    {showPublicName && <PublicNameItem />}
                    <SidebarMenuItem>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <SidebarMenuButton size="lg">
                                    <div
                                        aria-hidden
                                        className="relative flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-accent text-sm font-semibold uppercase"
                                    >
                                        {(me.username ?? me.id).slice(0, 2)}
                                        {away && (
                                            <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-sidebar bg-amber-400" />
                                        )}
                                    </div>
                                    <div className="grid flex-1 text-left leading-tight">
                                        <span className="truncate font-medium">{me.username ?? me.id.slice(0, 8)}</span>
                                        {topRole && (
                                            <span
                                                className="truncate text-xs"
                                                style={{ color: topRole.color !== null ? adaptColor(toHex(topRole.color)) : undefined }}
                                            >
                                                {topRole.name}
                                            </span>
                                        )}
                                    </div>
                                    <ChevronsUpDown className="ml-auto" />
                                </SidebarMenuButton>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
                                <DropdownMenuLabel className="flex flex-wrap gap-1">
                                    {me.roles.map((role) => (
                                        <Badge key={role.id} variant="outline">
                                            {role.name}
                                        </Badge>
                                    ))}
                                </DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={() => setActivity(true)}>
                                    <History />
                                    My activity
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => setClients(true)}>
                                    <Plug />
                                    Connect a client
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <ThemePicker />
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onSelect={async () => {
                                        await signOut(session).catch(() => {});
                                        queryClient.setQueryData(meKey(session.env), null);
                                    }}
                                >
                                    <LogOut />
                                    Sign out
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                        <MyActivityDialog open={activity} onOpenChange={setActivity} />
                        <ConnectClientDialog open={clients} onOpenChange={setClients} />
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarFooter>
            <SidebarRail />
        </Sidebar>
    );
}

function ThemePicker() {
    return (
        <DropdownMenuRadioGroup aria-label="Theme" value={readTheme()} onValueChange={(theme) => setTheme(theme as Theme)}>
            <DropdownMenuLabel>Theme</DropdownMenuLabel>
            <DropdownMenuRadioItem value="system">
                <Monitor />
                System
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="light">
                <Sun />
                Light
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">
                <Moon />
                Dark
            </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
    );
}

const SETTINGS_TABS: Record<string, string> = {
    agent: "Agent",
    limits: "Limits and safety",
    rollout: "Rollout",
    projects: "Projects",
    knowledge: "Knowledge",
    "release-notes": "Release notes",
    discord: "Discord",
    history: "History",
};

const VIEW_NAMES: Record<string, string> = {
    "needs-you": "Needs you",
    next: "What to work on next",
    "all-open": "All open",
    drafts: "Drafts",
};

function useExtraCrumbs(pathname: string, permissions: bigint): string[] {
    const tab = useLocation({
        select: (location) => {
            const value = (location.search as Record<string, unknown>).tab;
            return typeof value === "string" ? value : null;
        },
    });
    const issueParams = useLocation({
        select: (location) => {
            const search = location.search as Record<string, unknown>;
            return `${typeof search.view === "string" ? search.view : ""}|${typeof search.issue === "string" ? search.issue : ""}`;
        },
    });
    const onIssues = /^\/issues\/?$/.test(pathname);
    const [issueView, issueId] = onIssues ? issueParams.split("|").map((part) => part || null) : [null, null];
    const views = useSupportQuery<ViewList>(["issues", "views"], onIssues ? "/admin/issues/views" : null, { enabled: false });
    const issue = useSupportQuery<IssueDetail>(["issues", "detail", issueId], issueId ? `/admin/issues/${issueId}` : null, {
        enabled: false,
    });
    const ticketId = pathname.match(/^\/support\/tickets\/([^/]+)\/?$/)?.[1] ?? null;
    const incidentId = pathname.match(/^\/support\/incidents\/([^/]+)\/?$/)?.[1] ?? null;
    const ticket = useSupportQuery<{ number?: number }>(["ticket", ticketId], ticketId ? ticketPath(ticketId) : null, {
        enabled: false,
    });
    const incident = useSupportQuery<{ title?: string }>(
        ["incident", incidentId],
        incidentId ? `/admin/support/incidents/${incidentId}` : null,
        { enabled: false },
    );
    if (/^\/issues\/?$/.test(pathname)) {
        const ref = issue.data ? [issueRef(issue.data)] : [];
        const name = issueView ? (views.data?.items.find((item) => item.slug === issueView)?.name ?? VIEW_NAMES[issueView]) : null;
        return name ? [name, ...ref] : ref;
    }
    if (ticketId) return ticket.data?.number !== undefined ? [`#${ticket.data.number}`] : [];
    if (incidentId) return incident.data?.title ? [incident.data.title] : [];
    if (pathname.startsWith("/support/settings")) return [SETTINGS_TABS[tab ?? "agent"] ?? "Agent"];
    if (/^\/support\/tickets\/?$/.test(pathname) && tab === "review" && supportAccess(permissions).view) return ["Review"];
    return [];
}

function phoneTitle(pathname: string, crumbs: string[]): string | undefined {
    if (/^\/support\/incidents\/[^/]+\/?$/.test(pathname)) return "Incident";
    if (pathname.startsWith("/support/settings")) return "Support settings";
    return crumbs[crumbs.length - 1];
}

function TopBar() {
    const me = useMe().data!;
    const pathname = useRouterState({ select: (state) => state.location.pathname });
    const section = NAV.find((s) => s.pages.some((page) => pathname.startsWith(page.to)));
    const page = section?.pages.filter((p) => pathname.startsWith(p.to)).sort((a, b) => b.to.length - a.to.length)[0];
    const allowed = !!page && hasAny(me.permissions, page.perm);
    const devOnly = supportAccess(me.permissions).devOnly;
    const extra = useExtraCrumbs(pathname, me.permissions);
    const pageCrumb = useCurrentPageCrumb();
    const pageBack = useCurrentPageBack();
    const onTicket = /^\/support\/tickets\/[^/]+\/?$/.test(pathname);
    const isMyStatus = /^\/support\/me\/?$/.test(pathname);
    const back =
        page && allowed && pathname.replace(/\/+$/, "") !== page.to && pathname.startsWith(`${page.to}/`) ? page.to : null;
    const crumbs: string[] = [];
    if (isMyStatus) crumbs.push("Support", "My status");
    else if (section) {
        crumbs.push(section.label);
        if (page && allowed) {
            if (page.to === "/support/tickets" && devOnly && extra.length) crumbs.push("Escalated to you");
            else crumbs.push(page.label);
            crumbs.push(...(pageCrumb && !onTicket ? [pageCrumb] : extra));
        }
    }
    const phoneLabel = phoneTitle(pathname, crumbs);
    if (onTicket && allowed && pageCrumb) crumbs.push(pageCrumb);

    return (
        <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-1.5 border-b bg-background/80 pr-2.5 pl-2 backdrop-blur md:gap-2 md:px-4">
            {pageBack ? (
                <Button variant="ghost" size="icon-sm" className="md:hidden" aria-label="Back" onClick={pageBack}>
                    <ArrowLeft />
                </Button>
            ) : (
                back && (
                    <Button variant="ghost" size="icon-sm" className="md:hidden" asChild>
                        <Link to={back} aria-label="Back">
                            <ArrowLeft />
                        </Link>
                    </Button>
                )
            )}
            <SidebarTrigger className={cn("md:-ml-1", (back || pageBack) && "max-md:hidden")} />
            <Separator orientation="vertical" className="mr-1 max-md:hidden data-vertical:self-center data-[orientation=vertical]:h-4" />
            <span className="min-w-0 truncate text-[15px] font-semibold md:hidden">{phoneLabel}</span>
            <nav
                aria-label="Breadcrumb"
                className="flex min-w-0 items-center text-sm whitespace-nowrap text-muted-foreground max-md:hidden"
            >
                {crumbs.map((crumb, index) =>
                    index === crumbs.length - 1 ? (
                        <span key={index} className="truncate text-foreground" title={crumb} aria-current="page">
                            {crumb}
                        </span>
                    ) : (
                        <span key={index} className="contents">
                            <span>{crumb}</span>
                            <span className="mx-2" aria-hidden>
                                /
                            </span>
                        </span>
                    ),
                )}
            </nav>
            <div id="topbar-actions" className="ml-auto flex shrink-0 items-center gap-0.5 md:gap-2" />
        </header>
    );
}

function DevTools() {
    if (!import.meta.env.DEV) return null;
    return (
        <TanStackDevtools
            config={{ position: "bottom-right" }}
            plugins={[
                { name: "Tanstack Query", render: <ReactQueryDevtoolsPanel /> },
                { name: "Tanstack Router", render: <TanStackRouterDevtoolsPanel /> },
            ]}
        />
    );
}
