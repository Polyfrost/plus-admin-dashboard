import { useId, useState, type ReactNode } from "react";
import { useMutation, useQuery, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Check, MessagesSquare, Search, UserMinus, UserPlus, UserSearch, X } from "lucide-react";
import { adminRequest } from "@/lib/store-api";
import type { Session } from "@/lib/session";
import { Badge, ErrorBanner } from "@/components/store/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Confirm,
    IconAction,
    MoreButton,
    toUuid,
    useChatMutation,
    useCursorList,
    useNames,
} from "@/components/chat/shared";

interface Friend {
    player: string;
    kind: string;
    since: string;
    online: boolean;
    status: unknown;
}

interface FriendRequest {
    id: number;
    player: string;
    created_at: string;
}

interface Blocked {
    player: string;
    since: string;
}

interface Props {
    player: Session;
    base: QueryKey;
}

/* ---------- Pieces ---------- */

function PlayerList({
    children,
    pending,
    empty,
    emptyText = "Nobody here.",
}: {
    children: ReactNode;
    pending: boolean;
    empty: boolean;
    emptyText?: string;
}) {
    if (pending) {
        return (
            <div role="status" className="flex flex-col gap-1.5">
                <span className="sr-only">Loading…</span>
                {[0, 1, 2].map((index) => (
                    <Skeleton key={index} className="h-11 rounded-lg" />
                ))}
            </div>
        );
    }
    if (empty) {
        return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{emptyText}</p>;
    }
    return <ul className="flex flex-col divide-y rounded-xl border bg-card">{children}</ul>;
}

/** One labelled text box and a submit button, for "do X to this player". */
function PlayerForm({
    label,
    action,
    icon,
    pending,
    onSubmit,
    variant = "default",
}: {
    label: string;
    action: string;
    icon: ReactNode;
    pending: boolean;
    onSubmit: (value: string, clear: () => void) => void;
    variant?: "default" | "outline";
}) {
    const [value, setValue] = useState("");
    const id = useId();
    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                if (value.trim()) onSubmit(value, () => setValue(""));
            }}
            className="flex flex-col gap-1.5"
        >
            <label htmlFor={id} className="text-sm font-medium">
                {label}
            </label>
            <div className="flex gap-2">
                <Input
                    id={id}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="Username or UUID"
                    className="max-w-xs"
                />
                <Button type="submit" variant={variant} disabled={!value.trim() || pending}>
                    {icon}
                    {action}
                </Button>
            </div>
        </form>
    );
}

const day = (iso: string) => new Date(iso).toLocaleDateString();

/* ---------- Friends ---------- */

export function Friends({ player, base, onOpen }: Props & { onOpen: () => void }) {
    const friends = useCursorList<Friend>(player, base, "/v1/social/friends");
    const items = friends.data?.pages.flatMap((page) => page.items) ?? [];
    const name = useNames(player, base, items.map((friend) => friend.player));
    const [search, setSearch] = useState("");
    const [confirm, setConfirm] = useState<{ action: "unfriend" | "block"; uuid: string } | null>(null);
    const searchId = useId();
    const needle = search.trim().toLowerCase();
    const shown = needle ? items.filter((friend) => name(friend.player).toLowerCase().includes(needle)) : items;

    const unfriend = useChatMutation(base, (uuid: string) =>
        adminRequest(player, "DELETE", `/social/friends/${uuid}`).then(() => toast.success("Friend removed")),
    );
    const block = useChatMutation(base, (uuid: string) =>
        adminRequest(player, "POST", `/social/blocked/${uuid}`).then(() => toast.success("Player blocked")),
    );
    const dm = useChatMutation(base, async (uuid: string) => {
        await adminRequest(player, "POST", `/groups/dm/${uuid}`);
        onOpen();
    });

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={searchId} className="sr-only">
                    Search friends
                </label>
                <InputGroup className="max-w-xs">
                    <InputGroupAddon>
                        <Search />
                    </InputGroupAddon>
                    <InputGroupInput
                        id={searchId}
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search loaded friends"
                    />
                </InputGroup>
                <RelationshipLookup player={player} />
            </div>
            <ErrorBanner error={friends.error ?? unfriend.error ?? block.error ?? dm.error} />
            <PlayerList
                pending={friends.isPending}
                empty={!shown.length}
                emptyText={needle ? "No loaded friend matches." : "No friends yet."}
            >
                {shown.map((friend) => (
                    <li key={friend.player} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                        <span className="min-w-0 flex-1 truncate font-medium">{name(friend.player)}</span>
                        {friend.online && <Badge tone="green">Online</Badge>}
                        {friend.kind !== "friend" && <Badge tone="blue">{friend.kind.replaceAll("_", " ")}</Badge>}
                        <span className="hidden text-xs text-muted-foreground sm:inline">since {day(friend.since)}</span>
                        <span className="flex">
                            <IconAction label={`Message ${name(friend.player)}`} onClick={() => dm.mutate(friend.player)}>
                                <MessagesSquare />
                            </IconAction>
                            <IconAction
                                label={`Unfriend ${name(friend.player)}`}
                                danger
                                onClick={() => setConfirm({ action: "unfriend", uuid: friend.player })}
                            >
                                <UserMinus />
                            </IconAction>
                            <IconAction
                                label={`Block ${name(friend.player)}`}
                                danger
                                onClick={() => setConfirm({ action: "block", uuid: friend.player })}
                            >
                                <Ban />
                            </IconAction>
                        </span>
                    </li>
                ))}
            </PlayerList>
            <MoreButton list={friends} />
            <Confirm
                open={confirm !== null}
                onCancel={() => setConfirm(null)}
                onConfirm={() => {
                    if (confirm?.action === "unfriend") unfriend.mutate(confirm.uuid);
                    if (confirm?.action === "block") block.mutate(confirm.uuid);
                    setConfirm(null);
                }}
                title={confirm ? `${confirm.action === "block" ? "Block" : "Unfriend"} ${name(confirm.uuid)}?` : ""}
                description={
                    confirm?.action === "block"
                        ? "Ends the friendship and cancels pending requests. They can't message, friend or invite this account."
                        : "Ends the friendship. Either side can send a new request later."
                }
                action={confirm?.action === "block" ? "Block" : "Unfriend"}
            />
        </div>
    );
}

