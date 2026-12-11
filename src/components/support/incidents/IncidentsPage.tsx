import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Archive, Check, Ellipsis, ExternalLink, Megaphone, Pencil, Plus, Siren } from "lucide-react";
import { useSupportAccess } from "@/lib/support/access";
import { ago } from "@/lib/support/format";
import type { IncidentStatus } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryState } from "@/components/support/shared";
import {
    Sparkline,
    findProject,
    projectLabel,
    shortDay,
    useCandidates,
    useIncidentList,
    useProjectList,
    type IncidentView,
} from "@/components/support/incidents/fields";
import { BannerSwitch, IncidentStatusBadge, OutageBadge } from "@/components/support/incidents/parts";
import { Candidates } from "@/components/support/incidents/Candidates";
import { IncidentForm } from "@/components/support/incidents/IncidentForm";
import { MarkFixedDialog } from "@/components/support/incidents/MarkFixedDialog";
import { CloseIncidentDialog } from "@/components/support/incidents/CloseIncidentDialog";

export type IncidentTab = IncidentStatus | "all";

export const INCIDENT_TABS: IncidentTab[] = ["active", "fixed", "closed", "all"];

const LABELS: Record<IncidentTab, string> = { active: "Active", fixed: "Fixed", closed: "Closed", all: "All" };

const EMPTY: Record<IncidentTab, string> = {
    active: "No active incidents",
    fixed: "No fixed incidents",
    closed: "No closed incidents",
    all: "No incidents yet",
};

function createdLabel(iso: string): string {
    return Date.now() - new Date(iso).getTime() < 3 * 86_400_000 ? ago(iso) : shortDay(iso);
}

