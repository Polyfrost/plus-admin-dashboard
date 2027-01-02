import { useState, type ReactNode } from "react";
import { Check, CircleCheck, Github, Megaphone, Plus, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { SupportError, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import { useTopBarItems } from "@/lib/support/crumbs";
import { categoryLabel } from "@/lib/support/copy";
import { ago, dateTime, until } from "@/lib/support/format";
import type { RuleMatch } from "@/lib/support/types";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ErrorNote, NotBuilt, QueryState, Spinner } from "@/components/support/shared";
import { CATEGORY_ONLY_NOTE, findProject, issueLabel, matchHasProblem, matchIsCategoryOnly, useProjectList, type IncidentView } from "@/components/support/incidents/fields";
import { BannerSwitch, IncidentStatusBadge, OutageBadge, useUpdateIncident } from "@/components/support/incidents/parts";
import { MarkFixedDialog } from "@/components/support/incidents/MarkFixedDialog";
import { AddTicketsDialog, IncidentTickets, PhoneIncidentTickets } from "@/components/support/incidents/IncidentTickets";

export function IncidentPage({ incidentId }: { incidentId: string }) {
    const access = useSupportAccess();
    useTopBarItems({ live: false, status: false });
    const incident = useSupportQuery<IncidentView>(["incident", incidentId], `/admin/support/incidents/${incidentId}`);
    const canEdit = access.manage;
    const [adding, setAdding] = useState(false);
    const notBuilt = incident.error instanceof SupportError && incident.error.notBuilt;

    return (
        <Page className="max-w-none gap-0 p-0 md:gap-4 md:p-6">
            <div className="md:hidden">
                <div className={incident.data ? undefined : "p-3"}>
                    <QueryState query={incident} what="Incident details" rows={2}>
                        {incident.data && <PhoneIncident incident={incident.data} canEdit={canEdit} onAdd={() => setAdding(true)} />}
                    </QueryState>
                </div>
                {notBuilt && <PhoneIncidentTickets incidentId={incidentId} canEdit={canEdit} />}
            </div>
            <div className="hidden md:contents">
            {notBuilt ? (
                <>
                    <NotBuilt what="Incident details" />
                    <IncidentTickets incidentId={incidentId} canEdit={canEdit} />
                </>
            ) : (
                <QueryState query={incident} what="Incident" rows={2}>
                    {incident.data && (
                        <Details incident={incident.data} canEdit={canEdit} admin={access.admin} onAdd={() => setAdding(true)} />
                    )}
                </QueryState>
            )}
            </div>
            <AddTicketsDialog incidentId={incidentId} open={adding} onOpenChange={setAdding} />
        </Page>
    );
}

function Details({
    incident,
    canEdit,
    admin,
    onAdd,
}: {
    incident: IncidentView;
    canEdit: boolean;
    admin: boolean;
    onAdd: () => void;
}) {
    const { projects } = useProjectList();
    const project = findProject(projects, incident.project_id);
    const [fixing, setFixing] = useState(false);
    const active = incident.status === "active";

    const counts = [
        typeof incident.ticket_count === "number" ? `${incident.ticket_count} ${incident.ticket_count === 1 ? "ticket" : "tickets"}` : null,
        incident.unresolved_count && incident.unresolved_count !== incident.ticket_count ? `${incident.unresolved_count} unresolved` : null,
        incident.unread_count ? `${incident.unread_count} with unread replies` : null,
    ].filter(Boolean);

    return (
        <>
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight break-words">
                        {incident.title}
                        {incident.outage && <OutageBadge />}
                    </h1>
                </div>
                {canEdit && (
                    <div className="flex flex-wrap items-center gap-2">
                        {incident.status !== "closed" && (
                            <Button variant="outline" onClick={onAdd}>
                                <Plus />
                                Add tickets
                            </Button>
                        )}
                        {active && (
                            <Button onClick={() => setFixing(true)}>
                                <Check />
                                Mark fixed
                            </Button>
                        )}
                    </div>
                )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
                <IncidentStatusBadge status={incident.status} />
                {active && <BannerSwitch incident={incident} canEdit={canEdit} showLabel />}
                {counts.length > 0 && <span className="text-xs text-muted-foreground">{counts.join(" · ")}</span>}
            </div>
            <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_520px]">
                <IncidentTickets incidentId={incident.id} canEdit={canEdit} total={incident.ticket_count} />
                <div className="flex min-w-0 flex-col gap-3">
                    {active && incident.github_issue_state === "closed_completed" && (
                        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 rounded-lg border bg-card px-2.5 py-2 text-sm">
                            <CircleCheck className="mt-0.5 size-4 text-primary" aria-hidden />
                            <p className="font-medium">
                                {issueLabel(incident.github_issue_url) ?? "The GitHub issue"} closed as completed
                                {incident.github_issue_closed_at ? ` ${relative(incident.github_issue_closed_at)}` : ""}
                            </p>
                            {canEdit ? (
                                <Button size="sm" className="row-span-2 self-center" onClick={() => setFixing(true)}>
                                    Mark fixed
                                </Button>
                            ) : (
                                <span className="row-span-2" />
                            )}
                            <p className="col-start-2 text-[13px] text-muted-foreground">
                                Mark the incident fixed once the fix is released. Nothing goes to players until you do.
                            </p>
                        </div>
                    )}
                    {active && incident.overflow_until && <Overflow incident={incident} admin={admin} />}
                    {active && !incident.outage && !incident.show_banner && (
                        <p className="text-xs text-muted-foreground">
                            The banner is off.
                            {incident.match && matchHasProblem(incident.match) &&
                                " Matching tickets still join and get the public message. Players just don't see the warning first."}
                        </p>
                    )}
                    <PublicMessage incident={incident} canEdit={canEdit && incident.status !== "closed"} />
                    <MessageCard icon={<Check className="size-3" aria-hidden />} title="Fix message">
                        {incident.fix_message ? (
                            <p className="whitespace-pre-wrap">{incident.fix_message}</p>
                        ) : (
                            <p className="text-muted-foreground">
                                Fixed in {project?.name ? `${project.name} ` : ""}
                                {"{version}"}. Update and it should be gone. Reply here if it isn't.
                            </p>
                        )}
                    </MessageCard>
                    <dl className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 rounded-xl bg-card p-3 text-[13px] leading-5 ring-1 ring-foreground/10">
                        <Fact label="Match">
                            <MatchSummary match={incident.match} />
                        </Fact>
                        <Fact label="GitHub issue">
                            {incident.github_issue_url ? (
                                <a
                                    href={incident.github_issue_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 break-all underline-offset-4 hover:underline"
                                >
                                    <Github className="size-3.5 shrink-0" aria-hidden />
                                    {issueLabel(incident.github_issue_url)}
                                </a>
                            ) : (
                                <span className="text-muted-foreground">None</span>
                            )}
                        </Fact>
                        <Fact label="Status post">
                            {incident.status_url ? (
                                <a
                                    href={incident.status_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="break-all text-primary underline-offset-4 hover:underline"
                                >
                                    {incident.status_url.replace(/^https?:\/\//, "")}
                                </a>
                            ) : (
                                <span className="text-muted-foreground">None</span>
                            )}
                        </Fact>
                        <Fact label="Created">
                            {incident.created_by_name ? `by ${incident.created_by_name}, ` : ""}
                            {ago(incident.created_at)}
                        </Fact>
                        {incident.fixed_at && (
                            <Fact label="Fixed">
                                {incident.fixed_in_version
                                    ? `In ${incident.fixed_mod_name ?? incident.fixed_mod_id ?? ""}${incident.fixed_mod_id || incident.fixed_mod_name ? " " : ""}${incident.fixed_in_version}, `
                                    : ""}
                                {dateTime(incident.fixed_at)}
                            </Fact>
                        )}
                    </dl>
                </div>
            </div>
            <MarkFixedDialog open={fixing} onOpenChange={setFixing} incident={incident} project={project} />
        </>
    );
}

function PhoneIncident({ incident, canEdit, onAdd }: { incident: IncidentView; canEdit: boolean; onAdd: () => void }) {
    const { projects } = useProjectList();
    const project = findProject(projects, incident.project_id);
    const [fixing, setFixing] = useState(false);
    const active = incident.status === "active";
    const counts = [
        typeof incident.ticket_count === "number" ? `${incident.ticket_count} ${incident.ticket_count === 1 ? "ticket" : "tickets"}` : null,
        incident.unread_count ? `${incident.unread_count} unread` : null,
    ].filter(Boolean);

    return (
        <>
            <div className="flex flex-col border-b p-3">
                <h1 className="flex flex-wrap items-center gap-1.5 text-sm font-semibold break-words">
                    {incident.title}
                    {incident.outage && <OutageBadge />}
                </h1>
                <div className="mt-1.5 flex items-center gap-1.5">
                    <IncidentStatusBadge status={incident.status} />
                    {counts.length > 0 && <span className="text-xs text-muted-foreground">{counts.join(" · ")}</span>}
                </div>
            </div>
            <PhoneIncidentTickets incidentId={incident.id} canEdit={canEdit} />
            <div className="flex flex-col gap-3 p-3">
                <PublicMessage incident={incident} canEdit={canEdit && incident.status !== "closed"} />
                {canEdit && incident.status !== "closed" && (
                    <div className="flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" onClick={onAdd}>
                            <Plus />
                            Add tickets
                        </Button>
                        {active && (
                            <Button size="sm" onClick={() => setFixing(true)}>
                                <Check />
                                Mark fixed
                            </Button>
                        )}
                    </div>
                )}
            </div>
            <MarkFixedDialog open={fixing} onOpenChange={setFixing} incident={incident} project={project} />
        </>
    );
}

function relative(iso: string): string {
    const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
    return ago(iso);
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</dd>
        </>
    );
}

function Code({ children }: { children: ReactNode }) {
    return <code className="rounded bg-muted px-[5px] font-mono text-xs leading-[18px] whitespace-nowrap">{children}</code>;
}

function MatchSummary({ match }: { match: RuleMatch | null | undefined }) {
    const parts: ReactNode[] = [];
    if (match?.categories?.length) parts.push(`Category ${match.categories.map(categoryLabel).join(" or ")}`);
    if (match?.keywords?.length) parts.push(`keywords ${match.keywords.join(", ")}`);
    if (match?.log_signatures?.length) {
        parts.push(
            <span key="log" className="inline-flex flex-wrap items-center gap-1">
                log
                {match.log_signatures.map((signature) => (
                    <Code key={signature}>{signature}</Code>
                ))}
            </span>,
        );
    }
    if (match?.log_mods?.length) {
        parts.push(
            <span key="mods" className="inline-flex flex-wrap items-center gap-1">
                mods <Code>{match.log_mods.join(", ")}</Code>
            </span>,
        );
    }
    if (parts.length === 0) return <span className="text-muted-foreground">No rule. Tickets join by hand only.</span>;
    return (
        <span className="flex flex-wrap items-center gap-x-1 gap-y-1">
            {parts.map((part, index) => (
                <span key={index} className="inline-flex flex-wrap items-center gap-1">
                    {part}
                    {index < parts.length - 1 && <span>·</span>}
                </span>
            ))}
            {match && matchIsCategoryOnly(match) && <span className="text-muted-foreground">{CATEGORY_ONLY_NOTE}</span>}
        </span>
    );
}

function MessageCard({
    icon,
    title,
    actions,
    children,
}: {
    icon: ReactNode;
    title: string;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className="flex min-w-0 flex-col rounded-[10px] border bg-card px-3 py-2.5 text-[13px] leading-[19px]">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                {icon}
                <h2>{title}</h2>
                {actions && <span className="ml-auto flex items-center gap-1 font-normal">{actions}</span>}
            </div>
            {children}
        </section>
    );
}

function PublicMessage({ incident, canEdit }: { incident: IncidentView; canEdit: boolean }) {
    const [draft, setDraft] = useState<string | null>(null);
    const update = useUpdateIncident();

    const save = () => {
        if (draft === null) return;
        update.mutate(
            { id: incident.id, body: { public_message: draft.trim() } },
            {
                onSuccess: () => {
                    toast.success("Public message saved. Tickets that join from now on get it.");
                    setDraft(null);
                },
            },
        );
    };

    return (
        <MessageCard
            icon={<Megaphone className="size-3" aria-hidden />}
            title="Public message"
            actions={
                canEdit &&
                draft === null && (
                    <Button variant="ghost" size="xs" className="-my-1" onClick={() => setDraft(incident.public_message)}>
                        Edit
                    </Button>
                )
            }
        >
            {draft === null ? (
                <p className="whitespace-pre-wrap">{incident.public_message}</p>
            ) : (
                <div className="flex flex-col gap-2">
                    <Textarea
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        maxLength={4000}
                        aria-label="Public message"
                        autoFocus
                    />
                    <p className="text-xs text-muted-foreground">Tickets already in the incident keep the message they got.</p>
                    <ErrorNote error={update.error} />
                    <div className="flex justify-end gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setDraft(null);
                                update.reset();
                            }}
                        >
                            Cancel
                        </Button>
                        <Button size="sm" onClick={save} disabled={!draft.trim() || update.isPending}>
                            {update.isPending && <Spinner />}
                            Save
                        </Button>
                    </div>
                </div>
            )}
        </MessageCard>
    );
}

function Overflow({ incident, admin }: { incident: IncidentView; admin: boolean }) {
    const confirm = useSupportMutation(
        (session, _: void) => supportRequest(session, "POST", `/admin/support/incidents/${incident.id}/overflow/confirm`),
        [["incident", incident.id], ["incidents"], ["feed"]],
    );
    const lapsed = !!incident.overflow_until && new Date(incident.overflow_until).getTime() <= Date.now();

    return (
        <div className="flex flex-col gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 sm:flex-row sm:items-center">
            <ShieldAlert className="size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
            <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">
                    {lapsed
                        ? `Overflow credits lapsed ${ago(incident.overflow_until)}`
                        : `Overflow credits on for another ${until(incident.overflow_until)}`}
                </p>
                <p className="text-muted-foreground">
                    {lapsed
                        ? "Frost can't use the overflow organization for this incident's tickets until an administrator confirms it again."
                        : "Frost uses the overflow organization for this incident's tickets while the plans are empty. It lapses unless an administrator confirms it again every 24 hours."}
                </p>
                <ErrorNote error={confirm.error} className="mt-1" />
            </div>
            {admin ? (
                <Button
                    size="sm"
                    variant="outline"
                    disabled={confirm.isPending}
                    onClick={() => confirm.mutate(undefined, { onSuccess: () => toast.success("Overflow confirmed for 24 hours.") })}
                >
                    {confirm.isPending && <Spinner />}
                    Re-confirm
                </Button>
            ) : (
                <span className="text-xs text-muted-foreground">Only an administrator can confirm it.</span>
            )}
        </div>
    );
}