function RelationshipLookup({ player }: { player: Session }) {
    const [lookup, setLookup] = useState("");
    const id = useId();
    const relationship = useMutation({
        mutationFn: async () => {
            const uuid = await toUuid(player, lookup);
            const result = (await adminRequest(player, "GET", `/v1/social/relationship/${uuid}`)) as {
                relationship: string;
                request_id: number | null;
            };
            return { uuid, ...result };
        },
    });

    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="ml-auto">
                    <UserSearch />
                    Check relationship
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        relationship.mutate();
                    }}
                    className="flex flex-col gap-2"
                >
                    <label htmlFor={id} className="text-sm font-medium">
                        Player
                    </label>
                    <div className="flex gap-2">
                        <Input
                            id={id}
                            value={lookup}
                            onChange={(e) => setLookup(e.target.value)}
                            placeholder="Username or UUID"
                            required
                        />
                        <Button type="submit" disabled={relationship.isPending}>
                            Check
                        </Button>
                    </div>
                    <div aria-live="polite" className="text-sm">
                        {relationship.data && (
                            <>
                                <span className="font-medium capitalize">
                                    {relationship.data.relationship.replaceAll("_", " ")}
                                </span>
                                <span className="block font-mono text-xs text-muted-foreground">{relationship.data.uuid}</span>
                            </>
                        )}
                    </div>
                    <ErrorBanner error={relationship.error} />
                </form>
            </PopoverContent>
        </Popover>
    );
}

/* ---------- Requests ---------- */

export function RequestCount({ player, base }: Props) {
    const counts = useQuery({
        queryKey: [...base, "request-counts"],
        queryFn: () =>
            adminRequest(player, "GET", "/v1/social/requests/counts") as Promise<{ incoming: number; outgoing: number }>,
        enabled: true,
    });
    return counts.data?.incoming ? (
        <Badge tone="amber">
            {counts.data.incoming}
            <span className="sr-only"> incoming</span>
        </Badge>
    ) : null;
}

