import type { CSSProperties } from "react";
import { Link, Outlet, createFileRoute, useMatch } from "@tanstack/react-router";
import { useIssueAccess } from "@/lib/issues-api";
import { Lock } from "lucide-react";
import { EmptyState } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";

export const Route = createFileRoute("/issues")({
    component: IssuesLayout,
});

function IssuesLayout() {
    const access = useIssueAccess();
    const scoring = useMatch({ from: "/issues/scoring", shouldThrow: false });
    if (!access.any && !(scoring ? access.manage : access.asksOnly)) {
        return (
            <div className="flex min-h-[calc(100svh-3rem)] items-center justify-center p-6">
                <EmptyState
                    icon={<Lock />}
                    title="You can't see issues"
                    description={
                        access.manage
                            ? "You can change scoring, but seeing issues needs View issues or View support from an admin."
                            : "Ask an admin for View issues or View support."
                    }
                    action={
                        access.manage ? (
                            <Button variant="outline" size="sm" asChild>
                                <Link to="/issues/scoring">Open scoring</Link>
                            </Button>
                        ) : undefined
                    }
                />
            </div>
        );
    }
    return (
        <>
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
        </>
    );
}
