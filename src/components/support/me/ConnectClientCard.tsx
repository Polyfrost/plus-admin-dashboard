import { useState } from "react";
import { ChevronDown, Copy, LoaderCircle, Plug, Send, ShieldCheck, Unplug } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { SupportError, errorText } from "@/lib/support/api";
import { ago, day } from "@/lib/support/format";
import { useOauthGrants, useRevokeOauthGrant, type OauthGrant } from "@/lib/support/oauth";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

function copy(text: string, what: string) {
    if (!navigator.clipboard) {
        toast.error("This browser won't copy from here. Select the text and copy it.");
        return;
    }
    navigator.clipboard.writeText(text).then(
        () => toast(`${what} copied.`),
        () => toast.error("Couldn't copy. Select the text and copy it."),
    );
}

function CopyField({ label, value, id }: { label: string; value: string; id: string }) {
    return (
        <div className="flex flex-col gap-1.5">
            <span id={`${id}-label`} className="text-sm font-medium">
                {label}
            </span>
            <div className="flex h-7 min-w-0 items-center gap-2 rounded-lg border border-input bg-input/30 pr-1 pl-2.5">
                <code
                    aria-labelledby={`${id}-label`}
                    className="min-w-0 flex-1 truncate font-mono text-[13px] select-all"
                >
                    {value}
                </code>
                <Button variant="ghost" size="icon-xs" aria-label={`Copy ${label}`} onClick={() => copy(value, label)}>
                    <Copy />
                </Button>
            </div>
        </div>
    );
}

export function ConnectClientBody({ heading = true }: { heading?: boolean }) {
    const session = useSession();
    const server = `${session.env.replace(/\/+$/, "")}/mcp`;
    const command = `claude mcp add --transport http polyfrost-support ${server}`;
    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-0.5">
                {heading && (
                    <p className="flex items-center gap-2 text-[13px] font-semibold">
                        <Plug className="size-4" />
                        Connect a client
                    </p>
                )}
                <p className="text-xs text-muted-foreground">
                    Work tickets from Claude Code, Claude Desktop or another MCP client. It signs in with your staff
                    account, like the panel.
                </p>
            </div>
            <CopyField id="mcp-server" label="Server" value={server} />
            <CopyField id="mcp-claude-code" label="Claude Code" value={command} />
            <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                <li className="flex items-start gap-1.5">
                    <ShieldCheck className="mt-0.5 size-3 shrink-0" />
                    Your client gets the tools your roles allow. Ones you can't use aren't listed.
                </li>
                <li className="flex items-start gap-1.5">
                    <Send className="mt-0.5 size-3 shrink-0" />
                    Replies from a client go to the player right away, like replies from the panel. Notes, whispers and
                    status changes apply at once too.
                </li>
            </ul>
            <ConnectedClients />
        </div>
    );
}

function ConnectedClients() {
    const grants = useOauthGrants();
    const revoke = useRevokeOauthGrant();
    const [target, setTarget] = useState<OauthGrant | null>(null);

    if (grants.error instanceof SupportError && grants.error.notBuilt) return null;

    return (
        <section aria-labelledby="mcp-connected-label" className="flex flex-col gap-1.5">
            <span id="mcp-connected-label" className="text-sm font-medium">
                Connected
            </span>
            <span className="text-xs text-muted-foreground">
                A client stays signed in while you use it. After 30 days without use, it's disconnected.
            </span>
            {grants.isPending ? (
                <Skeleton className="h-11 w-full rounded-lg" />
            ) : grants.error ? (
                <p className="text-xs text-destructive">Couldn't load your clients. {errorText(grants.error)}</p>
            ) : grants.data.length === 0 ? (
                <p className="text-xs text-muted-foreground">No clients yet. Once you allow one, it shows up here.</p>
            ) : (
                <ul className="flex flex-col divide-y rounded-lg border">
                    {grants.data.map((grant) => {
                        const busy = revoke.isPending && revoke.variables === grant.id;
                        return (
                            <li key={grant.id} className="flex items-center gap-2 py-2 pr-1.5 pl-2.5">
                                <div className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate text-[13px] font-medium" title={grant.client.name}>
                                        {grant.client.name}
                                    </span>
                                    <span className="truncate text-xs text-muted-foreground">
                                        Connected {day(grant.created_at)} · Used {ago(grant.last_used_at)}
                                    </span>
                                </div>
                                <Button
                                    variant="ghost"
                                    size="xs"
                                    className="shrink-0 text-muted-foreground hover:text-destructive"
                                    disabled={busy}
                                    aria-label={`Disconnect ${grant.client.name}`}
                                    onClick={() => setTarget(grant)}
                                >
                                    {busy ? <LoaderCircle className="animate-spin" /> : <Unplug />}
                                    Disconnect
                                </Button>
                            </li>
                        );
                    })}
                </ul>
            )}
            <ConfirmDialog
                open={target !== null}
                onCancel={() => setTarget(null)}
                title={`Disconnect ${target?.client.name ?? "this client"}?`}
                description="It's signed out right away and can't act as you anymore. To use it again, connect it again."
                action="Disconnect"
                onConfirm={() => {
                    if (!target) return;
                    const name = target.client.name;
                    setTarget(null);
                    revoke.mutate(target.id, {
                        onSuccess: () => toast(`${name} disconnected.`),
                        onError: (error) => toast.error(`Couldn't disconnect ${name}. ${errorText(error)}`),
                    });
                }}
            />
        </section>
    );
}

export function ConnectClientCard({ collapsible = false }: { collapsible?: boolean }) {
    const [open, setOpen] = useState(!collapsible);
    if (!collapsible) return <ConnectClientBody />;
    return (
        <div className={cn("flex flex-col", open ? "gap-0.5" : "gap-3")}>
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((value) => !value)}
                className={cn(
                    "flex items-center gap-2 rounded-md text-left text-[13px] outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                    open ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
            >
                <Plug className="size-4 shrink-0" />
                <span className="flex-1">Connect a client</span>
                <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
            </button>
            {open && <ConnectClientBody heading={false} />}
        </div>
    );
}
