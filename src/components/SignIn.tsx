import { useId, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, KeyRound, LoaderCircle } from "lucide-react";
import { ENV_OPTIONS, apiFetch, meKey, setEnv, useSession } from "@/lib/session";
import { startMicrosoftSignIn } from "@/lib/microsoft";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

export function SignIn({ error: initialError }: { error: string | null }) {
    const { env } = useSession();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(initialError);
    const envId = useId();

    return (
        <main className="flex min-h-screen items-center justify-center bg-background p-6">
            <Card className="w-full max-w-sm">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                        <KeyRound className="size-5 text-primary" aria-hidden />
                        <h1>Plus Admin</h1>
                    </CardTitle>
                    <CardDescription>
                        Use the Microsoft account that owns your Minecraft
                        account. Only players with a role can sign in.
                    </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor={envId}>Environment</Label>
                        <Select value={env} onValueChange={setEnv}>
                            <SelectTrigger id={envId} className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {ENV_OPTIONS.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                        {option.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {error && (
                        <Alert variant="destructive" aria-live="polite">
                            <CircleAlert />
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}

                    <Button
                        type="button"
                        size="lg"
                        disabled={busy}
                        onClick={() => {
                            setBusy(true);
                            setError(null);
                            startMicrosoftSignIn(env).catch((failure: Error) => {
                                setBusy(false);
                                setError(failure.message);
                            });
                        }}
                    >
                        {busy && <LoaderCircle className="animate-spin" />}
                        Sign in with Microsoft
                    </Button>
                </CardContent>

                {new URL(env).hostname === "localhost" && (
                    <CardFooter>
                        <DevSignIn env={env} onError={setError} />
                    </CardFooter>
                )}
            </Card>
        </main>
    );
}

/** Debug backends only: sign in as any player without Microsoft. */
function DevSignIn({ env, onError }: { env: string; onError: (error: string) => void }) {
    const queryClient = useQueryClient();
    const [player, setPlayer] = useState("");
    const playerId = useId();

    async function onSubmit(event: FormEvent) {
        event.preventDefault();
        const response = await apiFetch({ env }, "/v1/dashboard/dev-login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ player: player.trim() }),
        }).catch(() => null);

        if (!response?.ok) {
            onError(
                response
                    ? (await response.text()) || `Dev sign-in failed (${response.status})`
                    : `Could not reach ${env}.`,
            );
            return;
        }
        await queryClient.invalidateQueries({ queryKey: meKey(env) });
    }

    return (
        <form onSubmit={onSubmit} className="flex w-full flex-col gap-2">
            <Label htmlFor={playerId}>Dev sign-in (debug backend)</Label>
            <div className="flex gap-2">
                <Input
                    id={playerId}
                    value={player}
                    onChange={(event) => setPlayer(event.target.value)}
                    placeholder="Player UUID"
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono"
                />
                <Button type="submit" variant="outline" disabled={!player.trim()}>
                    Sign in
                </Button>
            </div>
        </form>
    );
}
