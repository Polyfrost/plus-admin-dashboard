import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useCatalog } from "@/lib/store-api";
import { cn } from "@/lib/utils";
import { Page, PageHeader } from "@/components/page";
import { Badge, ErrorBanner, IconAction, Table, inputClass } from "@/components/store/shared";
import { Chip, Count } from "@/components/cosmetics/CosmeticPicker";
import { SetForm } from "@/components/sets/SetForm";
import { EffectUpload } from "@/components/sets/EffectUpload";
import { TestCombo } from "@/components/sets/TestCombo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    boundaryDelay,
    requirementLabel,
    useDeleteSet,
    useSets,
    windowStatus,
    type CatalogWithKeys,
    type SetInfo,
    type WindowStatus,
} from "@/lib/sets-api";
import { CountFailed, plural, useImpact } from "@/components/impact";

type Tab = "details" | "effect";

interface Filters {
    q?: string;
    status?: WindowStatus;
    /** The set open in the editor. */
    open?: number;
    tab?: Tab;
}

export const Route = createFileRoute("/sets")({
    component: Sets,
    validateSearch: (search: Record<string, unknown>): Filters => ({
        q: typeof search.q === "string" && search.q ? search.q : undefined,
        status: ["always", "live", "scheduled", "ended"].includes(search.status as string) ? (search.status as WindowStatus) : undefined,
        open: Number.isInteger(Number(search.open)) && search.open !== undefined && search.open !== "" ? Number(search.open) : undefined,
        tab: search.tab === "effect" ? "effect" : undefined,
    }),
});

const STATUS = {
    always: { tone: "green", label: "Always on" },
    live: { tone: "green", label: "Live" },
    scheduled: { tone: "blue", label: "Scheduled" },
    ended: { tone: "gray", label: "Ended" },
} as const;

function formatWindow(set: SetInfo): string {
    const from = set.active_from ? new Date(set.active_from).toLocaleString() : null;
    const until = set.active_until ? new Date(set.active_until).toLocaleString() : null;
    if (from && until) return `${from} → ${until}`;
    if (from) return `From ${from}`;
    if (until) return `Until ${until}`;
    return "No time limit";
}

function useWindowClock(sets: SetInfo[] | undefined): number {
    const [now, setNow] = useState(() => Date.now());
    const [seen, setSeen] = useState(sets);
    if (seen !== sets) {
        setSeen(sets);
        setNow(Date.now());
    }
    useEffect(() => {
        const delay = boundaryDelay(sets ?? []);
        if (delay === null) return;
        const timer = setTimeout(() => setNow(Date.now()), delay);
        return () => clearTimeout(timer);
    }, [sets, now]);
    return now;
}

