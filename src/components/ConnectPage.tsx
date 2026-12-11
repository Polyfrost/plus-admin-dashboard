import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, ExternalLink, Globe, LoaderCircle, Monitor, Plug, ShieldCheck, TriangleAlert } from "lucide-react";
import { ENV_OPTIONS, meKey, signOut, useRequiredMe, useSession } from "@/lib/session";
import { SupportError } from "@/lib/support/api";
import { atClock } from "@/lib/support/format";
import { GONE_TEXT, requestErrorText, useDecideOauthRequest, useOauthRequest, type OauthRequest } from "@/lib/support/oauth";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

function Shell({ children }: { children: ReactNode }) {
    return (
        <main className="flex min-h-svh items-center justify-center bg-background p-6">
            <Card className="w-full max-w-md">{children}</Card>
        </main>
    );
}

function Notice({ title, children, tone = "error" }: { title: string; children: ReactNode; tone?: "error" | "done" }) {
    const Icon = tone === "done" ? CircleCheck : CircleAlert;
    return (
        <Shell>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <Icon className={tone === "done" ? "size-5 text-primary" : "size-5 text-destructive"} aria-hidden />
                    <h1>{title}</h1>
                </CardTitle>
                <CardDescription>{children}</CardDescription>
            </CardHeader>
        </Shell>
    );
}

function useExpired(expiresAt: string | undefined): boolean {
    const [expired, setExpired] = useState(false);
    useEffect(() => {
        if (!expiresAt) return;
        const left = new Date(expiresAt).getTime() - Date.now();
        if (left <= 0) {
            setExpired(true);
            return;
        }
        setExpired(false);
        const timer = setTimeout(() => setExpired(true), Math.min(left, 2 ** 31 - 1));
        return () => clearTimeout(timer);
    }, [expiresAt]);
    return expired;
}

export function ConnectPage({ requestId }: { requestId: string | null }) {
    const request = useOauthRequest(requestId);
    const expired = useExpired(request.data?.expires_at);
    const [done, setDone] = useState<{ allowed: boolean; name: string } | null>(null);

    if (!requestId) {
        return (
            <Notice title="Nothing to connect">
                This link is missing its sign-in request. Start again from your app.
            </Notice>
        );
    }
    if (done) {
        return done.allowed ? (
            <Notice title="Access allowed" tone="done">
                Your browser is sending you back to {done.name} to finish signing in. If nothing happens, go back to{" "}
                {done.name} yourself. You can close this tab.
            </Notice>
        ) : (
            <Notice title="Request denied" tone="done">
                {done.name} won't get access. You can close this tab.
            </Notice>
        );
    }
    if (request.isPending) {
        return (
            <main className="flex min-h-svh items-center justify-center text-muted-foreground" role="status">
                <LoaderCircle className="size-6 animate-spin" />
                <span className="sr-only">Loading the sign-in request…</span>
            </main>
        );
    }
    if (request.error) {
        return <Notice title="Can't connect this app">{requestErrorText(request.error)}</Notice>;
    }
    if (expired) {
        return <Notice title="Can't connect this app">{GONE_TEXT}</Notice>;
    }
    return <Consent request={request.data} onDone={setDone} />;
}

