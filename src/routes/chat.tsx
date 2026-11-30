import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { MessagesSquare, Plug, Send, Terminal } from "lucide-react";
import { adminRequest } from "@/lib/store-api";
import { useRequiredMe, useSession, type Session } from "@/lib/session";
import { Page, PageHeader } from "@/components/page";
import { Badge, ErrorBanner } from "@/components/store/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from "@/components/ui/sheet";
import { identityKey, useNames, useSocket, type Identity, type Target } from "@/components/chat/shared";
import { Chats } from "@/components/chat/Conversations";
import { BlockedList, Friends, RequestCount, Requests } from "@/components/chat/Social";

export const Route = createFileRoute("/chat")({
    component: Chat,
});

const DESCRIPTION =
    "Answer Special Chat as a recipient, or read and answer chats as yourself or a player who made you their delegate.";

function Chat() {
    const [loaded, setLoaded] = useState(false);

    if (loaded) return <Loaded />;
    return (
        <Page>
            <PageHeader title="Special Chat" description={DESCRIPTION} />
            <Empty className="border">
                <EmptyHeader>
                    <EmptyMedia variant="icon">
                        <MessagesSquare />
                    </EmptyMedia>
                    <EmptyTitle>Not connected</EmptyTitle>
                    <EmptyDescription>Nothing is fetched and no websocket opens until you connect.</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                    <Button onClick={() => setLoaded(true)} autoFocus>
                        <Plug />
                        Connect
                    </Button>
                </EmptyContent>
            </Empty>
        </Page>
    );
}

