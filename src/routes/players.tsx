import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, TriangleAlert, UserSearch } from "lucide-react";
import { useCatalog } from "@/lib/store-api";
import { useSets } from "@/lib/sets-api";
import { parsePlayerFilters, usePlayerCosmetics, type PlayerCatalog, type PlayerFilters } from "@/lib/players-api";
import { SupportError } from "@/lib/support/api";
import { useSupportGifts } from "@/lib/support/gifts";
import { useRequiredMe } from "@/lib/session";
import { Perm, has, hasAny } from "@/lib/permissions";
import { LinkTabs, Page, PageHeader } from "@/components/page";
import { ErrorBanner } from "@/components/store/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PlayerList } from "@/components/players/PlayerList";
import { PlayerSearch } from "@/components/players/PlayerSearch";
import { PlayerDetails } from "@/components/players/PlayerDetails";
import { GrantsPanel } from "@/components/players/GrantsPanel";
import { LinkingPanel } from "@/components/players/LinkingPanel";
import { SupportGiftsPanel } from "@/components/players/SupportGiftsPanel";
import { TrackedPanel } from "@/components/players/TrackedPanel";
import { PROFILE_VIEWS, PlayerProfile, type ProfileView } from "@/components/players/PlayerProfile";

const TABS = [
    { id: "lookup", label: "Players", perm: Perm.MANAGE_COSMETICS | Perm.VIEW_PLAYERS },
    { id: "grants", label: "Grant & revoke", perm: Perm.MANAGE_PLAYERS },
    { id: "gifts", label: "Support gifts", perm: Perm.MANAGE_PLAYERS },
    { id: "tracking", label: "Tracking", perm: Perm.MANAGE_PLAYERS },
    { id: "linking", label: "Linked accounts", perm: Perm.VIEW_PLAYERS },
] as const;
type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/players")({
    component: Players,
    validateSearch: (search: Record<string, unknown>): PlayerFilters & { tab?: TabId; uuid?: string; view?: ProfileView } => ({
        ...parsePlayerFilters(search),
        tab: TABS.find((candidate) => candidate.id === search.tab)?.id,
        uuid: typeof search.uuid === "string" && search.uuid.trim() ? search.uuid.trim() : undefined,
        view: PROFILE_VIEWS.find((candidate) => candidate === search.view),
    }),
});

function Players() {
    const { permissions } = useRequiredMe();
    const gifts = useSupportGifts(1, hasAny(permissions, Perm.MANAGE_PLAYERS));
    const giftsBuilt = gifts.isSuccess || (gifts.isError && !(gifts.error instanceof SupportError && gifts.error.notBuilt));
    const tabs = TABS.filter((candidate) => hasAny(permissions, candidate.perm) && (candidate.id !== "gifts" || giftsBuilt));
    const { tab: wanted } = Route.useSearch();
    const tab = tabs.find((candidate) => candidate.id === wanted) ?? tabs[0];

    return (
        <Page>
            <PageHeader title="Players" description="Browse players or open one for their purchases, cosmetics, friends and activity, give or take cosmetics, and check who linked an outside account." />
            <LinkTabs to="/players" tabs={tabs} active={tab?.id} />
            {tab?.id === "lookup" && <Lookup />}
            {tab?.id === "grants" && <GrantsPanel />}
            {tab?.id === "gifts" && <SupportGiftsPanel />}
            {tab?.id === "tracking" && <TrackedPanel />}
            {tab?.id === "linking" && <LinkingPanel />}
        </Page>
    );
}

function Lookup() {
    const { uuid, view } = Route.useSearch();
    const navigate = Route.useNavigate();
    const { permissions } = useRequiredMe();
    const canProfile = has(permissions, Perm.VIEW_PLAYERS);
    const canCosmetics = has(permissions, Perm.MANAGE_COSMETICS);
    const player = usePlayerCosmetics(canCosmetics ? uuid : undefined);
    const catalog = useCatalog();
    const sets = useSets();

    const details = canCosmetics && uuid && (
        <>
            <ErrorBanner error={player.error} />
            {player.isPending && (
                <div className="flex flex-col gap-4" role="status" aria-label={`Loading ${uuid}`}>
                    <Skeleton className="h-40" />
                    <Skeleton className="h-64" />
                </div>
            )}
            {player.data && (
                <PlayerDetails
                    player={player.data}
                    catalog={catalog.data as PlayerCatalog | undefined}
                    sets={sets.data}
                    refreshing={player.isFetching}
                    onRefresh={() => void player.refetch()}
                />
            )}
        </>
    );

    if (canProfile && !uuid) return <PlayerList />;

    return (
        <>
            {canProfile && (
                <Button asChild variant="ghost" size="sm" className="self-start">
                    <Link to="/players" search={(prev) => ({ ...prev, uuid: undefined, view: undefined })}>
                        <ArrowLeft />
                        All players
                    </Link>
                </Button>
            )}
            <div className="flex flex-col gap-1.5">
                <PlayerSearch onFound={(found) => navigate({ search: (prev) => ({ ...prev, uuid: found, view: undefined }) })} />
                <p className="text-xs text-muted-foreground">
                    The address includes the player, so you can share it.
                    {!canCosmetics && " Searching by username needs Manage cosmetics; a UUID always works."}
                </p>
            </div>
            {uuid ? (
                <>
                    {catalog.error && canCosmetics && (
                        <Alert>
                            <TriangleAlert />
                            <AlertDescription>Couldn't load the catalog, so cosmetics show by id only. {catalog.error.message}</AlertDescription>
                        </Alert>
                    )}
                    {canProfile ? (
                        <PlayerProfile
                            key={uuid}
                            uuid={uuid}
                            view={view ?? "overview"}
                            onView={(next) => navigate({ search: (prev) => ({ ...prev, view: next }), replace: true, resetScroll: false })}
                            canOrders={has(permissions, Perm.VIEW_ORDERS)}
                            catalog={catalog.data as PlayerCatalog | undefined}
                            cosmetics={details || null}
                        />
                    ) : (
                        details
                    )}
                </>
            ) : (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <UserSearch />
                        </EmptyMedia>
                        <EmptyTitle>Look a player up</EmptyTitle>
                        <EmptyDescription>
                            See their purchases, cosmetics, friends, linked accounts and activity.
                        </EmptyDescription>
                    </EmptyHeader>
                </Empty>
            )}
        </>
    );
}
