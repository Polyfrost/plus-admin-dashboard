import { useState } from "react";
import { Github, Pause, Unlink } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { startGithubLink, unlinkGithub, useGithubLink } from "@/lib/issues-api";
import { useSession } from "@/lib/session";
import { supportKey, useSupportMutation } from "@/lib/support/api";
import { Button } from "@/components/ui/button";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { Card } from "@/components/support/settings/agent/ui";

const CONNECT_TEXT = "Connect your GitHub account to see issues from private repos you already have access to.";

function useConnect() {
    return useSupportMutation<void, { url: string }>((session) => startGithubLink(session));
}

function ConnectButton({ size }: { size?: "sm" }) {
    const connect = useConnect();
    return (
        <>
            <Button
                size={size}
                disabled={connect.isPending}
                onClick={() => connect.mutate(undefined, { onSuccess: ({ url }) => window.location.assign(url) })}
            >
                {connect.isPending ? <Spinner /> : <Github />}
                Connect GitHub
            </Button>
            {connect.error ? <ErrorNote error={connect.error} className="basis-full" /> : null}
        </>
    );
}

export function GithubCard() {
    const link = useGithubLink();
    if (!link.data || link.data.linked || link.data.linking_available === false) return null;
    return (
        <Card className="flex flex-wrap items-center gap-x-3 gap-y-2.5 py-3">
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted [&>svg]:size-4">
                <Github />
            </span>
            <p className="min-w-0 flex-1 basis-56 text-sm">{CONNECT_TEXT}</p>
            <ConnectButton />
        </Card>
    );
}

export function GithubPausedBanner() {
    const link = useGithubLink();
    if (!link.data?.app_suspended) return null;
    return (
        <div
            role="status"
            className="flex items-start gap-2 border-b bg-[color-mix(in_oklab,var(--color-amber-500)_12%,var(--background))] px-4 py-2 text-[13px] leading-5"
        >
            <Pause className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span className="min-w-0">GitHub access is paused. Issues won't update until an admin turns the GitHub app back on.</span>
        </div>
    );
}

export function GithubAccountCard() {
    const link = useGithubLink();
    const [confirming, setConfirming] = useState(false);
    const { env } = useSession();
    const client = useQueryClient();
    const unlink = useSupportMutation<void>((session) => unlinkGithub(session), [["issues"]]);
    if (!link.data) return null;
    const login = link.data.login;
    return (
        <Card className="flex flex-wrap items-center gap-x-3 gap-y-2.5 py-3">
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted [&>svg]:size-4">
                <Github />
            </span>
            {link.data.linked ? (
                <>
                    <div className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm font-medium">GitHub account</span>
                        <span className="truncate text-[13px] text-muted-foreground">
                            Linked as <span className="font-mono">{login}</span>
                        </span>
                    </div>
                    <Button variant="outline" onClick={() => setConfirming(true)}>
                        <Unlink />
                        Unlink
                    </Button>
                    <InsetDialog
                        open={confirming}
                        onOpenChange={setConfirming}
                        title="Unlink your GitHub account?"
                        description="You'll stop seeing private repos outside your own projects."
                        footer={
                            <>
                                <Button variant="outline" onClick={() => setConfirming(false)}>
                                    Cancel
                                </Button>
                                <Button
                                    variant="destructive"
                                    disabled={unlink.isPending}
                                    onClick={() =>
                                        unlink.mutate(undefined, {
                                            onSuccess: () => {
                                                for (const part of ["detail", "events", "score", "by-ref"]) {
                                                    void client.resetQueries({ queryKey: supportKey(env, "issues", part) });
                                                }
                                                setConfirming(false);
                                                toast.success("GitHub account unlinked.");
                                            },
                                        })
                                    }
                                >
                                    {unlink.isPending && <Spinner />}
                                    Unlink
                                </Button>
                            </>
                        }
                    >
                        <ErrorNote error={unlink.error} />
                    </InsetDialog>
                </>
            ) : (
                <>
                    <p className="min-w-0 flex-1 basis-56 text-sm">
                        {link.data.linking_available === false ? "GitHub linking isn't set up on this server yet." : CONNECT_TEXT}
                    </p>
                    {link.data.linking_available !== false && <ConnectButton />}
                </>
            )}
        </Card>
    );
}
