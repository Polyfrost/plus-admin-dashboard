import { useState, type ReactNode } from "react";
import { Crown, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
    adminPlayerPath,
    formatTime,
    playerLabel,
    resolvePlayer,
    usePlayerPage,
    usePlayerResource,
    usePlayerSend,
    type Block as BlockedPlayer,
    type FriendRequest,
    type GroupMembership,
    type LinkedAccount,
    type PlayerRef,
    type PlayerSocial,
    type PlayerSummary,
} from "@/lib/players-api";
import { useAdminMutation, type AdminCall } from "@/lib/store-api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge, Block, ErrorBanner, Fact, Field, IconAction, Muted, Pager, PlayerLink, Table, inputClass } from "@/components/store/shared";
import { FormDialog, errorMessage } from "@/components/store/kit";

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

/** A call waiting for confirmation, a DELETE unless `method` says otherwise. */
interface Pending {
    method?: "PUT";
    title: string;
    description: string;
    action: string;
    path: string;
}

/** Asks before removing; `null` hides the control for players without the permission. */
type Ask = ((pending: Pending) => void) | null;

function Remove({ ask, label, pending }: { ask: Ask; label: string; pending: Pending }) {
    if (!ask) return null;
    return (
        <td className="text-right">
            <IconAction label={label} danger onClick={() => ask(pending)}>
                <Trash2 />
            </IconAction>
        </td>
    );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
    return (
        <div>
            <Button size="sm" variant="outline" onClick={onClick}>
                <Plus />
                {label}
            </Button>
        </div>
    );
}

/** A button that asks for another player, then runs `call` with their UUID. */
function PickPlayer({
    label,
    title,
    description,
    call,
    trigger,
}: {
    label: string;
    title: string;
    description: string;
    call: (other: string) => AdminCall;
    trigger?: (open: () => void) => ReactNode;
}) {
    const send = usePlayerSend();
    const [open, setOpen] = useState(false);
    const [input, setInput] = useState("");
    const save = useAdminMutation<string>(async (value) => call(await resolvePlayer(send, value)), ["players"]);
    const show = () => {
        save.reset();
        setInput("");
        setOpen(true);
    };

    return (
        <>
            {trigger ? trigger(show) : <AddButton label={label} onClick={show} />}
            <FormDialog
                open={open}
                onOpenChange={setOpen}
                title={title}
                description={description}
                submitLabel={label}
                pending={save.isPending}
                disabled={!input.trim()}
                error={save.error}
                onSubmit={() =>
                    save.mutate(input, {
                        onSuccess: () => {
                            toast.success("Done");
                            setOpen(false);
                        },
                    })
                }
            >
                <Field label="Player">
                    <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Username or UUID" className={inputClass} />
                </Field>
            </FormDialog>
        </>
    );
}

const actions = (ask: Ask) => (ask ? [""] : []);

function Requests({ uuid, rows, empty, ask }: { uuid: string; rows: FriendRequest[]; empty: string; ask: Ask }) {
    return (
        <Table headers={["Player", "Status", "Sent", ...actions(ask)]} empty={rows.length === 0} emptyText={empty}>
            {rows.map((row) => (
                <tr key={row.id}>
                    <td>
                        <PlayerLink player={row.player} />
                    </td>
                    <td>{label(row.status)}</td>
                    <td>{formatTime(row.created_at)}</td>
                    <Remove
                        ask={ask}
                        label="Cancel request"
                        pending={{
                            title: "Cancel this friend request?",
                            description: `The request with ${playerLabel(row.player)} is marked cancelled and both sides are told.`,
                            action: "Cancel request",
                            path: adminPlayerPath(uuid, `friend-requests/${row.id}`),
                        }}
                    />
                </tr>
            ))}
        </Table>
    );
}

function Blocks({ rows, empty, ask, path }: { rows: BlockedPlayer[]; empty: string; ask: Ask; path: (other: PlayerRef) => string }) {
    return (
        <Table headers={["Player", "Since", ...actions(ask)]} empty={rows.length === 0} emptyText={empty}>
            {rows.map((row) => (
                <tr key={row.player.uuid}>
                    <td>
                        <PlayerLink player={row.player} />
                    </td>
                    <td>{formatTime(row.created_at)}</td>
                    <Remove
                        ask={ask}
                        label="Lift block"
                        pending={{
                            title: "Lift this block?",
                            description: `The block involving ${playerLabel(row.player)} is removed. They can befriend and message each other again.`,
                            action: "Lift block",
                            path: path(row.player),
                        }}
                    />
                </tr>
            ))}
        </Table>
    );
}