function Sets() {
    const filters = Route.useSearch();
    const navigate = Route.useNavigate();
    const set = (patch: Partial<Filters>) => navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true, resetScroll: false });
    const sets = useSets();
    const catalog = useCatalog();
    const data = catalog.data as CatalogWithKeys | undefined;
    const now = useWindowClock(sets.data);
    const [creating, setCreating] = useState(false);
    const [deleting, setDeleting] = useState<SetInfo | null>(null);

    const all = sets.data ?? [];
    const needle = (filters.q ?? "").trim().toLowerCase();
    const searched = all.filter(
        (item) =>
            !needle ||
            `${item.name} #${item.id} ${item.requirements.map((requirement) => requirementLabel(data, requirement)).join(" ")}`
                .toLowerCase()
                .includes(needle),
    );
    const shown = searched
        .filter((item) => !filters.status || windowStatus(item, now) === filters.status)
        .sort((a, b) => b.priority - a.priority || a.id - b.id);
    const counts = (status: WindowStatus) => searched.filter((item) => windowStatus(item, now) === status).length;
    const editing = all.find((item) => item.id === filters.open);

    return (
        <Page>
            <PageHeader
                title="Sets"
                description="A set is a group of cosmetics that gives an extra effect when a player wears all of them together. Sets are secret: players find them by trying outfits. Up to two apply at once, highest priority first, then the oldest."
                actions={
                    <Button onClick={() => setCreating(true)}>
                        <Plus />
                        New set
                    </Button>
                }
            />

            <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-56 flex-1">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                        <input
                            type="search"
                            value={filters.q ?? ""}
                            onChange={(event) => set({ q: event.target.value || undefined })}
                            placeholder="Search by name, ID or cosmetic…"
                            aria-label="Search sets"
                            className={cn(inputClass, "pl-8")}
                        />
                    </div>
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status">
                    <Chip active={!filters.status} onClick={() => set({ status: undefined })}>
                        All <Count>{searched.length}</Count>
                    </Chip>
                    {(Object.keys(STATUS) as WindowStatus[]).map((status) => (
                        <Chip key={status} active={filters.status === status} onClick={() => set({ status: filters.status === status ? undefined : status })}>
                            {STATUS[status].label} <Count>{counts(status)}</Count>
                        </Chip>
                    ))}
                </div>
            </div>

            <ErrorBanner error={sets.error ?? catalog.error} />
            {sets.isPending ? (
                <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading sets">
                    {Array.from({ length: 4 }, (_, i) => (
                        <Skeleton key={i} className="h-14 rounded-xl" />
                    ))}
                </div>
            ) : (
                <Table
                    headers={["Name", "Requirements", "Priority", "Window", "Effect", ""]}
                    empty={!shown.length}
                    emptyText={all.length ? "No set matches these filters." : "No sets yet. Make the first one with New set."}
                >
                    {shown.map((item) => {
                        const status = STATUS[windowStatus(item, now)];
                        return (
                            <tr key={item.id}>
                                <td>
                                    <button
                                        type="button"
                                        onClick={() => set({ open: item.id, tab: undefined })}
                                        className="rounded text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                    >
                                        {item.name}
                                    </button>
                                    <div className="text-xs text-muted-foreground">#{item.id}</div>
                                </td>
                                <td className="max-w-sm text-muted-foreground">
                                    <ul className="flex flex-col gap-0.5">
                                        {item.requirements.map((requirement, index) => (
                                            <li key={index} className="truncate">
                                                {requirementLabel(data, requirement)}
                                            </li>
                                        ))}
                                    </ul>
                                </td>
                                <td className="tabular-nums">{item.priority}</td>
                                <td>
                                    <Badge tone={status.tone}>{status.label}</Badge>
                                    <div className="mt-1 text-xs text-muted-foreground">{formatWindow(item)}</div>
                                </td>
                                <td>
                                    {item.effect_url ? (
                                        <a href={item.effect_url} className="text-sm text-primary hover:underline">
                                            Download
                                        </a>
                                    ) : item.effect_asset_id != null ? (
                                        <span className="text-xs text-muted-foreground">Asset #{item.effect_asset_id}</span>
                                    ) : (
                                        <Badge tone="amber">None</Badge>
                                    )}
                                </td>
                                <td>
                                    <div className="flex items-center justify-end gap-1">
                                        <IconAction label={`Edit ${item.name}`} onClick={() => set({ open: item.id, tab: undefined })}>
                                            <Pencil />
                                        </IconAction>
                                        <IconAction label={`Delete ${item.name}`} onClick={() => setDeleting(item)} className="hover:text-destructive">
                                            <Trash2 />
                                        </IconAction>
                                    </div>
                                </td>
                            </tr>
                        );
                    })}
                </Table>
            )}

            <Card>
                <CardHeader>
                    <CardTitle>Test a combo</CardTitle>
                    <CardDescription>
                        Pick cosmetics to see which sets they'd complete right now. They have to fit one per slot. Hidden cosmetics count too, and
                        nobody has to own them. Nothing is saved.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <TestCombo sets={all} catalog={data} />
                </CardContent>
            </Card>

            <Dialog open={creating} onOpenChange={setCreating}>
                <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>New set</DialogTitle>
                        <DialogDescription>Players see the name when they first complete it.</DialogDescription>
                    </DialogHeader>
                    {creating && <SetForm catalog={data} onSaved={() => setCreating(false)} />}
                </DialogContent>
            </Dialog>

            <Sheet open={!!editing} onOpenChange={(open) => !open && set({ open: undefined, tab: undefined })}>
                <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-3xl">
                    {editing && (
                        <>
                            <SheetHeader className="border-b">
                                <SheetTitle className="text-xl">{editing.name}</SheetTitle>
                                <SheetDescription>
                                    #{editing.id} · {STATUS[windowStatus(editing, now)].label} · {formatWindow(editing)}
                                </SheetDescription>
                            </SheetHeader>
                            <Tabs value={filters.tab ?? "details"} onValueChange={(tab) => set({ tab: tab === "effect" ? "effect" : undefined })} className="gap-4 p-4">
                                <TabsList>
                                    <TabsTrigger value="details">Details</TabsTrigger>
                                    <TabsTrigger value="effect">Effect</TabsTrigger>
                                </TabsList>
                                <TabsContent value="details">
                                    <SetForm key={editing.id} initial={editing} catalog={data} />
                                </TabsContent>
                                <TabsContent value="effect">
                                    <EffectUpload key={editing.id} set={editing} />
                                </TabsContent>
                            </Tabs>
                        </>
                    )}
                </SheetContent>
            </Sheet>

            {deleting && <DeleteSetDialog target={deleting} onClose={() => setDeleting(null)} onDeleted={() => filters.open === deleting.id && set({ open: undefined })} />}
        </Page>
    );
}

function DeleteSetDialog({ target, onClose, onDeleted }: { target: SetInfo; onClose: () => void; onDeleted: () => void }) {
    const remove = useDeleteSet();
    const impact = useImpact("deleteCosmeticSet", target.id, () => ({ body: { id: target.id } }), true);
    const discoveries = impact.number("discoveries");
    return (
        <AlertDialog open onOpenChange={(open) => !open && onClose()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete {target.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                        {impact.counting
                            ? "Counting who found it."
                            : discoveries === undefined
                              ? "This also wipes every player's discovery of this set. It can't be undone."
                              : discoveries === 0
                                ? "Nobody has found it yet. It can't be undone."
                                : `This also wipes the discovery of it for ${plural(discoveries, "player", "players")}. It can't be undone.`}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {impact.failed && <CountFailed label="Couldn't count who found it." onRetry={impact.retry} />}
                <ErrorBanner error={remove.error} />
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                        variant="destructive"
                        disabled={remove.isPending || impact.counting || impact.failed}
                        onClick={(event) => {
                            event.preventDefault();
                            remove.mutate(target.id, {
                                onSuccess: () => {
                                    toast.success(`${target.name} deleted`);
                                    onDeleted();
                                    onClose();
                                },
                            });
                        }}
                    >
                        <Trash2 />
                        {remove.isPending ? "Deleting…" : "Delete"}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
