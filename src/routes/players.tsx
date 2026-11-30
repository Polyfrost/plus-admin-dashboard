import { createFileRoute } from "@tanstack/react-router";
import { TriangleAlert, UserSearch } from "lucide-react";
import { useCatalog } from "@/lib/store-api";
import { useSets } from "@/lib/sets-api";
import { usePlayerCosmetics, type PlayerCatalog } from "@/lib/players-api";
import { useRequiredMe } from "@/lib/session";
import { Perm, has } from "@/lib/permissions";
import { LinkTabs, Page, PageHeader } from "@/components/page";
import { ErrorBanner } from "@/components/store/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PlayerSearch } from "@/components/players/PlayerSearch";
import { PlayerDetails } from "@/components/players/PlayerDetails";
import { GrantsPanel } from "@/components/players/GrantsPanel";
import { LinkingPanel } from "@/components/players/LinkingPanel";

const TABS = [
    { id: "lookup", label: "Look up", perm: Perm.MANAGE_COSMETICS },
    { id: "grants", label: "Grant & revoke", perm: Perm.GRANT_COSMETICS },
    { id: "linking", label: "Linked accounts", perm: Perm.VIEW_PLAYERS },
] as const;
type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/players")({
    component: Players,
    validateSearch: (search: Record<string, unknown>): { tab?: TabId; uuid?: string } => ({
        tab: TABS.find((candidate) => candidate.id === search.tab)?.id,
        uuid: typeof search.uuid === "string" && search.uuid.trim() ? search.uuid.trim() : undefined,
    }),
});

function Players() {
    const { permissions } = useRequiredMe();
    const tabs = TABS.filter((candidate) => has(permissions, candidate.perm));
    const { tab: wanted } = Route.useSearch();
    const tab = tabs.find((candidate) => candidate.id === wanted) ?? tabs[0];

    return (
        <Page>
            <PageHeader title="Players" description="Look a player up, give or take cosmetics, and check who linked an outside account." />
            <LinkTabs to="/players" tabs={tabs} active={tab?.id} />
            {tab?.id === "lookup" && <Lookup />}
            {tab?.id === "grants" && <GrantsPanel />}
            {tab?.id === "linking" && <LinkingPanel />}
        </Page>
    );
}

function Lookup() {
    const { uuid } = Route.useSearch();
    const navigate = Route.useNavigate();
    const player = usePlayerCosmetics(uuid);
    const catalog = useCatalog();
    const sets = useSets();

    return (
        <>
            <div className="flex flex-col gap-1.5">
                <PlayerSearch onFound={(found) => navigate({ search: { tab: "lookup", uuid: found } })} />
                <p className="text-xs text-muted-foreground">
                    Read only. The address includes the player, so you can share it.
                </p>
            </div>
            {uuid ? (
                <>
                    <ErrorBanner error={player.error} />
                    {catalog.error && (
                        <Alert>
                            <TriangleAlert />
                            <AlertDescription>Couldn't load the catalog, so cosmetics show by id only. {catalog.error.message}</AlertDescription>
                        </Alert>
                    )}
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
            ) : (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <UserSearch />
                        </EmptyMedia>
                        <EmptyTitle>Look a player up</EmptyTitle>
                        <EmptyDescription>
                            See what they have equipped, the sets they found, their custom colors and settings.
                        </EmptyDescription>
                    </EmptyHeader>
                </Empty>
            )}
        </>
    );
}