export function PlayerSocialTab({ uuid, linked, canEdit }: { uuid: string; linked: LinkedAccount[]; canEdit: boolean }) {
    const social = usePlayerResource<PlayerSocial>(uuid, "social");
    const [pending, setPending] = useState<Pending | null>(null);
    const [linking, setLinking] = useState(false);
    const run = useAdminMutation<Pending>(({ method = "DELETE", path }) => ({ method, path }), ["players"]);
    const ask: Ask = canEdit ? setPending : null;

    return (
        <div className="flex flex-col gap-6">
            <Block title="Linked accounts" count={linked.length}>
                {canEdit && (
                    <div>
                        <Button size="sm" variant="outline" onClick={() => setLinking(true)}>
                            <Link2 />
                            {linked.some((account) => account.provider === "discord") ? "Change Discord" : "Link Discord"}
                        </Button>
                    </div>
                )}
                <Table
                    headers={["Provider", "Account", "Provider id", "Linked", ...actions(ask)]}
                    empty={linked.length === 0}
                    emptyText="No linked accounts."
                >
                    {linked.map((account) => (
                        <tr key={account.provider}>
                            <td>{label(account.provider)}</td>
                            <td>{account.username ?? <Muted>Unknown</Muted>}</td>
                            <td className="font-mono text-xs select-all">{account.provider_user_id}</td>
                            <td>{formatTime(account.linked_at)}</td>
                            <Remove
                                ask={ask}
                                label="Unlink"
                                pending={{
                                    title: `Unlink their ${label(account.provider)} account?`,
                                    description: `${account.username ?? account.provider_user_id} is no longer linked. They can link it again themselves.`,
                                    action: "Unlink",
                                    path: adminPlayerPath(uuid, `links/${account.provider}`),
                                }}
                            />
                        </tr>
                    ))}
                </Table>
            </Block>

            {social.isPending && <Skeleton className="h-64" />}
            <ErrorBanner error={social.error} />
            {social.data && <Social uuid={uuid} data={social.data} ask={ask} />}
            <Groups uuid={uuid} ask={ask} />

            <ConfirmDialog
                open={pending !== null}
                onCancel={() => setPending(null)}
                title={pending?.title ?? ""}
                description={pending?.description}
                action={pending?.action ?? ""}
                destructive={pending?.method !== "PUT"}
                onConfirm={() => {
                    if (!pending) return;
                    setPending(null);
                    run.mutate(pending, {
                        onSuccess: () => toast.success("Done"),
                        onError: (error) => toast.error(errorMessage(error)),
                    });
                }}
            />
            {linking && <LinkDialog uuid={uuid} onClose={() => setLinking(false)} />}
        </div>
    );
}