export function IncidentsPage({ tab, onTab }: { tab: IncidentTab; onTab: (tab: IncidentTab) => void }) {
    const access = useSupportAccess();
    const list = useIncidentList();
    const { projects } = useProjectList();
    const { candidates } = useCandidates(access.view || access.manage);
    const [creating, setCreating] = useState(false);
    const [fixing, setFixing] = useState<IncidentView | null>(null);
    const [editing, setEditing] = useState<IncidentView | null>(null);
    const [closing, setClosing] = useState<IncidentView | null>(null);

    const counts = useMemo(() => {
        const result: Record<IncidentTab, number> = { active: 0, fixed: 0, closed: 0, all: list.incidents.length };
        for (const incident of list.incidents) result[incident.status] += 1;
        return result;
    }, [list.incidents]);

    const shown = useMemo(
        () =>
            list.incidents
                .filter((incident) => tab === "all" || incident.status === tab)
                .sort((a, b) => b.created_at.localeCompare(a.created_at)),
        [list.incidents, tab],
    );

    const bare = list.isSuccess && counts.all === 0 && candidates.length === 0;
    const tabs = INCIDENT_TABS.filter((item) => item !== "all" || counts.all > 0 || tab === "all");
    const countFor = (item: IncidentTab) => (item === "active" ? counts.active : item === "fixed" && counts.fixed > 0 ? counts.fixed : null);

    return (
        <Page className="min-h-full max-w-none gap-4">
            {!bare && (
                <PageHeader
                    title="Incidents"
                    description="One known problem many tickets share. Answer them all at once."
                    actions={
                        access.manage && (
                            <Button onClick={() => setCreating(true)}>
                                <Plus />
                                New incident
                            </Button>
                        )
                    }
                />
            )}
            {!bare && (access.view || access.manage) && <Candidates canEdit={access.manage} />}
            {list.isPending ? (
                <LoadingList />
            ) : (
            <>
            <div className="flex flex-wrap items-center gap-3">
                <Tabs value={tab} onValueChange={(value) => onTab(value as IncidentTab)} className={cn(bare && "w-full")}>
                    <TabsList className={cn(bare && "w-full justify-start")}>
                        {tabs.map((item) => (
                            <TabsTrigger key={item} value={item} className={cn("gap-1.5 px-2.5", bare && "flex-none")}>
                                {LABELS[item]}
                                {countFor(item) !== null && (
                                    <span className="text-xs text-muted-foreground tabular-nums in-data-active:text-foreground">{countFor(item)}</span>
                                )}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </Tabs>
                {!bare && (
                    <p className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Megaphone className="size-3 shrink-0" aria-hidden />
                        The banner warns players before they send. With it off, matching tickets still join and get the message
                    </p>
                )}
            </div>
            <QueryState
                query={list}
                what="Incidents"
                isEmpty={shown.length === 0}
                empty={null}
            >
                {shown.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
                        <div className="flex flex-col items-center gap-2">
                            <span className="grid size-8 place-items-center rounded-lg bg-muted">
                                <Siren className="size-4" aria-hidden />
                            </span>
                            <div>
                                <p className="text-sm font-medium tracking-tight">{EMPTY[tab]}</p>
                                <p className="mt-1 max-w-[360px] text-sm text-muted-foreground">
                                    When many tickets share one problem, make it an incident and answer them all at once.
                                </p>
                            </div>
                        </div>
                        {access.manage && (
                            <Button size="sm" onClick={() => setCreating(true)}>
                                <Plus />
                                New incident
                            </Button>
                        )}
                    </div>
                ) : (
                    <div className="overflow-x-auto rounded-xl border bg-card">
                        <table className="w-full min-w-[960px] table-fixed border-collapse text-sm">
                            <colgroup>
                                <col />
                                <col className="w-[100px]" />
                                <col className="w-[200px]" />
                                <col className="w-[130px]" />
                                <col className="w-[150px]" />
                                <col className="w-[100px]" />
                                <col className="w-[100px]" />
                                <col className="w-14" />
                            </colgroup>
                            <thead>
                                <tr className="border-b text-left text-[13px] font-medium whitespace-nowrap [&>th]:h-10 [&>th]:px-2 [&>th]:font-medium [&>th:first-child]:pl-4 [&>th:last-child]:pr-4">
                                    <th>Incident</th>
                                    <th>Status</th>
                                    <th>Show banner</th>
                                    <th>Tickets</th>
                                    <th>Tickets per hour, 8 h</th>
                                    <th>Created</th>
                                    <th>Fixed in</th>
                                    <th>
                                        <span className="sr-only">Actions</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {shown.map((incident) => (
                                    <IncidentRow
                                        key={incident.id}
                                        incident={incident}
                                        project={projectLabel(projects, incident.project_id)}
                                        canEdit={access.manage}
                                        onFix={() => setFixing(incident)}
                                        onEdit={() => setEditing(incident)}
                                        onClose={() => setClosing(incident)}
                                    />
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </QueryState>
            </>
            )}
            <IncidentForm open={creating} onOpenChange={setCreating} />
            {fixing && (
                <MarkFixedDialog
                    open
                    onOpenChange={(open) => !open && setFixing(null)}
                    incident={fixing}
                    project={findProject(projects, fixing.project_id)}
                />
            )}
            <IncidentForm open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} incident={editing ?? undefined} />
            {closing && <CloseIncidentDialog open onOpenChange={(open) => !open && setClosing(null)} incident={closing} />}
        </Page>
    );
}

function LoadingList() {
    return (
        <div role="status" aria-label="Loading incidents" className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
                <Skeleton className="h-7 w-[120px] rounded-md" />
                <Skeleton className="h-7 w-[90px] rounded-md" />
            </div>
            <div className="overflow-hidden rounded-xl border bg-card">
                {[0, 1, 2, 3, 4].map((row) => (
                    <div key={row} className="flex items-center gap-3.5 border-b px-3.5 py-3 last:border-b-0">
                        <Skeleton className="h-3.5 w-[170px] rounded-md" />
                        <Skeleton className="h-[18px] w-[50px] rounded-md" />
                        <span className="ml-auto" />
                        <Skeleton className="h-5 w-20 rounded-md" />
                        <Skeleton className="h-3.5 w-[30px] rounded-md" />
                    </div>
                ))}
            </div>
        </div>
    );
}

function IncidentRow({
    incident,
    project,
    canEdit,
    onFix,
    onEdit,
    onClose,
}: {
    incident: IncidentView;
    project: string;
    canEdit: boolean;
    onFix: () => void;
    onEdit: () => void;
    onClose: () => void;
}) {
    const navigate = useNavigate();
    const closed = incident.status === "closed";
    const active = incident.status === "active";
    const fixedIn = incident.fixed_in_version
        ? incident.fixed_mod_id
            ? `${incident.fixed_mod_id} ${incident.fixed_in_version}`
            : incident.fixed_in_version
        : null;
    const open = () => void navigate({ to: "/support/incidents/$incidentId", params: { incidentId: incident.id } });

    return (
        <tr className="border-b last:border-b-0 hover:bg-muted/30 [&>td]:px-2 [&>td]:py-1.5 [&>td]:align-middle [&>td:first-child]:pl-4 [&>td:last-child]:pr-4">
            <td className={cn("min-w-0", closed && "opacity-55")}>
                <div className="flex min-w-0 flex-col gap-px">
                    <span className="flex min-w-0 items-center gap-1.5">
                        <Link
                            to="/support/incidents/$incidentId"
                            params={{ incidentId: incident.id }}
                            className="truncate font-medium hover:underline"
                        >
                            {incident.title}
                        </Link>
                        {incident.outage && <OutageBadge />}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{project}</span>
                </div>
            </td>
            <td className={cn(closed && "opacity-55")}>
                <IncidentStatusBadge status={incident.status} />
            </td>
            <td className={cn("whitespace-nowrap", closed && "opacity-55")}>
                {active ? <BannerSwitch incident={incident} canEdit={canEdit} showLabel={false} /> : <span className="text-muted-foreground">–</span>}
            </td>
            <td className={cn("tabular-nums", closed && "opacity-55")}>
                <span className="flex items-center gap-1.5">
                    {incident.ticket_count ?? "–"}
                    {!!incident.unread_count && (
                        <span className="inline-flex h-5 items-center gap-1 rounded-full bg-primary/15 px-2 text-xs font-medium whitespace-nowrap text-primary">
                            <span className="size-1.5 rounded-full bg-current" aria-hidden />
                            {incident.unread_count} replied
                        </span>
                    )}
                </span>
            </td>
            <td className={cn(closed && "opacity-55")}>
                <Sparkline values={incident.hourly} />
            </td>
            <td className={cn("whitespace-nowrap text-muted-foreground", closed && "opacity-55")}>{createdLabel(incident.created_at)}</td>
            <td className={cn("whitespace-nowrap", closed && "opacity-55")}>
                {fixedIn ? <span className="tabular-nums">{fixedIn}</span> : <span className="text-muted-foreground">–</span>}
            </td>
            <td className="text-right">
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-xs" aria-label={`More for ${incident.title}`}>
                            <Ellipsis />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={open}>
                            <ExternalLink />
                            Open
                        </DropdownMenuItem>
                        {canEdit && active && (
                            <DropdownMenuItem onSelect={onFix}>
                                <Check />
                                Mark fixed
                            </DropdownMenuItem>
                        )}
                        {canEdit && (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={onEdit}>
                                    <Pencil />
                                    Edit incident
                                </DropdownMenuItem>
                                {!closed && (
                                    <DropdownMenuItem onSelect={onClose}>
                                        <Archive />
                                        Close incident
                                    </DropdownMenuItem>
                                )}
                            </>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            </td>
        </tr>
    );
}
