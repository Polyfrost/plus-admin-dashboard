import { useEffect, useRef, useState } from "react";
import { ChevronDown, Copy, LoaderCircle, Monitor, Plug, Send, ShieldCheck, SquareTerminal, TriangleAlert, Unplug, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { SupportError, errorText } from "@/lib/support/api";
import { ago, day } from "@/lib/support/format";
import {
    limitsText,
    limitsValid,
    normalizeLimits,
    useOauthGrants,
    useRevokeOauthGrant,
    useUpdateGrantLimits,
    widens,
    type ClientLimits,
    type OauthGrant,
} from "@/lib/support/oauth";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { LimitOptions } from "@/components/support/me/ClientLimits";
import { AdaptiveDialog } from "@/components/support/tools/mobile";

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
        <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-col gap-0.5">
                {heading && (
                    <p className="flex items-center gap-2 text-[13px] font-semibold">
                        <Plug className="size-4" />
                        Connect a client
                    </p>
                )}
                <p className="text-xs text-muted-foreground">
                    Work from Claude Code, Claude Desktop or another MCP client. It signs in with your staff account, like
                    the panel.
                </p>
            </div>
            <CopyField id="mcp-server" label="Server" value={server} />
            <CopyField id="mcp-claude-code" label="Claude Code" value={command} />
            <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                <li className="flex items-start gap-1.5">
                    <ShieldCheck className="mt-0.5 size-3 shrink-0" />
                    Your client gets the tools your roles allow, unless you limit it below. Ones it can't use aren't listed.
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
    const [changing, setChanging] = useState<string | null>(null);

    if (grants.error instanceof SupportError && grants.error.notBuilt) return null;

    return (
        <section aria-labelledby="mcp-connected-label" className="flex flex-col gap-1.5">
            <span id="mcp-connected-label" className="text-sm font-medium">
                Connected clients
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
                    {grants.data.map((grant) =>
                        changing === grant.id ? (
                            <ChangeLimits
                                key={grant.id}
                                grant={grant}
                                onClose={() => setChanging(null)}
                                onDisconnect={() => setTarget(grant)}
                                disconnecting={revoke.isPending && revoke.variables === grant.id}
                            />
                        ) : (
                            <li key={grant.id} className="flex items-center gap-2.5 py-2.5 pr-2 pl-3">
                                <ClientIcon name={grant.client.name} />
                                <div className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate text-[13px] font-medium" title={grant.client.name}>
                                        {grant.client.name}
                                    </span>
                                    <span className="truncate text-xs text-muted-foreground">
                                        Connected {connectedWhen(grant.created_at)} · Used {ago(grant.last_used_at)}
                                    </span>
                                </div>
                                <span className="max-w-[45%] min-w-0 truncate text-right text-xs" title={limitsText(grant.limits)}>
                                    {limitsText(grant.limits)}
                                </span>
                                <Button variant="outline" size="xs" className="shrink-0" onClick={() => setChanging(grant.id)}>
                                    Change
                                </Button>
                            </li>
                        ),
                    )}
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
                        onSuccess: () => {
                            setChanging(null);
                            toast(`${name} disconnected.`);
                        },
                        onError: (error) => toast.error(`Couldn't disconnect ${name}. ${errorText(error)}`),
                    });
                }}
            />
        </section>
    );
}

