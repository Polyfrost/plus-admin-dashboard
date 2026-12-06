import { createRootRouteWithContext, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
    CalendarDays,
    Gift,
    ChartColumn,
    ChevronsUpDown,
    Layers,
    Link2,
    LoaderCircle,
    LogOut,
    MessagesSquare,
    Shield,
    Shirt,
    SlidersHorizontal,
    Store,
    Users,
    type LucideIcon,
} from "lucide-react";
import { ENV_OPTIONS, meKey, signOut, useMe, useSession } from "@/lib/session";
import { finishMicrosoftSignIn, isMicrosoftCallback } from "@/lib/microsoft";
import { NAV, hasAny, toHex } from "@/lib/permissions";
import { SignIn } from "@/components/SignIn";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarRail,
    SidebarTrigger,
} from "@/components/ui/sidebar";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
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
    chart: ChartColumn,
    shield: Shield,
    sliders: SlidersHorizontal,
};

function RootRoute() {
    const queryClient = useQueryClient();
    const session = useSession();
    const me = useMe();
    // Microsoft redirected back here: finish signing in before asking /me.
    const [callback, setCallback] = useState(isMicrosoftCallback);
    const [signInError, setSignInError] = useState<string | null>(null);
    const signedIn = !!me.data;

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

    return (
        <>
            <SidebarProvider>
                <AppSidebar />
                <SidebarInset>
                    <TopBar />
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
                        <SidebarGroup key={section.label}>
                            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
                            <SidebarMenu>
                                {pages.map((page) => {
                                    const Icon = ICONS[page.icon];
                                    return (
                                        <SidebarMenuItem key={page.to}>
                                            <SidebarMenuButton
                                                asChild
                                                tooltip={page.label}
                                                isActive={pathname.startsWith(page.to)}
                                            >
                                                <Link to={page.to}>
                                                    <Icon />
                                                    <span>{page.label}</span>
                                                </Link>
                                            </SidebarMenuButton>
                                        </SidebarMenuItem>
                                    );
                                })}
                            </SidebarMenu>
                        </SidebarGroup>
                    );
                })}
            </SidebarContent>
            <SidebarFooter>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <SidebarMenuButton size="lg">
                                    <div
                                        aria-hidden
                                        className="flex size-8 items-center justify-center rounded-md bg-sidebar-accent text-sm font-semibold uppercase"
                                    >
                                        {(me.username ?? me.id).slice(0, 2)}
                                    </div>
                                    <div className="grid flex-1 text-left leading-tight">
                                        <span className="truncate font-medium">{me.username ?? me.id.slice(0, 8)}</span>
                                        {topRole && (
                                            <span
                                                className="truncate text-xs"
                                                style={{ color: topRole.color !== null ? toHex(topRole.color) : undefined }}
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
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarFooter>
            <SidebarRail />
        </Sidebar>
    );
}

function TopBar() {
    const pathname = useRouterState({ select: (state) => state.location.pathname });
    const section = NAV.find((s) => s.pages.some((page) => pathname.startsWith(page.to)));
    const page = section?.pages.find((p) => pathname.startsWith(p.to));

    return (
        <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
            <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
                {section && <span>{section.label}</span>}
                {page && (
                    <>
                        <span className="mx-2" aria-hidden>
                            /
                        </span>
                        <span className="text-foreground" aria-current="page">
                            {page.label}
                        </span>
                    </>
                )}
            </nav>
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