export function Requests({ player, base }: Props) {
    const incoming = useCursorList<FriendRequest>(player, base, "/v1/social/requests/incoming");
    const outgoing = useCursorList<FriendRequest>(player, base, "/v1/social/requests/outgoing");
    const inItems = incoming.data?.pages.flatMap((page) => page.items) ?? [];
    const outItems = outgoing.data?.pages.flatMap((page) => page.items) ?? [];
    const name = useNames(player, base, [...inItems, ...outItems].map((request) => request.player));

    const sendRequest = useChatMutation(base, async (input: string) => {
        await adminRequest(player, "POST", `/social/requests/${await toUuid(player, input)}`);
        toast.success("Friend request sent");
    });
    const act = useChatMutation(base, ({ id, action }: { id: number; action: "accept" | "decline" | "cancel" }) =>
        (action === "cancel"
            ? adminRequest(player, "DELETE", `/social/requests/${id}`)
            : adminRequest(player, "POST", `/social/requests/${id}/${action}`)
        ).then(() => action === "accept" && toast.success("Request accepted")),
    );

    return (
        <div className="flex flex-col gap-4">
            <PlayerForm
                label="Send a friend request"
                action="Send"
                icon={<UserPlus />}
                pending={sendRequest.isPending}
                onSubmit={(value, clear) => sendRequest.mutate(value, { onSuccess: clear })}
            />
            <p className="-mt-2 text-xs text-muted-foreground">
                Sending one to a player who already asked accepts theirs.
            </p>
            <ErrorBanner error={incoming.error ?? outgoing.error ?? sendRequest.error ?? act.error} />
            <div className="grid gap-6 md:grid-cols-2">
                <section aria-labelledby="incoming-heading" className="flex flex-col gap-2">
                    <h3 id="incoming-heading" className="text-sm font-semibold">
                        Incoming
                    </h3>
                    <PlayerList pending={incoming.isPending} empty={!inItems.length} emptyText="No incoming requests.">
                        {inItems.map((request) => (
                            <li key={request.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                                <span className="min-w-0 flex-1 truncate font-medium">{name(request.player)}</span>
                                <span className="text-xs text-muted-foreground">{day(request.created_at)}</span>
                                <IconAction
                                    label={`Accept ${name(request.player)}`}
                                    onClick={() => act.mutate({ id: request.id, action: "accept" })}
                                >
                                    <Check />
                                </IconAction>
                                <IconAction
                                    label={`Decline ${name(request.player)}`}
                                    danger
                                    onClick={() => act.mutate({ id: request.id, action: "decline" })}
                                >
                                    <X />
                                </IconAction>
                            </li>
                        ))}
                    </PlayerList>
                    <MoreButton list={incoming} />
                </section>
                <section aria-labelledby="outgoing-heading" className="flex flex-col gap-2">
                    <h3 id="outgoing-heading" className="text-sm font-semibold">
                        Outgoing
                    </h3>
                    <PlayerList pending={outgoing.isPending} empty={!outItems.length} emptyText="No outgoing requests.">
                        {outItems.map((request) => (
                            <li key={request.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                                <span className="min-w-0 flex-1 truncate font-medium">{name(request.player)}</span>
                                <span className="text-xs text-muted-foreground">{day(request.created_at)}</span>
                                <IconAction
                                    label={`Cancel request to ${name(request.player)}`}
                                    danger
                                    onClick={() => act.mutate({ id: request.id, action: "cancel" })}
                                >
                                    <X />
                                </IconAction>
                            </li>
                        ))}
                    </PlayerList>
                    <MoreButton list={outgoing} />
                </section>
            </div>
        </div>
    );
}

/* ---------- Blocked ---------- */

export function BlockedList({ player, base }: Props) {
    const blocked = useCursorList<Blocked>(player, base, "/v1/social/blocked");
    const items = blocked.data?.pages.flatMap((page) => page.items) ?? [];
    const name = useNames(player, base, items.map((entry) => entry.player));
    const [pending, setPending] = useState<{ who: string; clear: () => void } | null>(null);

    const block = useChatMutation(base, async (input: string) => {
        await adminRequest(player, "POST", `/social/blocked/${await toUuid(player, input)}`);
        toast.success("Player blocked");
    });
    const unblock = useChatMutation(base, (uuid: string) =>
        adminRequest(player, "DELETE", `/social/blocked/${uuid}`).then(() => toast.success("Player unblocked")),
    );

    return (
        <div className="flex flex-col gap-4">
            <PlayerForm
                label="Block a player"
                action="Block"
                icon={<Ban />}
                variant="outline"
                pending={block.isPending}
                onSubmit={(who, clear) => setPending({ who, clear })}
            />
            <p className="-mt-2 text-xs text-muted-foreground">
                Blocked players can't message, friend or invite this account. Blocking ends any friendship.
            </p>
            <ErrorBanner error={blocked.error ?? block.error ?? unblock.error} />
            <PlayerList pending={blocked.isPending} empty={!items.length} emptyText="Nobody is blocked.">
                {items.map((entry) => (
                    <li key={entry.player} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                        <span className="min-w-0 flex-1 truncate font-medium">{name(entry.player)}</span>
                        <span className="text-xs text-muted-foreground">since {day(entry.since)}</span>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => unblock.mutate(entry.player)}
                            aria-label={`Unblock ${name(entry.player)}`}
                        >
                            Unblock
                        </Button>
                    </li>
                ))}
            </PlayerList>
            <MoreButton list={blocked} />
            <Confirm
                open={pending !== null}
                onCancel={() => setPending(null)}
                onConfirm={() => {
                    if (pending) block.mutate(pending.who, { onSuccess: pending.clear });
                    setPending(null);
                }}
                title={`Block ${pending?.who.trim() ?? ""}?`}
                description="Ends any friendship and cancels pending requests."
                action="Block"
            />
        </div>
    );
}
