import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, CircleCheck, ExternalLink, Globe, LoaderCircle, Monitor, TriangleAlert } from "lucide-react";
import { ENV_OPTIONS, meKey, signOut, useRequiredMe, useSession } from "@/lib/session";
import { SupportError } from "@/lib/support/api";
import { atClock } from "@/lib/support/format";
import { toHex } from "@/lib/permissions";
import { adaptColor } from "@/lib/theme";
import {
    GONE_TEXT,
    limitsValid,
    normalizeLimits,
    requestErrorText,
    useDecideOauthRequest,
    useOauthRequest,
    type ClientLimits,
    type OauthRequest,
} from "@/lib/support/oauth";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PlayerAvatar } from "@/components/support/shared";
import { LimitOptions } from "@/components/support/me/ClientLimits";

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
    const [limits, setLimits] = useState<ClientLimits | null>(null);
    const name = request.client.name;
    const gone = decide.error instanceof SupportError && decide.error.status === 410;
    const locked = decide.isPending || gone;
    const envLabel = ENV_OPTIONS.find((option) => option.value === session.env)?.label ?? session.env;
    const role = [...me.roles].sort((a, b) => b.position - a.position)[0];
    const myName = me.username ?? me.id;

    function answer(allow: boolean) {
        setChoice(allow);
        decide.mutate(
            { id: request.id, allow, limits: allow ? normalizeLimits(limits) : undefined },
            {
                onSuccess: ({ redirect_to }) => {
                    onDone({ allowed: allow, name });
                    window.location.assign(redirect_to);
                },
            },
        );
    }

    return (
        <main className="flex min-h-svh items-center justify-center bg-background p-6">
            <Card className="w-full max-w-[520px] gap-[18px] p-6">
                <div className="flex items-center gap-2.5">
                    <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
                        P+
                    </span>
                    <b className="text-sm">Poly+ Admin</b>
                </div>
                <div className="flex flex-col gap-1.5">
                    <h1 className="text-xl leading-7 font-semibold tracking-[-0.02em] break-words">{name} wants to use your staff account</h1>
                    <p className="text-sm text-muted-foreground">It signs in as you, like the panel does.</p>
                </div>
                <div className="flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5">
                    <PlayerAvatar name={myName} size="md" className="rounded-md" />
                    <div className="flex min-w-0 grow flex-col">
                        <span className="truncate text-sm font-medium">{myName}</span>
                        <span className="truncate text-xs" style={role?.color != null ? { color: adaptColor(toHex(role.color)) } : undefined}>
                            {role ? `${role.name} · ${envLabel}` : envLabel}
                        </span>
                    </div>
                    <Button
                        variant="link"
                        size="xs"
                        className="px-0"
                        disabled={decide.isPending}
                        onClick={async () => {
                            await signOut(session).catch(() => {});
                            queryClient.setQueryData(meKey(session.env), null);
                        }}
                    >
                        Not you?
                    </Button>
                </div>
                <dl className="flex flex-col gap-2 text-xs">
                    <div className="flex items-start gap-2">
                        {request.local_app ? (
                            <Monitor className="mt-px size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        ) : (
                            <Globe className="mt-px size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        )}
                        <dt className="text-muted-foreground">Sends you back to</dt>
                        <dd className="min-w-0 break-all">
                            {request.local_app
                                ? request.redirect_host
                                    ? `An app on this computer (${request.redirect_host})`
                                    : "An app on this computer"
                                : (request.redirect_host ?? request.redirect_uri)}
                        </dd>
                    </div>
                    {request.client.uri && (
                        <div className="flex items-start gap-2">
                            <ExternalLink className="mt-px size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                            <dt className="text-muted-foreground">App website</dt>
                            <dd className="min-w-0 break-all">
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
                    )}
                </dl>
                {!request.local_app && (
                    <Alert className="border-amber-500/40 text-amber-700 dark:text-amber-400 *:data-[slot=alert-description]:text-current">
                        <TriangleAlert />
                        <AlertDescription>
                            This app runs on a website, not on your computer. If you allow it, {request.redirect_host ?? "that site"} can use
                            your staff account.
                        </AlertDescription>
                    </Alert>
                )}
                <div className="flex flex-col gap-2.5">
                    <span className="font-semibold">What can this client do?</span>
                    <LimitOptions value={limits} onChange={setLimits} name="client-limits" />
                </div>
                {decide.error && (
                    <Alert variant="destructive" aria-live="polite">
                        <CircleAlert />
                        <AlertDescription>{requestErrorText(decide.error)}</AlertDescription>
                    </Alert>
                )}
                <p className="text-xs text-muted-foreground">
                    Only allow this if you just started connecting {name} yourself. This request expires {atClock(request.expires_at)}.
                </p>
                <div className="flex justify-end gap-2">
                    <Button variant="outline" disabled={locked} onClick={() => answer(false)}>
                        {decide.isPending && choice === false && <LoaderCircle className="animate-spin" />}
                        Cancel
                    </Button>
                    <Button disabled={locked || !limitsValid(limits)} onClick={() => answer(true)}>
                        {decide.isPending && choice === true ? <LoaderCircle className="animate-spin" /> : <Check />}
                        Allow
                    </Button>
                </div>
                <span className="text-center text-xs text-muted-foreground">You can change this later under Connect a client in your account menu.</span>
            </Card>
        </main>
    );
}
