import { useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Power, VenetianMask } from "lucide-react";
import { toast } from "sonner";
import { adminRequest } from "@/lib/store-api";
import { useRequiredMe, useSession } from "@/lib/session";
import { has, Perm } from "@/lib/permissions";
import { errorMessage } from "@/lib/cosmetics-api";
import { playerLabel, type PlayerRef } from "@/lib/players-api";
import { ErrorBanner, PlayerLink } from "@/components/store/shared";
import { friendlyError } from "@/components/store/kit";
import { PlayerAvatar, Tag } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type ImpersonationMode = "read_only" | "full";

export const MODE_LABELS: Record<ImpersonationMode, string> = {
    read_only: "Read only",
    full: "Allow changes",
};

export function ModeBadge({ mode }: { mode: ImpersonationMode }) {
    return (
        <Tag tone={mode === "full" ? "amber" : "violet"} square>
            {MODE_LABELS[mode] ?? mode}
        </Tag>
    );
}

export function SignInStateBadge({ label, active }: { label: string; active?: boolean }) {
    return (
        <Tag tone={active ? "violet" : "gray"} square dot={active}>
            {label}
        </Tag>
    );
}

export interface Impersonation {
    id: string;
    staff: PlayerRef | null;
    target: PlayerRef | null;
    mode: ImpersonationMode;
    reason: string;
    full_reason: string | null;
    via: "panel" | "mcp";
    started_at: string;
    expires_at: string;
    ended_at: string | null;
    ended_by: PlayerRef | null;
    active: boolean;
}

export interface IssuedToken {
    token: string;
    expires_at: string;
    impersonation_id: string;
    mode: ImpersonationMode;
}

const KEY = "impersonations";

export const timeOnly = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const tokenKey = (env: string, uuid: string) => [KEY, env, "token", uuid];

export function rememberToken(queryClient: QueryClient, env: string, uuid: string, issued: IssuedToken) {
    queryClient.setQueryData(tokenKey(env, uuid), issued);
    void queryClient.invalidateQueries({ queryKey: [KEY, env, "active"] });
}

export function useActiveImpersonations(enabled = true) {
    const session = useSession();
    return useQuery({
        queryKey: [KEY, session.env, "active"],
        queryFn: () => adminRequest(session, "GET", "/v1/admin/impersonations?active=true") as Promise<Impersonation[]>,
        enabled,
        refetchInterval: 60_000,
        retry: false,
        select: (rows) => rows.filter((row) => row.active && new Date(row.expires_at).getTime() > Date.now()),
    });
}

export function useEndImpersonation() {
    const session = useSession();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: ({ id }: { id: string; name: string; staff?: string }) => adminRequest(session, "DELETE", `/v1/admin/impersonations/${id}`),
        onSuccess: (_, { name, staff }) =>
            toast.success(staff ? `${staff} is no longer signed in as ${name}` : `You're no longer signed in as ${name}`, {
                description: "The token stopped working and its connections closed. The end time is in the access log.",
            }),
        onError: (error) => toast.error("Couldn't end the sign-in", { description: errorMessage(error) }),
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: [KEY] });
            void queryClient.invalidateQueries({ queryKey: ["staff-access"] });
            void queryClient.invalidateQueries({ queryKey: ["audit"] });
        },
    });
}

export function EndNowButton({ id, name, staff }: { id: string; name: string; staff?: string }) {
    const end = useEndImpersonation();
    return (
        <Button variant="outline" size="xs" onClick={() => end.mutate({ id, name, staff })} disabled={end.isPending}>
            <Power />
            End now
        </Button>
    );
}

