import { useMemo, useState } from "react";
import { ArrowRightLeft, ChevronRight, CircleAlert, Clock, Info, Users } from "lucide-react";
import { SupportError, supportRequest, ticketPath } from "@/lib/support/api";
import { isMe, type SupportAccess } from "@/lib/support/access";
import { ago } from "@/lib/support/format";
import type { Project, StaffMember, TicketDetail } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { StaffAvatar } from "@/components/support/queue/TicketRows";
import { useStaff } from "@/components/support/queue/data";
import { useWaitSettings } from "@/components/support/settings/agent/data";
import { useTicket } from "@/components/support/ticket/context";
import { TkBadge } from "@/components/support/ticket/ui";
import { useAction, useNow, useProjects } from "@/components/support/ticket/sidebar/common";
import { escalationSteps, nameOf, useStaffNames } from "@/components/support/ticket/sidebar/escalation";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { shortDay } from "@/components/support/ticket/sidebar/ui";

type Target = { kind: "user"; id: number } | { kind: "project"; id: string };

interface Person {
    id: number;
    name: string;
    away: string | null;
    asked: string | null;
    first: boolean;
}

interface Group {
    project: Project;
    primary: boolean;
    people: Person[];
}

interface Failure {
    code: string | null;
    target: string;
}

function askedTimes(ticket: TicketDetail): Map<number, string> {
    const times = new Map<number, string>();
    if (ticket.escalated_to && ticket.escalated_at) times.set(ticket.escalated_to.id, ticket.escalated_at);
    for (const event of escalationSteps(ticket)) {
        const id = Number(event.data.notified_user_id);
        if (Number.isInteger(id) && id > 0) times.set(id, event.created_at);
    }
    return times;
}

function awayText(members: StaffMember[] | undefined, awayUntil: Map<number, string>, id: number, now: number): string | null {
    const member = members?.find((item) => item.id === id);
    const until = awayUntil.get(id) ?? member?.away_until;
    if (until && new Date(until).getTime() > now) return `Away until ${shortDay(until)}`;
    return member?.away ? "Away" : null;
}

function clearedBy(ticket: TicketDetail): string | null {
    for (let index = ticket.events.length - 1; index >= 0; index--) {
        const event = ticket.events[index];
        if (event.kind === "escalate" && event.data.action === "cleared") return event.actor_name ?? null;
    }
    return null;
}

export function nobodyElse(projects: Project[], access: SupportAccess): { title: string; body: string } {
    if (projects.length === 0) {
        return { title: "This ticket has no project.", body: "Pick the project whose maintainers should answer." };
    }
    const names = projects.map((project) => project.name).join(" and ");
    const mine = projects.some((project) => project.maintainer_ids.some((id) => isMe(access, id)));
    return {
        title: mine ? `You're the only maintainer of ${names}.` : `${names} ${projects.length === 1 ? "has" : "have"} no maintainers.`,
        body: `The ticket is already with ${names}, so passing it there again would ask nobody new. To get someone else there, add them as a maintainer in Support settings, Projects. Or pick another project below.`,
    };
}

