import { useState } from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import { countryName } from "@/lib/analytics";
import {
    JOINED_WITHIN,
    PLAYER_LINKS,
    PLAYER_SORTS,
    PLAYER_STATUSES,
    playerKey,
    playersPath,
    type ListedPlayer,
    type PlayerFilters,
} from "@/lib/players-api";
import { useSession } from "@/lib/session";
import { useAdminQuery, type Paged } from "@/lib/store-api";
import { useDebounced } from "@/components/gift-codes/api";
import { EmptyList, FilterSelect, ListSkeleton, SearchBox, Toolbar, formatDate, friendlyError } from "@/components/store/kit";
import { Badge, ErrorBanner, Muted, Pager, Table } from "@/components/store/shared";

const route = getRouteApi("/players");

export function PlayerList() {
    const search = route.useSearch();
    const navigate = route.useNavigate();
    return (
        <FilteredPlayers
            search={search}
            set={(patch) => void navigate({ search: (prev) => ({ ...prev, page: undefined, ...patch }), replace: true, resetScroll: false })}
        />
    );
}

/** Players who own a cosmetic or any variant of its group, for its sheet. */
export function CosmeticOwners({ cosmeticId }: { cosmeticId: number }) {
    const [search, setSearch] = useState<PlayerFilters>({});
    return (
        <FilteredPlayers
            search={search}
            set={(patch) => setSearch((prev) => ({ ...prev, page: undefined, ...patch }))}
            cosmeticId={cosmeticId}
        />
    );
}

function FilteredPlayers({
    search,
    set,
    cosmeticId,
}: {
    search: PlayerFilters;
    set: (patch: PlayerFilters) => void;
    cosmeticId?: number;
}) {
    const session = useSession();
    const q = useDebounced(search.q ?? "", 300);
    const page = search.page ?? 1;
    const list = useAdminQuery<Paged<ListedPlayer>>(
        playersPath({ ...search, q }, cosmeticId),
        true,
        true,
        playerKey(session.env, "list"),
    );
    const shown = list.data?.items ?? [];

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <SearchBox value={search.q ?? ""} onChange={(next) => set({ q: next || undefined })} placeholder="Search username or UUID" />
                <FilterSelect label="Status" value={search.status} onChange={(status) => set({ status })} options={PLAYER_STATUSES} all="Any status" />
                <FilterSelect label="Joined" value={search.joined} onChange={(joined) => set({ joined })} options={JOINED_WITHIN} all="Joined any time" />
                <FilterSelect label="Discord" value={search.discord} onChange={(discord) => set({ discord })} options={PLAYER_LINKS} all="Any Discord link" />
                <FilterSelect
                    label="Sort"
                    value={search.sort ?? "newest"}
                    onChange={(sort) => set({ sort: sort === "newest" ? undefined : sort })}
                    options={PLAYER_SORTS}
                />
            </Toolbar>

            <ErrorBanner error={friendlyError(list.error, "the player list")} />

            {list.isPending ? (
                <ListSkeleton />
            ) : list.data && !shown.length ? (
                <EmptyList
                    filtered={!!(search.q || search.status || search.joined || search.discord || page > 1)}
                    noun={cosmeticId === undefined ? "players" : "owners"}
                    onReset={() => set({ q: undefined, status: undefined, joined: undefined, discord: undefined })}
                />
            ) : (
                list.data && (
                    <div className={list.isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}>
                        <Table headers={["Player", "Status", "Joined", "Last seen", "Country"]} empty={false}>
                            {shown.map((player) => (
                                <tr key={player.uuid}>
                                    <td>
                                        <Link
                                            to="/players"
                                            search={(prev) =>
                                                cosmeticId === undefined
                                                    ? { ...prev, tab: "lookup", uuid: player.uuid, view: undefined }
                                                    : { tab: "lookup", uuid: player.uuid }
                                            }
                                            className="font-medium text-primary hover:underline"
                                        >
                                            {player.username ?? "Unknown name"}
                                        </Link>
                                        <div className="font-mono text-xs text-muted-foreground">{player.uuid}</div>
                                    </td>
                                    <td>
                                        <div className="flex flex-wrap gap-1">
                                            {player.online ? <Badge tone="green">Online</Badge> : <Badge>Offline</Badge>}
                                            {player.blacklisted && <Badge tone="red">Blacklisted</Badge>}
                                        </div>
                                    </td>
                                    <td>{player.first_login_at ? formatDate(player.first_login_at) : <Muted>Never signed in</Muted>}</td>
                                    <td>
                                        {player.online ? "Now" : player.last_seen_at ? formatDate(player.last_seen_at) : <Muted>—</Muted>}
                                    </td>
                                    <td>{player.country ? countryName(player.country) : <Muted>—</Muted>}</td>
                                </tr>
                            ))}
                        </Table>
                    </div>
                )
            )}
            <Pager
                page={page}
                totalPages={list.data?.total_pages ?? 0}
                totalItems={list.data?.total_items}
                onChange={(next) => set({ page: next > 1 ? next : undefined })}
            />
        </div>
    );
}
