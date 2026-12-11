import { createFileRoute } from "@tanstack/react-router";
import { CrashesPage } from "@/components/support/crashes/CrashesPage";
import { parseCrashTab, type CrashTab } from "@/components/support/crashes/data";

export const Route = createFileRoute("/support/crashes")({
    component: CrashesPage,
    validateSearch: (search: Record<string, unknown>): { tab?: CrashTab; project?: string; fingerprint?: string } => ({
        tab: parseCrashTab(search.tab),
        project: typeof search.project === "string" && search.project ? search.project : undefined,
        fingerprint: typeof search.fingerprint === "string" && search.fingerprint ? search.fingerprint : undefined,
    }),
});