export function PassToDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket, access, refresh } = useTicket();
    const action = useAction();
    const projects = useProjects();
    const staff = useStaff(open && access.view);
    const waits = useWaitSettings(open && access.view);
    const names = useStaffNames(ticket, open && access.view);
    const now = useNow();
    const [target, setTarget] = useState<Target | null>(null);
    const [note, setNote] = useState("");
    const [expanded, setExpanded] = useState(false);
    const [failure, setFailure] = useState<Failure | null>(null);

    const list = useMemo(() => (projects.data ?? []).filter((project) => !project.archived), [projects.data]);
    const primary = list.find((project) => project.id === ticket.project_ids[0]) ?? null;

    const members = staff.data?.items;
    const awayUntil = useMemo(() => {
        const map = new Map<number, string>();
        for (const project of projects.data ?? []) {
            for (const maintainer of project.maintainers ?? []) {
                if (maintainer.away_until) map.set(maintainer.id, maintainer.away_until);
            }
        }
        return map;
    }, [projects.data]);
    const awayOf = (id: number) => awayText(members, awayUntil, id, now);
    const clockHours = waits.data?.escalation.next_after_hours;

    const asked = useMemo(() => askedTimes(ticket), [ticket]);

    const groups = useMemo(() => {
        const seen = new Set<number>();
        const result: Group[] = [];
        ticket.project_ids.forEach((projectId, index) => {
            const project = list.find((item) => item.id === projectId);
            if (!project) return;
            const people: Person[] = [];
            let first = false;
            for (const id of project.maintainer_ids) {
                if (seen.has(id) || isMe(access, id, names.get(id))) continue;
                seen.add(id);
                const away = awayText(members, awayUntil, id, now);
                const askedAt = asked.get(id) ?? null;
                const isFirst = !first && !away && !askedAt;
                if (isFirst) first = true;
                people.push({ id, name: nameOf(names, id, `#${id}`), away, asked: askedAt, first: isFirst });
            }
            if (people.length > 0) result.push({ project, primary: index === 0, people });
        });
        return result;
    }, [ticket.project_ids, list, names, access, asked, members, awayUntil, now]);

    const nobody = nobodyElse(
        list.filter((project) => ticket.project_ids.includes(project.id)),
        access,
    );
    const count = groups.reduce((total, group) => total + group.people.length, 0);
    const otherProjects = list.filter((project) => project.id !== primary?.id);
    const pickedProject = target?.kind === "project" ? list.find((project) => project.id === target.id) : undefined;
    const pickedPerson = target?.kind === "user" ? groups.flatMap((group) => group.people).find((person) => person.id === target.id) : undefined;
    const reachable = (project: Project) => project.maintainer_ids.filter((id) => !awayOf(id));
    const firstOf = (project: Project) => {
        const id = reachable(project)[0];
        return id === undefined ? null : nameOf(names, id, `#${id}`);
    };
    const linkedToPrimary = !!primary && (ticket.issues ?? []).some((issue) => issue.project_id === primary.id);
    const targetName = pickedPerson?.name ?? pickedProject?.name ?? null;
    const clockFor = pickedPerson?.name ?? (pickedProject ? firstOf(pickedProject) : null);
    const collapsed = target?.kind === "project" && !expanded;

    const close = (next: boolean) => {
        if (!next) {
            setTarget(null);
            setNote("");
            setExpanded(false);
            setFailure(null);
            action.setError(null);
        }
        onOpenChange(next);
    };

    const pick = (next: Target) => {
        setTarget(next);
        setFailure(null);
        action.setError(null);
    };

    const submit = async () => {
        if (!target || !targetName) return;
        setFailure(null);
        const body = {
            ...(target.kind === "user" ? { user_id: target.id } : { project_id: target.id }),
            ...(note.trim() ? { note: note.trim() } : {}),
        };
        const result = await action.run(
            "pass",
            (session) => supportRequest(session, "POST", ticketPath(ticket.id, "/escalate/pass"), body),
            [["projects"]],
        );
        if (result.ok) {
            close(false);
            return;
        }
        const code = result.error instanceof SupportError ? result.error.code : null;
        if (code === "no_maintainers" || code === "not_maintainer" || code === "not_escalated" || code === "maintainer_away") {
            action.setError(null);
            setFailure({ code, target: targetName });
            if (code === "not_escalated") void refresh();
            if (code === "maintainer_away" || code === "no_maintainers") {
                void projects.refetch();
                if (access.view) void staff.refetch();
            }
        }
    };

    const failureText = (): { title: string; body: string } | null => {
        if (!failure) return null;
        if (failure.code === "no_maintainers") {
            return { title: `${failure.target} has nobody to ask`, body: "No maintainers are listed, or they're all away." };
        }
        if (failure.code === "maintainer_away") {
            return { title: `${failure.target} is away`, body: "They can't be asked until they're back. Pick someone else." };
        }
        if (failure.code === "not_maintainer") {
            return { title: `${failure.target} no longer maintains these projects`, body: "The list changed. Pick someone else." };
        }
        const who = clearedBy(ticket);
        return {
            title: "This ticket isn't escalated anymore",
            body: `${who ?? "Someone"} cleared it a moment ago. Nothing was passed on.`,
        };
    };
    const failed = failureText();

    return (
        <InsetDialog
            open={open}
            onOpenChange={close}
            width={480}
            title="Pass the escalation on"
            description="Pick who should answer instead. They're asked right away."
            footer={
                <>
                    <Button variant="outline" onClick={() => close(false)}>
                        Cancel
                    </Button>
                    <Button onClick={() => void submit()} disabled={!target || action.busy !== null}>
                        {action.busy ? <Spinner /> : <ArrowRightLeft />}
                        {targetName ? `Pass to ${targetName}` : "Pass to…"}
                    </Button>
                </>
            }
        >
            {collapsed && count > 0 ? (
                <button
                    type="button"
                    onClick={() => setExpanded(true)}
                    className="-mt-1 flex items-center gap-1.5 self-start text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:underline"
                >
                    <ChevronRight className="size-3.5" />
                    {count} {count === 1 ? "maintainer" : "maintainers"} of this ticket's projects
                </button>
            ) : (
                <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Maintainers of this ticket's projects">
                    <span className="text-sm leading-5 font-medium">Maintainers of this ticket's projects</span>
                    {projects.isPending ? (
                        <Spinner />
                    ) : projects.error ? (
                        <ErrorNote error={projects.error} />
                    ) : count === 0 ? (
                        <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-5 text-center">
                            <span className="mb-1 grid size-8 place-items-center rounded-md bg-muted">
                                <Users className="size-4" />
                            </span>
                            <span className="text-sm font-medium">{nobody.title}</span>
                            <span className="text-sm text-muted-foreground">{nobody.body}</span>
                        </div>
                    ) : (
                        groups.map((group) => (
                            <div key={group.project.id} className="flex flex-col gap-1.5">
                                <span className="text-xs text-muted-foreground">
                                    {group.primary ? `${group.project.name} · primary` : group.project.name}
                                </span>
                                {group.people.map((person) => (
                                    <PersonRow
                                        key={person.id}
                                        person={person}
                                        now={now}
                                        selected={target?.kind === "user" && target.id === person.id}
                                        onSelect={() => pick({ kind: "user", id: person.id })}
                                    />
                                ))}
                            </div>
                        ))
                    )}
                </div>
            )}
            <div className="flex flex-col gap-1.5">
                <FormField
                    label="Or another project"
                    htmlFor="pass-project"
                    help={
                        pickedProject
                            ? undefined
                            : `It becomes the primary project and its maintainers are asked in order.${
                                  primary ? ` ${primary.name}'s maintainers lose access unless the ticket is linked to one of their issues.` : ""
                              }`
                    }
                >
                    <Select value={pickedProject?.id ?? ""} onValueChange={(value) => pick({ kind: "project", id: value })}>
                        <SelectTrigger id="pass-project" className="w-full">
                            <SelectValue placeholder="Pick a project">{pickedProject?.name}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                            <SelectGroup>
                                <SelectLabel>Projects</SelectLabel>
                                {otherProjects.map((project) => {
                                    const people = reachable(project).map((id) => nameOf(names, id, `#${id}`));
                                    return (
                                        <SelectItem key={project.id} value={project.id} className="[&>span:last-child]:flex-1">
                                            <span className="flex-1 truncate">{project.name}</span>
                                            <span className="ml-4 truncate text-xs text-muted-foreground">
                                                {people.length > 0 ? people.join(", ") : "Nobody to ask"}
                                            </span>
                                        </SelectItem>
                                    );
                                })}
                            </SelectGroup>
                        </SelectContent>
                    </Select>
                </FormField>
                {pickedProject && primary && (
                    <Alert>
                        <Info className="text-primary" />
                        <AlertTitle>{pickedProject.name} becomes the primary project</AlertTitle>
                        <AlertDescription className="text-muted-foreground">
                            {[
                                firstOf(pickedProject) ? `${firstOf(pickedProject)} is asked first.` : null,
                                linkedToPrimary
                                    ? `${primary.name}'s maintainers keep access, since this ticket is linked to one of their issues.`
                                    : `${primary.name}'s maintainers lose access, since this ticket isn't linked to one of their issues.`,
                            ]
                                .filter(Boolean)
                                .join(" ")}
                        </AlertDescription>
                    </Alert>
                )}
            </div>
            <FormField
                label={
                    <>
                        Note <span className="font-normal text-muted-foreground">(optional)</span>
                    </>
                }
                htmlFor="pass-note"
                help="Saved as an internal note."
            >
                <Textarea
                    id="pass-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={4000}
                    className="min-h-[56px]"
                />
            </FormField>
            {clockFor && (
                <span className="-mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Clock className="size-3.5" />
                    {clockHours ? `The ${clockHours} h clock starts again for ${clockFor}.` : `The clock starts again for ${clockFor}.`}
                </span>
            )}
            {failed && (
                <Alert variant="destructive">
                    <CircleAlert />
                    <AlertTitle>{failed.title}</AlertTitle>
                    <AlertDescription>{failed.body}</AlertDescription>
                </Alert>
            )}
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}

