import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useRequiredMe } from "@/lib/session";
import { Perm, has } from "@/lib/permissions";
import { useAdminQuery } from "@/lib/store-api";
import { ApiError } from "@/lib/cosmetics-api";
import { LinkTabs, Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
    codesLabel,
    invalidateGiftCodes,
    useCsvExport,
    useGiftSearch,
    useRefetchWhile,
    type GiftCode,
    type GiftCodeGroup,
    type GiftSearch,
} from "@/components/gift-codes/api";
import { CodesTab } from "@/components/gift-codes/CodesTab";
import { GroupsTab } from "@/components/gift-codes/GroupsTab";
import { GiftCodeDialog } from "@/components/gift-codes/GiftCodeDialog";
import { AddCodesDialog, EditGroupDialog, GenerateCodesDialog } from "@/components/gift-codes/GroupDialogs";
import { GroupAnalyticsSheet } from "@/components/gift-codes/GroupAnalytics";

const TABS = [
    { id: "codes", label: "Codes" },
    { id: "groups", label: "Groups" },
] as const;

export const Route = createFileRoute("/gift-codes")({
    component: GiftCodes,
    validateSearch: (search: Record<string, unknown>): GiftSearch => {
        const text = (key: string) => {
            const value = search[key];
            if (typeof value === "string" && value) return value;
            if (typeof value === "number") return String(value);
            return undefined;
        };
        return {
            tab: TABS.find((tab) => tab.id === search.tab)?.id,
            q: text("q"),
            status: text("status"),
            group: text("group"),
            sort: text("sort"),
            kind: text("kind"),
            recipient: text("recipient"),
            page: Number.isInteger(Number(search.page)) && Number(search.page) > 1 ? Number(search.page) : undefined,
        };
    },
});

type Dialog =
    | { kind: "code"; code?: GiftCode }
    | { kind: "generate" }
    | { kind: "edit-group"; group: GiftCodeGroup }
    | { kind: "add-codes"; group: GiftCodeGroup }
    | { kind: "analytics"; group: GiftCodeGroup };

const generationToast = (group: GiftCodeGroup) => `generate-${group.id}`;

interface Watch {
    group: GiftCodeGroup;
    added: number;
}

function GenerationWatcher({
    group,
    onDone,
    onSettled,
}: {
    group: GiftCodeGroup;
    onDone: (group: GiftCodeGroup) => void;
    onSettled: (id: number) => void;
}) {
    const queryClient = useQueryClient();
    const watched = useAdminQuery<GiftCodeGroup>(`/v1/admin/gift-code-groups/${group.id}`);
    const refused =
        watched.error instanceof ApiError && watched.error.status >= 400 && watched.error.status < 500 && ![408, 429].includes(watched.error.status)
            ? watched.error.status
            : null;
    useRefetchWhile(refused === null, watched.refetch);
    const settled = useRef(false);
    const [startedAt] = useState(Date.now);

    useEffect(() => {
        if (settled.current) return;
        if (refused === 404) {
            settled.current = true;
            toast.info(`${group.name} was deleted before all its codes were made`, { id: generationToast(group), duration: 8000 });
            onSettled(group.id);
        } else if (refused !== null) {
            settled.current = true;
            toast.warning(`Couldn't check on ${group.name}`, {
                id: generationToast(group),
                description: "Its codes may still be in the works. Check the Groups tab.",
                duration: 8000,
            });
            onSettled(group.id);
        } else if (watched.data?.id === group.id && watched.dataUpdatedAt >= startedAt && watched.data.pending_codes === 0) {
            settled.current = true;
            invalidateGiftCodes(queryClient);
            onDone(watched.data);
            onSettled(group.id);
        }
    });

    const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => {
        clearTimeout(leaving.current);
        return () => {
            if (settled.current) return;
            leaving.current = setTimeout(() =>
                toast.info(`${group.name} is still being made`, {
                    id: generationToast(group),
                    description: "Its progress shows on the Groups tab.",
                    duration: 8000,
                }),
            );
        };
    }, [group]);

    return null;
}

