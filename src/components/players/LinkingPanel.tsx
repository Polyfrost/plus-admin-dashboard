import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { CircleCheck, ExternalLink, Search } from "lucide-react";
import { useSession } from "@/lib/session";
import { adminRequest } from "@/lib/store-api";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorBanner, Field, inputClass } from "@/components/store/shared";

/** Mirrors the backend's `LinkProvider`. */
const PROVIDERS = ["discord"] as const;
const PROVIDER_LABELS: Record<(typeof PROVIDERS)[number], string> = { discord: "Discord" };

export function LinkingPanel() {
    return (
        <div className="grid items-start gap-6 lg:grid-cols-2">
            <Lookup />
            <StartLink />
        </div>
    );
}

function Lookup() {
    const session = useSession();
    const [provider, setProvider] = useState<string>(PROVIDERS[0]);
    const [id, setId] = useState("");
    const lookup = useMutation({
        mutationFn: () =>
            adminRequest(session, "GET", `/players/by-link/${provider}/${encodeURIComponent(id.trim())}`) as Promise<{
                id: string;
                username: string | null;
            }>,
    });

    return (
        <Card>
            <CardHeader>
                <CardTitle>Verify a link</CardTitle>
                <CardDescription>Find the player who linked an outside account, e.g. from a Discord user id.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        lookup.mutate();
                    }}
                    className="flex flex-wrap items-end gap-3"
                >
                    <Field label="Provider" className="max-w-40">
                        <Select value={provider} onValueChange={setProvider}>
                            <SelectTrigger aria-label="Provider" className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {PROVIDERS.map((p) => (
                                    <SelectItem key={p} value={p}>
                                        {PROVIDER_LABELS[p]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </Field>
                    <Field label="Provider user id">
                        <input
                            value={id}
                            onChange={(event) => setId(event.target.value)}
                            required
                            placeholder="123456789012345678"
                            className={`${inputClass} font-mono`}
                        />
                    </Field>
                    <Button type="submit" disabled={!id.trim() || lookup.isPending}>
                        <Search />
                        {lookup.isPending ? "Looking up…" : "Look up"}
                    </Button>
                </form>
                {lookup.data && (
                    <Alert>
                        <CircleCheck />
                        <AlertTitle>Linked to {lookup.data.username ?? "an unknown username"}</AlertTitle>
                        <AlertDescription className="font-mono text-xs">{lookup.data.id}</AlertDescription>
                    </Alert>
                )}
                {/* The backend answers 404 with "player missing" when nobody linked it. */}
                <ErrorBanner error={lookup.error} />
            </CardContent>
        </Card>
    );
}

function StartLink() {
    const session = useSession();
    const [token, setToken] = useState("");
    const start = useMutation({
        mutationFn: async () => {
            const { url } = (await adminRequest({ env: session.env, bearer: token.trim() }, "POST", "/account/links/discord")) as {
                url: string;
            };
            window.open(url, "_blank", "noopener");
            return url;
        },
    });

    return (
        <Card>
            <CardHeader>
                <CardTitle>Start a Discord link</CardTitle>
                <CardDescription>
                    Uses that player's token, not your session: the link goes to whoever the token belongs to. Opens Discord's consent
                    screen in a new tab and expires after 10 minutes.
                </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        start.mutate();
                    }}
                    className="flex flex-wrap items-end gap-3"
                >
                    <Field label="Player token">
                        <input
                            value={token}
                            onChange={(event) => setToken(event.target.value)}
                            required
                            type="password"
                            autoComplete="off"
                            placeholder="v4.local…"
                            className={`${inputClass} font-mono`}
                        />
                    </Field>
                    <Button type="submit" disabled={!token.trim() || start.isPending}>
                        <ExternalLink />
                        Start linking
                    </Button>
                </form>
                {start.data && (
                    <a href={start.data} target="_blank" rel="noreferrer" className="w-fit text-sm text-primary hover:underline">
                        Popup blocked? Open the Discord link
                    </a>
                )}
                <ErrorBanner error={start.error} />
            </CardContent>
        </Card>
    );
}