function PersonRow({ person, now, selected, onSelect }: { person: Person; now: number; selected: boolean; onSelect: () => void }) {
    const disabled = !!person.away;
    return (
        <button
            type="button"
            role="radio"
            aria-checked={selected}
            aria-disabled={disabled}
            disabled={disabled}
            onClick={onSelect}
            className={cn(
                "flex w-full items-center gap-2.5 rounded-[10px] border px-3 py-2 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                selected && "border-primary bg-primary/[0.07]",
                disabled && "cursor-not-allowed opacity-55",
            )}
        >
            <span
                aria-hidden
                className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-input/30",
                    selected && "border-primary",
                )}
            >
                {selected && <span className="size-2 rounded-full bg-primary" />}
            </span>
            <StaffAvatar name={person.name} status={person.away ? "away" : "on"} />
            <span className="min-w-0 flex-1 truncate font-medium">{person.name}</span>
            {person.away ? (
                <span className="shrink-0 text-xs text-muted-foreground">{person.away}, skipped</span>
            ) : person.asked ? (
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <TkBadge>Asked before</TkBadge>
                    {ago(person.asked, now)}
                </span>
            ) : person.first ? (
                <span className="shrink-0 text-xs text-muted-foreground">First in order</span>
            ) : null}
        </button>
    );
}