function Consent({
    request,
    onDone,
}: {
    request: OauthRequest;
    onDone: (result: { allowed: boolean; name: string }) => void;
}) {
    const me = useRequiredMe();
    const session = useSession();
    const queryClient = useQueryClient();
    const decide = useDecideOauthRequest();
    const [choice, setChoice] = useState<boolean | null>(null);
    const name = request.client.name;
    const gone = decide.error instanceof SupportError && decide.error.status === 410;
    const locked = decide.isPending || gone;
    const envLabel = ENV_OPTIONS.find((option) => option.value === session.env)?.label ?? session.env;

    function answer(allow: boolean) {
        setChoice(allow);
        decide.mutate(
            { id: request.id, allow },
            {
                onSuccess: ({ redirect_to }) => {
                    onDone({ allowed: allow, name });
                    window.location.assign(redirect_to);
                },
            },
        );
    }

    return (
        <Shell>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <Plug className="size-5 text-primary" aria-hidden />
                    <h1 className="min-w-0 break-words">Connect {name}?</h1>
                </CardTitle>
                <CardDescription>
                    {name} wants to use the support tools as you. It can do anything your roles allow in the panel,
                    such as reading tickets and sending replies.
                </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <dl className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3 text-sm">
                    <div className="flex items-start gap-2.5">
                        {request.local_app ? (
                            <Monitor className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                        ) : (
                            <Globe className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                        )}
                        <div className="flex min-w-0 flex-col gap-0.5">
                            <dt className="text-xs text-muted-foreground">Sends you back to</dt>
                            <dd className="break-all">
                                {request.local_app
                                    ? request.redirect_host
                                        ? `An app on this computer (${request.redirect_host})`
                                        : "An app on this computer"
                                    : (request.redirect_host ?? request.redirect_uri)}
                            </dd>
                        </div>
                    </div>
                    {request.client.uri && (
                        <div className="flex items-start gap-2.5">
                            <ExternalLink className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                            <div className="flex min-w-0 flex-col gap-0.5">
                                <dt className="text-xs text-muted-foreground">App website</dt>
                                <dd className="break-all">
                                    <a
                                        href={request.client.uri}
                                        target="_blank"
                                        rel="noreferrer noopener"
                                        className="underline underline-offset-2 hover:text-primary"
                                    >
                                        {request.client.uri}
                                    </a>
                                </dd>
                            </div>
                        </div>
                    )}
                    <div className="flex items-start gap-2.5">
                        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <div className="flex min-w-0 flex-col gap-0.5">
                            <dt className="text-xs text-muted-foreground">Signed in as</dt>
                            <dd className="break-words">
                                {me.username ?? me.id} on {envLabel}
                            </dd>
                        </div>
                    </div>
                </dl>
                {!request.local_app && (
                    <Alert className="border-amber-500/40 text-amber-700 dark:text-amber-400 *:data-[slot=alert-description]:text-current">
                        <TriangleAlert />
                        <AlertDescription>
                            This app runs on a website, not on your computer. If you allow it,{" "}
                            {request.redirect_host ?? "that site"} gets access to your support tools.
                        </AlertDescription>
                    </Alert>
                )}
                <p className="text-xs text-muted-foreground">
                    Only allow this if you just started connecting {name} yourself. You can disconnect it any time from
                    Connect a client, under My status. This request expires {atClock(request.expires_at)}.
                </p>
                {decide.error && (
                    <Alert variant="destructive" aria-live="polite">
                        <CircleAlert />
                        <AlertDescription>{requestErrorText(decide.error)}</AlertDescription>
                    </Alert>
                )}
            </CardContent>
            <CardFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                <Button
                    variant="link"
                    size="sm"
                    className="px-0 text-muted-foreground"
                    disabled={decide.isPending}
                    onClick={async () => {
                        await signOut(session).catch(() => {});
                        queryClient.setQueryData(meKey(session.env), null);
                    }}
                >
                    Use another account
                </Button>
                <div className="flex w-full gap-2 sm:w-auto">
                    <Button
                        variant="outline"
                        className="flex-1 sm:flex-none"
                        disabled={locked}
                        onClick={() => answer(false)}
                    >
                        {decide.isPending && choice === false && <LoaderCircle className="animate-spin" />}
                        Deny
                    </Button>
                    <Button className="flex-1 sm:flex-none" disabled={locked} onClick={() => answer(true)}>
                        {decide.isPending && choice === true && <LoaderCircle className="animate-spin" />}
                        Allow
                    </Button>
                </div>
            </CardFooter>
        </Shell>
    );
}