function Social({ uuid, data, ask }: { uuid: string; data: PlayerSocial; ask: Ask }) {
    return (
        <>
            <Block title="Referrals" count={data.referred.length}>
                <dl className="grid gap-3 sm:grid-cols-2">
                    <Fact label="Invites credited">
                        <Invites uuid={uuid} editable={ask !== null} />
                    </Fact>
                    <Fact label="Referred by">
                        <span className="flex items-center gap-1">
                            {data.referred_by ? <PlayerLink player={data.referred_by.player} /> : <Muted>Nobody</Muted>}
                            {ask && (
                                <PickPlayer
                                    label="Save"
                                    title="Set who referred them"
                                    description="Moves the invite to this player. It doesn't make them friends."
                                    call={(player) => ({ method: "PUT", path: adminPlayerPath(uuid, "referrer"), body: { player } })}
                                    trigger={(open) => (
                                        <IconAction label="Set who referred them" onClick={open}>
                                            <Pencil />
                                        </IconAction>
                                    )}
                                />
                            )}
                            {ask && data.referred_by && (
                                <IconAction
                                    label="Remove who referred them"
                                    danger
                                    onClick={() =>
                                        ask({
                                            title: "Remove who referred them?",
                                            description: `${playerLabel(data.referred_by?.player)} loses this invite. The player can use a code again if they signed up recently.`,
                                            action: "Remove",
                                            path: adminPlayerPath(uuid, "referrer"),
                                        })
                                    }
                                >
                                    <Trash2 />
                                </IconAction>
                            )}
                        </span>
                        {data.referred_by && (
                            <span className="block text-xs text-muted-foreground">{formatTime(data.referred_by.created_at)}</span>
                        )}
                    </Fact>
                </dl>
                <Table headers={["Brought in", "Joined"]} empty={data.referred.length === 0} emptyText="Hasn't referred anyone.">
                    {data.referred.map((row) => (
                        <tr key={row.player.uuid}>
                            <td>
                                <PlayerLink player={row.player} />
                            </td>
                            <td>{formatTime(row.created_at)}</td>
                        </tr>
                    ))}
                </Table>
            </Block>

            <CreatorCodes uuid={uuid} rows={data.creator_codes} ask={ask} />

            <Block title="Friends" count={data.friends.length}>
                {ask && (
                    <PickPlayer
                        label="Add friend"
                        title="Add a friend"
                        description="Makes the two players friends right away and tells both."
                        call={(other) => ({ method: "PUT", path: adminPlayerPath(uuid, `friends/${other}`) })}
                    />
                )}
                <Table headers={["Player", "Kind", "Since", ...actions(ask)]} empty={data.friends.length === 0} emptyText="No friends.">
                    {data.friends.map((row) => (
                        <tr key={row.player.uuid}>
                            <td>
                                <PlayerLink player={row.player} />
                            </td>
                            <td>{row.kind === "best_friend" ? <Badge tone="blue">Best friend</Badge> : "Friend"}</td>
                            <td>{formatTime(row.since)}</td>
                            <Remove
                                ask={ask}
                                label="Remove friend"
                                pending={{
                                    title: `Remove ${playerLabel(row.player)} as a friend?`,
                                    description: "Ends the friendship for both players and tells them.",
                                    action: "Remove friend",
                                    path: adminPlayerPath(uuid, `friends/${row.player.uuid}`),
                                }}
                            />
                        </tr>
                    ))}
                </Table>
            </Block>

            <div className="grid gap-6 lg:grid-cols-2">
                <Block title="Incoming requests" count={data.incoming_requests.length}>
                    {ask && <AddRequest uuid={uuid} direction="incoming" />}
                    <Requests uuid={uuid} rows={data.incoming_requests} empty="None." ask={ask} />
                </Block>
                <Block title="Outgoing requests" count={data.outgoing_requests.length}>
                    {ask && <AddRequest uuid={uuid} direction="outgoing" />}
                    <Requests uuid={uuid} rows={data.outgoing_requests} empty="None." ask={ask} />
                </Block>
                <Block title="Blocked" count={data.blocking.length}>
                    <Blocks
                        rows={data.blocking}
                        empty="Hasn't blocked anyone."
                        ask={ask}
                        path={(other) => adminPlayerPath(uuid, `blocks/${other.uuid}`)}
                    />
                </Block>
                <Block title="Blocked by" count={data.blocked_by.length}>
                    <Blocks
                        rows={data.blocked_by}
                        empty="Nobody blocked them."
                        ask={ask}
                        path={(other) => adminPlayerPath(other.uuid, `blocks/${uuid}`)}
                    />
                </Block>
            </div>

            <Block title="Party">
                {data.party ? (
                    <dl className="grid gap-3 sm:grid-cols-2">
                        <Fact label="Leader">
                            <PlayerLink player={data.party.leader} />
                        </Fact>
                        <Fact label={`Members · joined ${formatTime(data.party.joined_at)}`}>
                            {data.party.members.map((member) => (
                                <span key={member.uuid} className="block">
                                    <PlayerLink player={member} />
                                </span>
                            ))}
                        </Fact>
                    </dl>
                ) : (
                    <p className="text-sm text-muted-foreground">Not in a party.</p>
                )}
            </Block>
        </>
    );
}

function AddRequest({ uuid, direction }: { uuid: string; direction: "incoming" | "outgoing" }) {
    return (
        <PickPlayer
            label="Add request"
            title={direction === "incoming" ? "Add an incoming request" : "Add an outgoing request"}
            description={
                direction === "incoming"
                    ? "Sends this player a friend request from the player you pick."
                    : "Sends the player you pick a friend request from this player."
            }
            call={(player) => ({ method: "POST", path: adminPlayerPath(uuid, "friend-requests"), body: { player, direction } })}
        />
    );
}