function GiftCodes() {
    const { search, show } = useGiftSearch();
    const tab = search.tab ?? "codes";
    const csv = useCsvExport();
    const [dialog, setDialog] = useState<Dialog | null>(null);
    const close = () => setDialog(null);
    const canViewAnalytics = has(useRequiredMe().permissions, Perm.VIEW_ANALYTICS);
    const groupActions = {
        onEditGroup: (group: GiftCodeGroup) => setDialog({ kind: "edit-group", group }),
        onAddCodes: (group: GiftCodeGroup) => setDialog({ kind: "add-codes", group }),
        onAnalytics: canViewAnalytics ? (group: GiftCodeGroup) => setDialog({ kind: "analytics", group }) : undefined,
    };

    const queryClient = useQueryClient();
    useEffect(() => () => invalidateGiftCodes(queryClient), [queryClient]);

    const [watching, setWatching] = useState<Watch[]>([]);
    const watch = (group: GiftCodeGroup, added: number) => {
        toast.loading(`Making ${codesLabel(added)} in ${group.name}`, {
            id: generationToast(group),
            description: "You can export them once they're all made.",
        });
        setWatching((all) => [...all.filter((one) => one.group.id !== group.id), { group, added }]);
    };

    const announce = (group: GiftCodeGroup, added: number) =>
        toast.success(`Created ${codesLabel(added)} in ${group.name}`, {
            id: generationToast(group),
            description: undefined,
            duration: 15000,
            action: {
                label: "Export CSV",
                onClick: () => void csv.run(new URLSearchParams({ group_id: String(group.id) })),
            },
        });


    return (
        <Page>
            <PageHeader
                title="Gift codes"
                description="Codes players redeem for rewards. Each player can redeem a code once. Generate a group when you need lots of codes to hand out."
                actions={
                    <>
                        <Button variant="outline" onClick={() => setDialog({ kind: "generate" })}>
                            <Sparkles />
                            Generate codes
                        </Button>
                        <Button onClick={() => setDialog({ kind: "code" })}>
                            <Plus />
                            New gift code
                        </Button>
                    </>
                }
            />
            <LinkTabs to="/gift-codes" tabs={TABS} active={tab} />

            {tab === "codes" ? (
                <CodesTab
                    onNewCode={() => setDialog({ kind: "code" })}
                    onGenerate={() => setDialog({ kind: "generate" })}
                    onEditCode={(code) => setDialog({ kind: "code", code })}
                    {...groupActions}
                />
            ) : (
                <GroupsTab onGenerate={() => setDialog({ kind: "generate" })} {...groupActions} />
            )}

            {watching.map(({ group, added }) => (
                <GenerationWatcher
                    key={group.id}
                    group={group}
                    onDone={(done) => announce(done, added)}
                    onSettled={(id) => setWatching((all) => all.filter((one) => one.group.id !== id))}
                />
            ))}
            {dialog?.kind === "code" && <GiftCodeDialog initial={dialog.code} onClose={close} />}
            {dialog?.kind === "generate" && (
                <GenerateCodesDialog
                    onClose={close}
                    onCreated={(group) => {
                        close();
                        show({ tab: "codes", group: String(group.id) });
                        if (group.pending_codes > 0) watch(group, group.codes + group.pending_codes);
                        else announce(group, group.codes);
                    }}
                />
            )}
            {dialog?.kind === "edit-group" && <EditGroupDialog group={dialog.group} onClose={close} />}
            {dialog?.kind === "add-codes" && <AddCodesDialog group={dialog.group} onClose={close} onBackground={watch} />}
            {dialog?.kind === "analytics" && <GroupAnalyticsSheet groupId={dialog.group.id} name={dialog.group.name} onClose={close} />}
        </Page>
    );
}
