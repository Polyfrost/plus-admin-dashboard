import { useMe } from "@/lib/session";
import { useSupportAccess } from "@/lib/support/access";
import { PointerCard } from "@/components/support/settings/discord/PointerCard";
import { PanelCard } from "@/components/support/settings/discord/PanelCard";
import { RepliesCard } from "@/components/support/settings/discord/RepliesCard";
import { ExamplesCard } from "@/components/support/settings/discord/ExamplesCard";

export function DiscordTab() {
    const me = useMe();
    const access = useSupportAccess();

    if (!me.data) return null;
    if (!access.view) {
        return (
            <p className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                You need the View support permission to see the Discord settings.
            </p>
        );
    }

    return (
        <div className="flex min-w-0 flex-col gap-4">
            {!access.manage && (
                <p className="text-sm text-muted-foreground">
                    You can look at these settings. Changing them needs the Manage support permission.
                </p>
            )}
            <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-3">
                    <PointerCard manage={access.manage} />
                </div>
                <div className="flex min-w-0 flex-col gap-3">
                    <PanelCard manage={access.manage} />
                </div>
            </div>
            <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_500px]">
                <RepliesCard manage={access.manage} />
                <ExamplesCard manage={access.manage} />
            </div>
        </div>
    );
}
