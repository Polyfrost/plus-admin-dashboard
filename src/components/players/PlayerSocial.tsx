import {
    formatTime,
    usePlayerResource,
    type Block as BlockedPlayer,
    type FriendRequest,
    type LinkedAccount,
    type PlayerSocial,
} from "@/lib/players-api";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge, Block, ErrorBanner, Fact, Muted, PlayerLink, Table } from "@/components/store/shared";

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

function Requests({ rows, empty }: { rows: FriendRequest[]; empty: string }) {
    return (
        <Table headers={["Player", "Status", "Sent"]} empty={rows.length === 0} emptyText={empty}>
            {rows.map((row) => (
                <tr key={row.id}>
                    <td>
                        <PlayerLink player={row.player} />
                    </td>
                    <td>{label(row.status)}</td>
                    <td>{formatTime(row.created_at)}</td>
                </tr>
            ))}
        </Table>
    );
}

function Blocks({ rows, empty }: { rows: BlockedPlayer[]; empty: string }) {
    return (
        <Table headers={["Player", "Since"]} empty={rows.length === 0} emptyText={empty}>
            {rows.map((row) => (
                <tr key={row.player.uuid}>
                    <td>
                        <PlayerLink player={row.player} />
                    </td>
                    <td>{formatTime(row.created_at)}</td>
                </tr>
            ))}
        </Table>
    );
}

export function PlayerSocialTab({ uuid, linked }: { uuid: string; linked: LinkedAccount[] }) {
    const social = usePlayerResource<PlayerSocial>(uuid, "social");

    return (
        <div className="flex flex-col gap-6">
            <Block title="Linked accounts" count={linked.length}>
                <Table headers={["Provider", "Account", "Provider id", "Linked"]} empty={linked.length === 0} emptyText="No linked accounts.">
                    {linked.map((account) => (
                        <tr key={account.provider}>
                            <td>{label(account.provider)}</td>
                            <td>{account.username ?? <Muted>Unknown</Muted>}</td>
                            <td className="font-mono text-xs select-all">{account.provider_user_id}</td>
                            <td>{formatTime(account.linked_at)}</td>
                        </tr>
                    ))}
                </Table>
            </Block>

            {social.isPending && <Skeleton className="h-64" />}
            <ErrorBanner error={social.error} />
            {social.data && <Social data={social.data} />}
        </div>
    );
}

function Social({ data }: { data: PlayerSocial }) {
    return (
        <>
            <Block title="Referrals" count={data.referred.length}>
                <dl className="grid gap-3 sm:grid-cols-2">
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
                <Table headers={["Player", "Kind", "Since"]} empty={data.friends.length === 0} emptyText="No friends.">
                    {data.friends.map((row) => (
                        <tr key={row.player.uuid}>
                            <td>
                                <PlayerLink player={row.player} />
                            </td>
                            <td>{row.kind === "best_friend" ? <Badge tone="blue">Best friend</Badge> : "Friend"}</td>
                            <td>{formatTime(row.since)}</td>
                        </tr>
                    ))}
                </Table>
            </Block>

            <div className="grid gap-6 lg:grid-cols-2">
                <Block title="Incoming requests" count={data.incoming_requests.length}>
                    <Requests rows={data.incoming_requests} empty="None." />
                </Block>
                <Block title="Outgoing requests" count={data.outgoing_requests.length}>
                    <Requests rows={data.outgoing_requests} empty="None." />
                </Block>
                <Block title="Blocked" count={data.blocking.length}>
                    <Blocks rows={data.blocking} empty="Hasn't blocked anyone." />
                </Block>
                <Block title="Blocked by" count={data.blocked_by.length}>
                    <Blocks rows={data.blocked_by} empty="Nobody blocked them." />
                </Block>
            </div>

            <Block title="Chat groups" count={data.groups.length}>
                <Table headers={["Group", "Kind", "Role", "Joined"]} empty={data.groups.length === 0} emptyText="In no groups.">
                    {data.groups.map((row) => (
                        <tr key={row.group_id}>
                            <td>
                                {row.name ?? <Muted>Unnamed</Muted>}
                                <div className="text-xs text-muted-foreground">#{row.group_id}</div>
                            </td>
                            <td>{row.kind === "dm" ? "Direct message" : label(row.kind)}</td>
                            <td>{label(row.role)}</td>
                            <td>{formatTime(row.joined_at)}</td>
                        </tr>
                    ))}
                </Table>
            </Block>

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