export function ActiveImpersonations() {
    const me = useRequiredMe();
    const active = useActiveImpersonations();
    if (active.error) return <ErrorBanner error={friendlyError(active.error, "active sign-ins")} />;
    if (!active.data?.length) return null;

    return (
        <Card className="gap-2 pb-2">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                    <VenetianMask className="size-4" />
                    Active sign-ins
                </CardTitle>
                <CardAction className="text-xs text-muted-foreground">Every admin's. Each ends after one hour.</CardAction>
            </CardHeader>
            <CardContent className="px-0">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b text-left text-xs text-muted-foreground">
                                {["Staff", "Player", "Mode", "Reason", "Started", "Ends", ""].map((head, index) => (
                                    <th key={index} className="px-4 py-2 font-medium first:pl-6 last:pr-6">
                                        {head}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {active.data.map((row) => (
                                <tr key={row.id} className="border-b last:border-b-0">
                                    <td className="py-2 pr-4 pl-6">
                                        <Person player={row.staff} />
                                    </td>
                                    <td className="px-4 py-2">
                                        <Person player={row.target} link />
                                    </td>
                                    <td className="px-4 py-2">
                                        <ModeBadge mode={row.mode} />
                                    </td>
                                    <td className="max-w-[420px] truncate px-4 py-2" title={row.reason}>
                                        {row.reason}
                                    </td>
                                    <td className="px-4 py-2 whitespace-nowrap">
                                        {timeOnly(row.started_at)} · {row.via === "mcp" ? "MCP" : "Panel"}
                                    </td>
                                    <td className="px-4 py-2 whitespace-nowrap">{timeOnly(row.expires_at)}</td>
                                    <td className="py-2 pr-6 pl-4 text-right">
                                        <EndNowButton
                                            id={row.id}
                                            name={playerLabel(row.target)}
                                            staff={row.staff?.uuid === me.id ? undefined : playerLabel(row.staff)}
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </CardContent>
        </Card>
    );
}

function Person({ player, link }: { player: PlayerRef | null; link?: boolean }) {
    return (
        <span className="inline-flex min-w-0 items-center gap-2">
            <PlayerAvatar name={player?.username} uuid={player?.uuid} />
            {link ? <PlayerLink player={player} /> : <span className="truncate">{playerLabel(player)}</span>}
        </span>
    );
}

export function MyImpersonationBanner() {
    const me = useRequiredMe();
    const admin = has(me.permissions, Perm.ADMINISTRATOR);
    const active = useActiveImpersonations(admin);
    if (!admin) return null;
    const mine = (active.data ?? []).filter((row) => row.staff?.uuid === me.id);
    if (!mine.length) return null;

    return (
        <div className="flex flex-col border-b bg-[color-mix(in_oklab,var(--color-violet-500)_12%,var(--background))]" role="status">
            {mine.map((row) => (
                <div key={row.id} className="flex items-center gap-2 px-4 py-2 text-sm">
                    <VenetianMask className="size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 grow">
                        Signed in as <b className="font-semibold">{playerLabel(row.target)}</b> · {MODE_LABELS[row.mode]} · ends{" "}
                        {timeOnly(row.expires_at)}
                    </span>
                    <EndNowButton id={row.id} name={playerLabel(row.target)} />
                </div>
            ))}
        </div>
    );
}

export function ImpersonationTokenCard({ player }: { player: PlayerRef }) {
    const session = useSession();
    const [copied, setCopied] = useState(false);
    const token = useQuery<IssuedToken | null>({
        queryKey: tokenKey(session.env, player.uuid),
        queryFn: () => null,
        enabled: false,
        staleTime: Infinity,
        gcTime: 60 * 60_000,
    });
    const issued = token.data;
    const active = useActiveImpersonations(!!issued);
    if (!issued || new Date(issued.expires_at).getTime() <= Date.now()) return null;
    const listed = active.data?.some((row) => row.id === issued.impersonation_id);
    if (!listed && active.dataUpdatedAt >= token.dataUpdatedAt) return null;
    const name = playerLabel(player);

    return (
        <Card className="gap-3">
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <KeyRound className="size-4" />
                    {name}'s token
                </CardTitle>
                <CardAction>
                    <ModeBadge mode={issued.mode} />
                </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
                <div className="flex items-center gap-1 rounded-md border bg-input/30 py-1 pr-1 pl-3">
                    <code className="min-w-0 grow truncate font-mono text-xs select-all">{issued.token}</code>
                    <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Copy token"
                        onClick={() => {
                            void navigator.clipboard?.writeText(issued.token).then(() => setCopied(true));
                        }}
                    >
                        {copied ? <Check /> : <Copy />}
                    </Button>
                </div>
                <CardDescription className="text-xs">
                    Works until {timeOnly(issued.expires_at)}, or until you press End now. {name}'s friends don't see them online.
                </CardDescription>
            </CardContent>
        </Card>
    );
}