function connectedWhen(iso: string) {
    const date = new Date(iso);
    if (date.toDateString() === new Date().toDateString()) {
        return `today ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    }
    return day(iso);
}

function ClientIcon({ name }: { name: string }) {
    const Icon = /desktop/i.test(name) ? Monitor : SquareTerminal;
    return <Icon className="size-4 shrink-0" aria-hidden />;
}

function appliedText(name: string, before: ClientLimits | null, after: ClientLimits | null) {
    if (after?.read_only && !before?.read_only && !after.areas) return `${name} can only read now`;
    if (!after) return `${name} can do everything you can again`;
    return `${name} now has: ${limitsText(after)}`;
}

function ChangeLimits({
    grant,
    onClose,
    onDisconnect,
    disconnecting,
}: {
    grant: OauthGrant;
    onClose: () => void;
    onDisconnect: () => void;
    disconnecting: boolean;
}) {
    const update = useUpdateGrantLimits();
    const saved = normalizeLimits(grant.limits);
    const [draft, setDraft] = useState<ClientLimits | null>(saved);
    const [pending, setPending] = useState<ClientLimits | null | undefined>(undefined);
    const name = grant.client.name;
    const confirmed = useRef(saved);
    const target = useRef(saved);
    const busy = useRef(false);
    const queued = useRef<ClientLimits | null | undefined>(undefined);
    const savedKey = JSON.stringify(saved);

    useEffect(() => {
        if (busy.current) return;
        confirmed.current = saved;
        target.current = saved;
    }, [savedKey]);

    const send = async (next: ClientLimits | null) => {
        busy.current = true;
        const before = confirmed.current;
        try {
            await update.mutateAsync({ id: grant.id, limits: next });
            confirmed.current = next;
            if (queued.current === undefined) toast.success(appliedText(name, before, next), { description: "Applied right away." });
        } catch (error) {
            queued.current = undefined;
            target.current = confirmed.current;
            setDraft(confirmed.current);
            setPending(undefined);
            toast.error(`Couldn't change ${name}. ${errorText(error)}`);
        }
        busy.current = false;
        const after = queued.current;
        queued.current = undefined;
        if (after !== undefined) void send(after);
    };

    const save = (next: ClientLimits | null) => {
        setPending(undefined);
        target.current = next;
        if (busy.current) {
            queued.current = next;
            return;
        }
        void send(next);
    };

    const pick = (raw: ClientLimits | null) => {
        setDraft(raw);
        const next = normalizeLimits(raw);
        if (!limitsValid(raw)) {
            setPending(undefined);
            return;
        }
        if (JSON.stringify(next) === JSON.stringify(target.current)) {
            setPending(undefined);
            return;
        }
        if (widens(target.current, next)) {
            setPending(next);
            return;
        }
        setPending(undefined);
        save(next);
    };

    return (
        <li className="flex flex-col">
            <div className="flex items-center gap-2.5 border-b py-2.5 pr-2 pl-3">
                <ClientIcon name={name} />
                <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[13px] font-medium">{name}</span>
                    <span className="truncate text-xs text-muted-foreground">Now: {limitsText(saved)}</span>
                </div>
                {update.isPending && <LoaderCircle className="size-4 animate-spin text-muted-foreground" />}
                <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={onClose}>
                    <X />
                </Button>
            </div>
            <div className="p-3">
                <LimitOptions value={draft} onChange={pick} name={`limits-${grant.id}`} columns={3} />
            </div>
            {pending !== undefined && (
                <div className="px-3 pb-3">
                    <Alert className="border-amber-500/40 bg-amber-500/5">
                        <TriangleAlert className="text-amber-600 dark:text-amber-400" />
                        <AlertTitle>{pending === null ? `Give ${name} everything you can do?` : `Let ${name} do more?`}</AlertTitle>
                        <AlertDescription>
                            {pending === null
                                ? "It gets every tool your roles allow, including ones that change things. Admins get an alert when a client goes back to full access."
                                : `It gets: ${limitsText(pending)}.`}
                        </AlertDescription>
                        <div className="col-start-2 mt-2 flex gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={update.isPending}
                                onClick={() => {
                                    setDraft(target.current);
                                    setPending(undefined);
                                }}
                            >
                                Cancel
                            </Button>
                            <Button size="sm" onClick={() => save(pending)}>
                                Confirm
                            </Button>
                        </div>
                    </Alert>
                </div>
            )}
            <div className="flex items-center gap-2 px-3 pb-3 text-xs text-muted-foreground">
                <span className="grow">Narrowing applies as soon as you pick it. Widening asks first.</span>
                <Button
                    variant="ghost"
                    size="xs"
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                    disabled={disconnecting}
                    onClick={onDisconnect}
                >
                    {disconnecting ? <LoaderCircle className="animate-spin" /> : <Unplug />}
                    Disconnect
                </Button>
            </div>
        </li>
    );
}

export function ConnectClientDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    return (
        <AdaptiveDialog open={open} onOpenChange={onOpenChange} width={520} autoFocus={false} title="Connect a client">
            {open && <ConnectClientBody heading={false} />}
        </AdaptiveDialog>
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
