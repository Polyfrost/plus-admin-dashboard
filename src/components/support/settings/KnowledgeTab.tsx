import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { SupportError, errorText, supportRequest, useSupportMutation } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/support/shared";
import { SettingsActions } from "@/components/support/settings/agent/SettingsActions";
import { KbGaps } from "@/components/support/settings/knowledge/KbGaps";
import { Coverage } from "@/components/support/settings/knowledge/Coverage";
import { LeftOut } from "@/components/support/settings/knowledge/LeftOut";

function SyncButton() {
    const sync = useSupportMutation<void, unknown>((session) => supportRequest(session, "POST", "/admin/support/kb/sync"), [["kb"]]);
    return (
        <Button
            variant="outline"
            disabled={sync.isPending}
            onClick={() =>
                sync.mutate(undefined, {
                    onSuccess: () => toast.success("The Knowledgebase is synced."),
                    onError: (error) =>
                        toast.error(
                            error instanceof SupportError && error.notBuilt
                                ? "The backend can't sync on demand yet. It still syncs on its schedule."
                                : errorText(error),
                        ),
                })
            }
        >
            {sync.isPending ? <Spinner /> : <RefreshCw />}
            Sync now
        </Button>
    );
}

export function KnowledgeTab() {
    const access = useSupportAccess();
    return (
        <>
            {access.manage && (
                <SettingsActions>
                    <SyncButton />
                </SettingsActions>
            )}
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 xl:grid-cols-[1.15fr_1fr_1fr]">
                <KbGaps />
                <Coverage />
                <LeftOut />
            </div>
        </>
    );
}
