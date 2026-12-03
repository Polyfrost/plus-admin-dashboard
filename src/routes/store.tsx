import { createFileRoute } from "@tanstack/react-router";
import { Ellipsis, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useAdminMutation } from "@/lib/store-api";
import { useRequiredMe } from "@/lib/session";
import { Perm, hasAny } from "@/lib/permissions";
import { LinkTabs, Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ProductsPanel } from "@/components/store/ProductsPanel";
import { DiscountsPanel } from "@/components/store/DiscountsPanel";
import { TagsPanel } from "@/components/store/TagsPanel";
import { CollectionsPanel } from "@/components/store/CollectionsPanel";
import { OrdersPanel } from "@/components/store/OrdersPanel";
import { ReferralsPanel } from "@/components/store/ReferralsPanel";
import { RegionsPanel } from "@/components/store/RegionsPanel";
import { SubscriptionsPanel } from "@/components/store/SubscriptionsPanel";

const TABS = [
    // Bundles are managed with MANAGE_COSMETICS; listing rules and prices need MANAGE_STORE.
    { id: "products", label: "Products", perm: Perm.MANAGE_STORE | Perm.MANAGE_COSMETICS, render: () => <ProductsPanel /> },
    { id: "regions", label: "Regions", perm: Perm.MANAGE_STORE, render: () => <RegionsPanel /> },
    { id: "sales", label: "Sales", perm: Perm.MANAGE_DISCOUNTS, render: () => <DiscountsPanel key="sale" kind="sale" /> },
    { id: "coupons", label: "Coupons", perm: Perm.MANAGE_DISCOUNTS, render: () => <DiscountsPanel key="coupon" kind="coupon" /> },
    { id: "tags", label: "Tags", perm: Perm.MANAGE_COSMETICS, render: () => <TagsPanel /> },
    { id: "collections", label: "Collections", perm: Perm.MANAGE_COSMETICS, render: () => <CollectionsPanel /> },
    { id: "referrals", label: "Referrals", perm: Perm.MANAGE_REFERRALS, render: () => <ReferralsPanel /> },
    { id: "orders", label: "Orders", perm: Perm.VIEW_ORDERS, render: () => <OrdersPanel /> },
    { id: "subscriptions", label: "Subscriptions", perm: Perm.VIEW_ORDERS, render: () => <SubscriptionsPanel /> },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** `tab`, plus whatever list filters the open tab keeps in the URL (all strings). */
type StoreSearch = { tab?: TabId } & Record<string, string | undefined>;

export const Route = createFileRoute("/store")({
    component: StoreRoute,
    validateSearch: (search: Record<string, unknown>): StoreSearch => {
        const out: StoreSearch = {};
        for (const [key, value] of Object.entries(search)) {
            if (typeof value === "string" && value) out[key] = value;
            else if (typeof value === "number") out[key] = String(value);
        }
        out.tab = TABS.find((candidate) => candidate.id === search.tab)?.id;
        return out;
    },
});

function StoreRoute() {
    const { permissions } = useRequiredMe();
    const tabs = TABS.filter((candidate) => hasAny(permissions, candidate.perm));
    const { tab: wanted } = Route.useSearch();
    const tab = tabs.find((candidate) => candidate.id === wanted) ?? tabs[0];

    return (
        <Page>
            <PageHeader
                title="Store"
                description="Products, regional prices, sales, coupons, tags and subscriptions, mirrored to PayNow. Uploading cosmetics lives on the Cosmetics page."
                actions={<StoreMenu />}
            />
            <LinkTabs to="/store" tabs={tabs} active={tab?.id} />
            {tab?.render()}
        </Page>
    );
}

interface RefreshResult {
    refreshed: number;
    failed: number;
    evicted: number;
}

/** Rarely needed tools, out of the way. */
function StoreMenu() {
    // Rebuilds the backend's asset hash cache after a change made outside the API.
    const refresh = useAdminMutation<void>(() => ({
        method: "POST",
        path: "/assets/refresh",
    }));

    const run = () =>
        toast.promise(refresh.mutateAsync(), {
            loading: "Refreshing the asset cache…",
            success: (data) => {
                const result = data as RefreshResult;
                return `Asset cache refreshed: ${result.refreshed} refreshed, ${result.failed} failed, ${result.evicted} evicted`;
            },
            error: (error: Error) => `Couldn't refresh the asset cache: ${error.message}`,
        });

    return (
        <DropdownMenu>
            <Tooltip>
                <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="icon" aria-label="More store actions">
                            <Ellipsis />
                        </Button>
                    </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>More actions</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuItem disabled={refresh.isPending} onSelect={run}>
                    <RefreshCw className={refresh.isPending ? "animate-spin" : undefined} />
                    <span>
                        Refresh asset cache
                        <span className="block text-xs text-muted-foreground">
                            Recompute every asset's hash, e.g. after replacing a file in storage
                        </span>
                    </span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
