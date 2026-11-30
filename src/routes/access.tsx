import { createFileRoute } from "@tanstack/react-router";
import { useRequiredMe } from "@/lib/session";
import { Perm, has } from "@/lib/permissions";
import { LinkTabs, Page, PageHeader } from "@/components/page";
import { RolesPanel } from "@/components/access/RolesPanel";
import { TokensPanel } from "@/components/access/TokensPanel";

const TABS = [
    { id: "roles", label: "Roles", perm: Perm.MANAGE_ROLES, render: () => <RolesPanel /> },
    { id: "tokens", label: "API tokens", perm: Perm.MANAGE_API_TOKENS, render: () => <TokensPanel /> },
] as const;
type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/access")({
    component: AccessRoute,
    validateSearch: (search: Record<string, unknown>): { tab?: TabId } => ({
        tab: TABS.find((candidate) => candidate.id === search.tab)?.id,
    }),
});

function AccessRoute() {
    const { permissions } = useRequiredMe();
    const tabs = TABS.filter((candidate) => has(permissions, candidate.perm));
    const { tab: wanted } = Route.useSearch();
    const tab = tabs.find((candidate) => candidate.id === wanted) ?? tabs[0];

    return (
        <Page>
            <PageHeader
                title="Access"
                description="Who can do what: roles for people, API tokens for services. Both use the same permission flags."
            />
            <LinkTabs to="/access" tabs={tabs} active={tab?.id} />
            {tab?.render()}
        </Page>
    );
}