function CreatorCodes({ uuid, rows, ask }: { uuid: string; rows: PlayerSocial["creator_codes"]; ask: Ask }) {
    const [editing, setEditing] = useState<{ order: string; code: string; fixed: boolean } | null>(null);
    const save = useAdminMutation<{ order: string; code: string }>(
        ({ order, code }) => ({
            method: "PUT",
            path: adminPlayerPath(uuid, `orders/${order.trim()}/creator-code`),
            body: { code: code.trim() },
        }),
        ["players"],
    );
    const edit = (next: { order: string; code: string; fixed: boolean }) => {
        save.reset();
        setEditing(next);
    };

    return (
        <Block title="Creator codes used" count={rows.length}>
            {ask && <AddButton label="Add creator code" onClick={() => edit({ order: "", code: "", fixed: false })} />}
            <Table headers={["Code", "Order", "Ordered", ...actions(ask)]} empty={rows.length === 0} emptyText="No creator codes used.">
                {rows.map((use) => (
                    <tr key={use.transaction_id}>
                        <td className="font-mono text-xs">{use.referral_code}</td>
                        <td>#{use.transaction_id}</td>
                        <td>{formatTime(use.created_at)}</td>
                        {ask && (
                            <td className="text-right whitespace-nowrap">
                                <IconAction
                                    label="Change creator code"
                                    onClick={() => edit({ order: String(use.transaction_id), code: use.referral_code, fixed: true })}
                                >
                                    <Pencil />
                                </IconAction>
                                <IconAction
                                    label="Remove creator code"
                                    danger
                                    onClick={() =>
                                        ask({
                                            title: `Remove ${use.referral_code} from order #${use.transaction_id}?`,
                                            description: "The creator is no longer credited for this order. What the player paid doesn't change.",
                                            action: "Remove",
                                            path: adminPlayerPath(uuid, `orders/${use.transaction_id}/creator-code`),
                                        })
                                    }
                                >
                                    <Trash2 />
                                </IconAction>
                            </td>
                        )}
                    </tr>
                ))}
            </Table>
            {editing && (
                <FormDialog
                    open
                    onOpenChange={(open) => !open && setEditing(null)}
                    title={editing.fixed ? `Change the code on order #${editing.order}` : "Add a creator code to an order"}
                    description="Credits the order to this creator. What the player paid doesn't change."
                    submitLabel="Save"
                    pending={save.isPending}
                    disabled={!/^\d+$/.test(editing.order.trim()) || !editing.code.trim()}
                    error={save.error}
                    onSubmit={() =>
                        save.mutate(editing, {
                            onSuccess: () => {
                                toast.success("Creator code saved");
                                setEditing(null);
                            },
                        })
                    }
                >
                    {!editing.fixed && (
                        <Field label="Order number" help="One of this player's orders, from the Purchases tab.">
                            <input
                                value={editing.order}
                                onChange={(event) => setEditing({ ...editing, order: event.target.value })}
                                inputMode="numeric"
                                className={inputClass}
                            />
                        </Field>
                    )}
                    <Field label="Creator code">
                        <input value={editing.code} onChange={(event) => setEditing({ ...editing, code: event.target.value })} className={inputClass} />
                    </Field>
                </FormDialog>
            )}
        </Block>
    );
}

function AddToGroup({ uuid }: { uuid: string }) {
    const [open, setOpen] = useState(false);
    const [id, setId] = useState("");
    const join = useAdminMutation<string>((group) => ({ method: "PUT", path: adminPlayerPath(uuid, `groups/${group}`) }), ["players"]);
    return (
        <>
            <AddButton
                label="Add to group"
                onClick={() => {
                    join.reset();
                    setId("");
                    setOpen(true);
                }}
            />
            <FormDialog
                open={open}
                onOpenChange={setOpen}
                title="Add to a group"
                description="They can read the group's messages once they're in."
                submitLabel="Add"
                pending={join.isPending}
                disabled={!/^\d+$/.test(id.trim())}
                error={join.error}
                onSubmit={() =>
                    join.mutate(id.trim(), {
                        onSuccess: () => {
                            toast.success("Added to the group");
                            setOpen(false);
                        },
                    })
                }
            >
                <Field label="Group number" help="Shown under the group's name on any member's profile.">
                    <input value={id} onChange={(event) => setId(event.target.value)} inputMode="numeric" className={inputClass} />
                </Field>
            </FormDialog>
        </>
    );
}

function groupKind(row: GroupMembership): ReactNode {
    if (row.special) return <Badge tone="blue">Special Chat</Badge>;
    return row.kind === "dm" ? "Direct message" : label(row.kind);
}

