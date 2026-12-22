import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import {
    LINK_PROVIDERS,
    LINK_PROVIDER_LABELS,
    STORE_KEY,
    adminRequest,
    cosmeticUnits,
    linkRewardIds,
    linkRewardUpdates,
    useCatalog,
    type LinkReward,
} from "@/lib/store-api";
import { useSession } from "@/lib/session";
import { Page, PageHeader } from "@/components/page";
import { CosmeticPicker, useCosmeticItems } from "@/components/cosmetics/CosmeticPicker";
import { ErrorBanner } from "@/components/store/shared";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/account-linking")({ component: AccountLinking });

function AccountLinking() {
    const catalog = useCatalog();

    return (
        <Page>
            <PageHeader
                title="Account linking"
                description="Cosmetics players get for free when they link an account. Saving also gives new ones to everyone already linked. Removing one stops new grants, and players keep what they have."
            />
            <ErrorBanner error={catalog.error} />
            {catalog.isPending ? (
                <div className="flex flex-col gap-4" role="status" aria-label="Loading rewards">
                    <Skeleton className="h-36" />
                    <Skeleton className="h-36" />
                </div>
            ) : (
                catalog.data && (
                    <>
                        <RewardSection reward="any" title="Any account" hint="Given once a player links any service." />
                        {LINK_PROVIDERS.map((provider) => (
                            <RewardSection
                                key={provider}
                                reward={provider}
                                title={LINK_PROVIDER_LABELS[provider]}
                                hint={`Given once a player links ${LINK_PROVIDER_LABELS[provider]}.`}
                            />
                        ))}
                    </>
                )
            )}
        </Page>
    );
}

function RewardSection({ reward, title, hint }: { reward: LinkReward; title: string; hint: string }) {
    const session = useSession();
    const queryClient = useQueryClient();
    const units = cosmeticUnits(useCatalog().data);
    const { items } = useCosmeticItems("first");
    const [draft, setDraft] = useState<number[] | null>(null);
    const updates = draft ? linkRewardUpdates(units, reward, draft) : [];

    const save = useMutation({
        mutationFn: async () => {
            for (const body of updates) await adminRequest(session, "POST", "/cosmetics/manage/update", body);
        },
        onSuccess: () => toast.success(`${title} rewards saved`),
        onSettled: async (_, error) => {
            await queryClient.invalidateQueries({ queryKey: [STORE_KEY] });
            if (!error) setDraft(null);
        },
    });

    return (
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <div>
                <h2 className="font-semibold">{title}</h2>
                <p className="text-sm text-muted-foreground">{hint} Disabled cosmetics are given once they're enabled.</p>
            </div>
            <fieldset disabled={save.isPending}>
                <CosmeticPicker
                    items={items}
                    value={draft ?? linkRewardIds(units, reward)}
                    onChange={setDraft}
                    title={`${title} rewards`}
                    placeholder="No rewards"
                />
            </fieldset>
            <ErrorBanner error={save.error} />
            {updates.length > 0 && (
                <div className="flex items-center gap-2">
                    <Button onClick={() => save.mutate()} disabled={save.isPending}>
                        <Save />
                        {save.isPending ? "Saving…" : "Save"}
                    </Button>
                    <Button variant="ghost" onClick={() => setDraft(null)} disabled={save.isPending}>
                        Discard changes
                    </Button>
                </div>
            )}
        </section>
    );
}