function Loaded() {
    const session = useSession();
    const me = useRequiredMe();
    const targets = useQuery({
        queryKey: ["chat-targets", session.env],
        queryFn: () => adminRequest(session, "GET", "/v1/admin/special-chat/targets") as Promise<Target[]>,
        enabled: true,
        // Staff without Use Special Chat just don't get the targets.
        retry: false,
    });
    const delegations = useQuery({
        queryKey: ["chat-delegations", session.env],
        queryFn: () => adminRequest(session, "GET", "/groups/delegations") as Promise<string[]>,
        enabled: true,
    });

    const delegateName = useNames(session, ["chat-delegations", session.env], delegations.data ?? []);

    const self = { identity: { kind: "self", uuid: me.id } as Identity, label: me.username ?? me.id.slice(0, 8) };
    const delegates = (delegations.data ?? []).map((uuid) => ({
        identity: { kind: "delegate", uuid } as Identity,
        label: delegateName(uuid),
    }));
    const specials = (targets.data ?? []).map((target) => ({
        identity: { kind: "target", uuid: target.uuid } as Identity,
        label: target.username ?? target.uuid,
    }));
    const options = [self, ...delegates, ...specials];
    // Special Chat first when there is one: that is what staff come here for.
    const [picked, setPicked] = useState<string>();
    const fallback = specials[0] ?? self;
    const option = options.find((o) => identityKey(o.identity) === picked) ?? fallback;

    const groups = [
        { label: "Special Chat", items: specials },
        { label: "Your account", items: [self] },
        { label: "Delegated to you", items: delegates },
    ].filter((group) => group.items.length);

    return (
        <Page>
            <PageHeader
                title="Special Chat"
                description={DESCRIPTION}
                actions={
                    <div className="flex items-center gap-2">
                        <span id="acting-as" className="text-sm text-muted-foreground">
                            Acting as
                        </span>
                        <Select value={identityKey(option.identity)} onValueChange={setPicked}>
                            <SelectTrigger aria-labelledby="acting-as" className="min-w-48">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent align="end">
                                {groups.map((group) => (
                                    <SelectGroup key={group.label}>
                                        <SelectLabel>{group.label}</SelectLabel>
                                        {group.items.map((o) => (
                                            <SelectItem key={identityKey(o.identity)} value={identityKey(o.identity)}>
                                                {o.label}
                                            </SelectItem>
                                        ))}
                                    </SelectGroup>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                }
            />
            <ErrorBanner error={delegations.error} />
            <AsIdentity key={identityKey(option.identity)} identity={option.identity} />
        </Page>
    );
}

/** Builds the session to call the backend as `identity`. */
function useIdentitySession(identity: Identity) {
    const session = useSession();
    const token = useQuery({
        queryKey: ["chat-token", session.env, identity.uuid],
        queryFn: () =>
            adminRequest(session, "POST", "/v1/admin/special-chat/token", {
                uuid: identity.uuid,
            }) as Promise<{ token: string }>,
        enabled: identity.kind === "target",
        staleTime: Infinity,
        // Renewed well inside its 2h life.
        refetchInterval: 90 * 60_000,
    });

    const player: Session | undefined =
        identity.kind === "self"
            ? { env: session.env }
            : identity.kind === "delegate"
              ? { env: session.env, actAs: identity.uuid }
              : token.data && { env: session.env, bearer: token.data.token };

    return { player, error: token.error };
}

type Tab = "chats" | "friends" | "requests" | "blocked";

const SOCKET_STATE = {
    open: { label: "Live", tone: "green" },
    connecting: { label: "Connecting…", tone: "amber" },
    closed: { label: "Disconnected", tone: "red" },
} as const;

function AsIdentity({ identity }: { identity: Identity }) {
    const queryClient = useQueryClient();
    const { player, error } = useIdentitySession(identity);
    const base: QueryKey = ["chat", player?.env, identityKey(identity)];
    const [tab, setTab] = useState<Tab>("chats");
    // Social routes act as the signed-in account only, never a delegate or target.
    const social = identity.kind === "self";

    const [log, setLog] = useState<string[]>([]);
    const socket = useSocket(player, (packet) => {
        setLog((log) => [`← ${JSON.stringify(packet)}`, ...log].slice(0, 100));
        queryClient.invalidateQueries({ queryKey: base });
    });
    // Catch up on whatever happened while the socket was down.
    useEffect(() => {
        if (socket.state === "open") queryClient.invalidateQueries({ queryKey: base });
    }, [socket.state]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!player) {
        return error ? (
            <ErrorBanner error={error} />
        ) : (
            <div role="status">
                <span className="sr-only">Connecting…</span>
                <Skeleton className="h-[30rem] rounded-xl" />
            </div>
        );
    }

    const status = SOCKET_STATE[socket.state];
    const ctx = { player, identity, base };

    return (
        <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="gap-4">
            <div className="flex flex-wrap items-center gap-2">
                {social ? (
                    <TabsList>
                        <TabsTrigger value="chats">Chats</TabsTrigger>
                        <TabsTrigger value="friends">Friends</TabsTrigger>
                        <TabsTrigger value="requests" className="gap-1.5">
                            Requests
                            <RequestCount player={player} base={base} />
                        </TabsTrigger>
                        <TabsTrigger value="blocked">Blocked</TabsTrigger>
                    </TabsList>
                ) : (
                    <span className="text-sm text-muted-foreground">
                        {identity.kind === "target" ? "Replies are sent as the Special Chat account." : "Chats only, as this player."}
                    </span>
                )}
                <span className="ml-auto flex items-center gap-2">
                    <span role="status" aria-label={`Websocket ${status.label}`}>
                        <Badge tone={status.tone}>{status.label}</Badge>
                    </span>
                    {identity.kind !== "delegate" && (
                        <RawConsole
                            open={socket.state === "open"}
                            log={log}
                            onSend={(data) => {
                                socket.send(data);
                                setLog((log) => [`→ ${data}`, ...log].slice(0, 100));
                            }}
                        />
                    )}
                </span>
            </div>

            <TabsContent value="chats">
                <Chats {...ctx} />
            </TabsContent>
            {social && (
                <>
                    <TabsContent value="friends">
                        <Friends player={player} base={base} onOpen={() => setTab("chats")} />
                    </TabsContent>
                    <TabsContent value="requests">
                        <Requests player={player} base={base} />
                    </TabsContent>
                    <TabsContent value="blocked">
                        <BlockedList player={player} base={base} />
                    </TabsContent>
                </>
            )}
        </Tabs>
    );
}

/** Every packet the server pushes, and a box to send server-bound ones. Tucked in a sheet: it's a debugging aid. */
function RawConsole({ open, log, onSend }: { open: boolean; log: string[]; onSend: (data: string) => void }) {
    const [draft, setDraft] = useState('{"type":"GetActiveCosmetics","players":[]}');
    let valid = true;
    try {
        JSON.parse(draft);
    } catch {
        valid = false;
    }

    return (
        <Sheet>
            <SheetTrigger asChild>
                <Button variant="outline" size="sm">
                    <Terminal />
                    Websocket console
                </Button>
            </SheetTrigger>
            <SheetContent className="data-[side=right]:sm:max-w-xl">
                <SheetHeader>
                    <SheetTitle>Websocket console</SheetTitle>
                    <SheetDescription>
                        Every packet the server pushes to this connection, and a box to send server-bound packets as JSON.
                    </SheetDescription>
                </SheetHeader>
                <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            onSend(draft);
                        }}
                        className="flex gap-2"
                    >
                        <Input
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            aria-label="Packet JSON"
                            aria-invalid={!valid}
                            spellCheck={false}
                            className="font-mono text-xs"
                        />
                        <Button type="submit" disabled={!open || !valid}>
                            <Send />
                            Send
                        </Button>
                    </form>
                    <pre
                        aria-label="Packet log"
                        tabIndex={0}
                        className="min-h-0 flex-1 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs text-muted-foreground"
                    >
                        {log.join("\n") || "Nothing yet."}
                    </pre>
                </div>
            </SheetContent>
        </Sheet>
    );
}