function Groups({ uuid, ask }: { uuid: string; ask: Ask }) {
    const groups = usePlayerPage<GroupMembership>(uuid, "groups", 25);
    if (groups.isPending) return <Skeleton className="h-40" />;
    if (!groups.data) return <ErrorBanner error={groups.error} />;
    const rows = groups.data.items;

    return (
        <Block title="Chat groups" count={groups.data.total_items}>
            {ask && <AddToGroup uuid={uuid} />}
            <Table headers={["Group", "Kind", "Role", "Joined", ...actions(ask)]} empty={rows.length === 0} emptyText="In no groups.">
                {rows.map((row) => (
                    <tr key={row.group_id}>
                        <td>
                            {row.name ?? <Muted>{row.special ? "Special Chat" : "Unnamed"}</Muted>}
                            <div className="text-xs text-muted-foreground">#{row.group_id}</div>
                        </td>
                        <td>{groupKind(row)}</td>
                        <td>{label(row.role)}</td>
                        <td>{formatTime(row.joined_at)}</td>
                        {ask &&
                            (row.kind === "group" ? (
                                <td className="text-right whitespace-nowrap">
                                    {!row.special && row.role !== "owner" && (
                                        <IconAction
                                            label="Make owner"
                                            onClick={() =>
                                                ask({
                                                    method: "PUT",
                                                    title: "Make them the group's owner?",
                                                    description: "The current owner stays in the group as a member.",
                                                    action: "Make owner",
                                                    path: adminPlayerPath(uuid, `groups/${row.group_id}/owner`),
                                                })
                                            }
                                        >
                                            <Crown />
                                        </IconAction>
                                    )}
                                    <IconAction
                                        label="Remove from group"
                                        danger
                                        onClick={() =>
                                            ask({
                                                title: "Remove them from this group?",
                                                description: row.special
                                                    ? "They leave this Special Chat group. Opening Special Chat again starts a new one."
                                                    : `They leave ${row.name ?? `group #${row.group_id}`} and stop getting its messages.`,
                                                action: "Remove",
                                                path: adminPlayerPath(uuid, `groups/${row.group_id}`),
                                            })
                                        }
                                    >
                                        <Trash2 />
                                    </IconAction>
                                </td>
                            ) : (
                                <td />
                            ))}
                    </tr>
                ))}
            </Table>
            <Pager page={groups.page} totalPages={groups.data.total_pages} totalItems={groups.data.total_items} onChange={groups.setPage} />
        </Block>
    );
}

function Invites({ uuid, editable }: { uuid: string; editable: boolean }) {
    const summary = usePlayerResource<PlayerSummary>(uuid, "");
    const [editing, setEditing] = useState(false);
    const [count, setCount] = useState("");
    const save = useAdminMutation<number>(
        (next) => ({ method: "PUT", path: adminPlayerPath(uuid, "invites"), body: { count: next } }),
        ["players"],
    );
    const current = summary.data?.counts.invites;
    if (current === undefined) return <Muted>—</Muted>;
    const valid = /^\d+$/.test(count.trim());

    return (
        <span className="flex items-center gap-1">
            <span className="tabular-nums">{current}</span>
            {editable && (
                <IconAction
                    label="Set invite count"
                    onClick={() => {
                        setCount(String(current));
                        setEditing(true);
                    }}
                >
                    <Pencil />
                </IconAction>
            )}
            <FormDialog
                open={editing}
                onOpenChange={setEditing}
                title="Set invite count"
                description="Players who use their code later still count on top of this."
                submitLabel="Save"
                pending={save.isPending}
                disabled={!valid}
                error={save.error}
                onSubmit={() =>
                    save.mutate(Number(count), {
                        onSuccess: () => {
                            toast.success("Invite count saved");
                            setEditing(false);
                        },
                    })
                }
            >
                <Field label="Invites">
                    <input type="number" min={0} step={1} value={count} onChange={(event) => setCount(event.target.value)} className={inputClass} />
                </Field>
            </FormDialog>
        </span>
    );
}

function LinkDialog({ uuid, onClose }: { uuid: string; onClose: () => void }) {
    const [id, setId] = useState("");
    const [username, setUsername] = useState("");
    const link = useAdminMutation<void>(
        () => ({
            method: "PUT",
            path: adminPlayerPath(uuid, "links/discord"),
            body: { provider_user_id: id.trim(), username: username.trim() || null },
        }),
        ["players"],
    );
    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title="Link a Discord account"
            description="Replaces any Discord account they linked and moves that Discord user's support tickets here. Skips Discord's consent screen, so be sure the account is theirs."
            submitLabel="Link"
            pending={link.isPending}
            disabled={!/^\d{1,20}$/.test(id.trim())}
            error={link.error}
            onSubmit={() =>
                link.mutate(undefined, {
                    onSuccess: () => {
                        toast.success("Linked");
                        onClose();
                    },
                })
            }
        >
            <Field label="Discord user id" help="The numeric id, from Discord's Copy User ID.">
                <input value={id} onChange={(event) => setId(event.target.value)} inputMode="numeric" className={inputClass} />
            </Field>
            <Field label="Username" help="Optional. The player sees it as their linked account.">
                <input value={username} onChange={(event) => setUsername(event.target.value)} className={inputClass} />
            </Field>
        </FormDialog>
    );
}
