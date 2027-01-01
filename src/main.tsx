import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
    createHashHistory,
    createRouter,
    RouterProvider,
    useRouterState,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";

// Import the generated route tree
import { routeTree } from "./routeTree.gen";

import "./styles.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { PageError } from "@/components/PageError";
import { restoreSignInRoute } from "@/lib/microsoft";

function routeConsentLink() {
    const request = new URLSearchParams(location.search).get("request");
    const atConnect = /\/connect\/?$/.test(location.pathname) || location.hash.startsWith("#/connect");
    if (!request || !atConnect) return;
    history.replaceState(null, "", `${import.meta.env.BASE_URL}#/connect?request=${encodeURIComponent(request)}`);
}

routeConsentLink();
restoreSignInRoute();

function routeGithubReturn() {
    const github = new URLSearchParams(location.search).get("github");
    if (!github || !/\/issues\/?$/.test(location.pathname)) return;
    history.replaceState(null, "", `${import.meta.env.BASE_URL}#/issues?github=${encodeURIComponent(github)}`);
}

routeGithubReturn();

// Tanstack Query Client
const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            retry: false,
            enabled: false,
            staleTime: 1000 * 60 * 1, // 1 minute
        },
    },
});

const hashHistory = createHashHistory();

// Tanstack Router
const router = createRouter({
    routeTree,
    context: {
        queryClient,
    },
    history: hashHistory,
    defaultPreload: "intent",
    scrollRestoration: true,
    defaultStructuralSharing: true,
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: PageError,
    defaultNotFoundComponent: () => <p className="p-6 text-muted-foreground">This page does not exist.</p>,
});

// Register the router instance for type safety
declare module "@tanstack/react-router" {
    interface Register {
        router: typeof router;
    }
}

function AppToaster() {
    const support = useRouterState({ router, select: (state) => /^\/(support|issues)(\/|$)/.test(state.location.pathname) });
    return support ? null : <Toaster position="bottom-right" />;
}

// Render the app
const rootElement = document.getElementById("app");
if (rootElement && !rootElement.innerHTML) {
    const root = ReactDOM.createRoot(rootElement);
    root.render(
        <StrictMode>
            <QueryClientProvider client={queryClient}>
                <TooltipProvider delayDuration={300}>
                    <RouterProvider router={router} />
                    <AppToaster />
                </TooltipProvider>
            </QueryClientProvider>
        </StrictMode>,
    );
}
