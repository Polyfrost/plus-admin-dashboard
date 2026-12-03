import { useState, type ReactNode } from "react";
import { Link2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
    adminPlayerPath,
    formatTime,
    playerLabel,
    usePlayerPage,
    usePlayerResource,
    type Block as BlockedPlayer,
    type FriendRequest,
    type GroupMembership,
    type LinkedAccount,
    type PlayerRef,
    type PlayerSocial,
    type PlayerSummary,
} from "@/lib/players-api";
import { useAdminMutation } from "@/lib/store-api";
import { useRequiredMe } from "@/lib/session";
import { Perm, has } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge, Block, ErrorBanner, Fact, Field, IconAction, Muted, Pager, PlayerLink, Table, inputClass } from "@/components/store/shared";
import { FormDialog, errorMessage } from "@/components/store/kit";

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

/** A destructive call waiting for confirmation. */
interface Pending {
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

export function PlayerSocialTab({ uuid, linked }: { uuid: string; linked: LinkedAccount[] }) {
    const social = usePlayerResource<PlayerSocial>(uuid, "social");
    const canManage = has(useRequiredMe().permissions, Perm.MANAGE_PLAYERS);
    const [pending, setPending] = useState<Pending | null>(null);
    const [linking, setLinking] = useState(false);
    const remove = useAdminMutation<string>((path) => ({ method: "DELETE", path }), ["players"]);
    const ask: Ask = canManage ? setPending : null;

    return (
        <div className="flex flex-col gap-6">
            <Block title="Linked accounts" count={linked.length}>
                {canManage && (
                    <div>
                        <Button size="sm" variant="outline" onClick={() => setLinking(true)}>
                            <Link2 />
                            Link Discord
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
                onConfirm={() => {
                    if (!pending) return;
                    setPending(null);
                    remove.mutate(pending.path, {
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
                <dl className="grid gap-3 sm:grid-cols-3">
                    <Fact label="Invites credited">
                        <Invites uuid={uuid} editable={ask !== null} />
                    </Fact>
                    <Fact label="Referred by">
                        {data.referred_by ? (
                            <>
                                <PlayerLink player={data.referred_by.player} />
                                <span className="block text-xs text-muted-foreground">{formatTime(data.referred_by.created_at)}</span>
                            </>
                        ) : (
                            <Muted>Nobody</Muted>
                        )}
                    </Fact>
                    <Fact label="Creator codes used">
                        {data.creator_codes.length === 0 ? (
                            <Muted>None</Muted>
                        ) : (
                            data.creator_codes.map((use) => (
                                <span key={use.transaction_id} className="block">
                                    <span className="font-mono text-xs">{use.referral_code}</span>
                                    <span className="ml-2 text-xs text-muted-foreground">
                                        order #{use.transaction_id} · {formatTime(use.created_at)}
                                    </span>
                                </span>
                            ))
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

            <Block title="Friends" count={data.friends.length}>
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
                    <Requests uuid={uuid} rows={data.incoming_requests} empty="None." ask={ask} />
                </Block>
                <Block title="Outgoing requests" count={data.outgoing_requests.length}>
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
                                <Remove
                                    ask={ask}
                                    label="Remove from group"
                                    pending={{
                                        title: "Remove them from this group?",
                                        description: row.special
                                            ? "They leave this Special Chat group. Opening Special Chat again starts a new one."
                                            : `They leave ${row.name ?? `group #${row.group_id}`} and stop getting its messages.`,
                                        action: "Remove",
                                        path: adminPlayerPath(uuid, `groups/${row.group_id}`),
                                    }}
                                />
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
            description="Replaces any Discord account they linked. Skips Discord's consent screen, so be sure the account is theirs."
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
            <Field label="Username" help="Optional, shown here only.">
                <input value={username} onChange={(event) => setUsername(event.target.value)} className={inputClass} />
            </Field>
        </FormDialog>
    );
}
