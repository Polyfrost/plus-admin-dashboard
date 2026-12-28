import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
    CircleSlash,
    Clock,
    Cpu,
    EllipsisVertical,
    Eye,
    EyeOff,
    FilePlus,
    Flag,
    Gamepad,
    Globe,
    Lightbulb,
    Link2,
    Lock,
    Monitor,
    Package,
    PanelRight,
    Pencil,
    Shield,
    ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { errorText, supportRequest, ticketPath, useSupportMutation } from "@/lib/support/api";
import { RESOLUTION_HINTS, STAFF_RESOLUTIONS, categoryShort, languageLabel, resolutionLabel } from "@/lib/support/copy";
import { usePageCrumb } from "@/lib/support/crumbs";
import { ticketTitle } from "@/lib/support/discord-text";
import { duration } from "@/lib/support/format";
import type { Resolution, TicketDetail, TicketUpdate } from "@/lib/support/types";
import { DiscordMark, InsetDialog, Spinner, StatusPill } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { latestMoveOn, nameOf, useStaffNames } from "@/components/support/ticket/sidebar/escalation";
import { hasFiledIssue } from "@/components/support/ticket/ResolveDialog";
import { BottomSheet } from "@/components/support/ticket/header/BottomSheet";
import { RequestSheet } from "@/components/support/ticket/header/RequestSheet";
import { RequestsRow } from "@/components/support/ticket/header/RequestsRow";
import { channelPhrase, draftHeldForLinks, personaName, useProjects } from "@/components/support/ticket/timeline/lib";
import { RadioRow } from "@/components/support/ticket/sidebar/ui";
import { AgentAvatar, StaffAvatar, TkBadge, TkBanner, TkChip } from "@/components/support/ticket/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const NONE = "__none";

const MAX_SUBJECT = 100;

const SUGGESTIONS = STAFF_RESOLUTIONS.filter(
    (resolution) => resolution !== "no_reply" && resolution !== "spam" && resolution !== "duplicate" && resolution !== "known_issue",
);

function title(value: string): string {
    return value ? value.slice(0, 1).toUpperCase() + value.slice(1) : value;
}

function versionChip(ticket: TicketDetail): string | null {
    const info = ticket.client_info;
    const log = ticket.log_summary;
    const version = info?.mc_version ?? log?.minecraft_version ?? null;
    const loader = info?.loader ?? log?.loader ?? null;
    if (!version && !loader) return null;
    return [version, loader ? title(loader) : null].filter(Boolean).join(" ");
}

function rendererChip(ticket: TicketDetail): string | null {
    const renderer = ticket.client_info?.renderer ?? ticket.log_summary?.renderer ?? null;
    if (!renderer) return null;
    const lower = renderer.toLowerCase();
    if (lower === "opengl") return "OpenGL";
    if (lower === "vulkan") return "Vulkan";
    return renderer;
}

function gpuChip(ticket: TicketDetail): string | null {
    const info = ticket.client_info;
    if (info?.gpu_model) {
        const vendor = info.gpu_vendor;
        return vendor && !info.gpu_model.toLowerCase().startsWith(vendor.toLowerCase()) ? `${vendor} ${info.gpu_model}` : info.gpu_model;
    }
    if (info?.gpu_vendor) return info.gpu_vendor;
    return ticket.log_summary?.gpu ?? null;
}

function instanceChip(ticket: TicketDetail): string | null {
    const type = ticket.client_info?.instance_type;
    if (!type) return null;
    const lower = type.toLowerCase();
    if (lower.includes("bundle")) return "OneClient bundle";
    if (lower.includes("custom")) return "Custom instance";
    return type.replace(/_/g, " ");
}

function isReadOnly(ticket: TicketDetail): boolean {
    return ticket.view === "full" && !ticket.can_manage && !ticket.can_note;
}

function isReopened(ticket: TicketDetail): boolean {
    if (ticket.status === "resolved" || ticket.status === "closed") return false;
    for (let index = ticket.events.length - 1; index >= 0; index -= 1) {
        const event = ticket.events[index];
        if (event.kind !== "status") continue;
        const { from, to } = event.data;
        if (to === "resolved" || to === "closed") return false;
        if (from === "resolved" || from === "closed") return true;
    }
    return false;
}

function Chips({ ticket }: { ticket: TicketDetail }) {
    const projects = useProjects().data ?? [];
    const names = ticket.project_ids
        .map((id) => projects.find((project) => project.id === id)?.name)
        .filter((name): name is string => !!name);
    const version = versionChip(ticket);
    const renderer = rendererChip(ticket);
    const gpu = gpuChip(ticket);
    const instance = instanceChip(ticket);
    const fromLauncher = ticket.client_info?.source === "launcher";
    return (
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            <StatusPill status={ticket.status} className="shrink-0" />
            {isReopened(ticket) && (
                <TkBadge tone="amber" square>
                    Reopened
                </TkBadge>
            )}
            {ticket.resolution && <TkBadge square>{resolutionLabel(ticket.resolution)}</TkBadge>}
            {ticket.category && <TkBadge tone="outline">{categoryShort(ticket.category)}</TkBadge>}
            {isReadOnly(ticket) && <TkBadge icon={<Lock />}>Read only</TkBadge>}
            {names.map((name) => (
                <TkBadge key={name} tone="outline">
                    {name}
                </TkBadge>
            ))}
            {draftHeldForLinks(ticket) ? (
                <TkBadge tone="amber">Waiting for link approval</TkBadge>
            ) : (
                ticket.draft_ready && <TkBadge tone="blue">Draft ready</TkBadge>
            )}
            {version && (
                <TkChip icon={<Package />} title={fromLauncher ? "From the launcher" : ticket.client_info ? "From the game" : "From the log"}>
                    {version}
                </TkChip>
            )}
            {!version && !ticket.client_info && !ticket.log_summary && ticket.contact && !ticket.contact.linked && (
                <TkChip icon={<CircleSlash />}>No game info</TkChip>
            )}
            {renderer && <TkChip icon={<Monitor />}>{renderer}</TkChip>}
            {gpu && <TkChip icon={<Cpu />}>{gpu}</TkChip>}
            {instance && <TkChip icon={<Gamepad />}>{instance}</TkChip>}
            {ticket.language && <TkChip icon={<Globe />}>{languageLabel(ticket.language)}</TkChip>}
        </div>
    );
}

function Owner({ ticket, onOpen }: { ticket: TicketDetail; onOpen: () => void }) {
    const agent = ticket.ownership === "agent";
    const name = agent ? personaName(ticket) : ticket.assignee_name;
    const paused = agent && !!ticket.agent_paused_until && new Date(ticket.agent_paused_until).getTime() > Date.now();
    if (!name) {
        return (
            <Button variant="outline" size="icon-sm" className="lg:hidden" onClick={onOpen} aria-label="Ticket details">
                <PanelRight />
            </Button>
        );
    }
    const body = (
        <>
            {agent ? <AgentAvatar size={20} /> : <StaffAvatar name={name} size={20} />}
            <span className="truncate">{name}</span>
            {paused && <TkBadge tone="amber">Paused</TkBadge>}
        </>
    );
    return (
        <>
            <button
                type="button"
                onClick={onOpen}
                title="Ticket details"
                className="-mx-1 inline-flex min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-sm hover:bg-muted lg:hidden"
            >
                {body}
            </button>
            <span className="inline-flex min-w-0 items-center gap-1.5 text-sm max-lg:hidden">{body}</span>
        </>
    );
}

function PhoneChips({ ticket, onOpen }: { ticket: TicketDetail; onOpen: () => void }) {
    const projects = useProjects().data ?? [];
    const project = ticket.project_ids.map((id) => projects.find((entry) => entry.id === id)?.name).find((name): name is string => !!name);
    const renderer = rendererChip(ticket);
    const gpu = gpuChip(ticket);
    const noGameInfo = !ticket.client_info && !ticket.log_summary && !!ticket.contact && !ticket.contact.linked;
    return (
        <div className="mt-1.5 flex items-center gap-1.5 overflow-hidden">
            <StatusPill status={ticket.status} className="shrink-0" />
            {isReopened(ticket) && (
                <TkBadge tone="amber" square>
                    Reopened
                </TkBadge>
            )}
            {ticket.ownership === "agent" && (
                <button type="button" onClick={onOpen} title="Ticket details" className="inline-flex shrink-0 items-center gap-1.5 text-sm">
                    <AgentAvatar size={20} />
                    {personaName(ticket)}
                </button>
            )}
            {project && <TkBadge tone="outline">{project}</TkBadge>}
            {renderer && <TkChip icon={<Monitor />}>{renderer}</TkChip>}
            {gpu && <TkChip icon={<Cpu />}>{gpu}</TkChip>}
            {noGameInfo && <TkChip icon={<CircleSlash />}>No game info</TkChip>}
        </div>
    );
}

function TopBarActions({ children }: { children: ReactNode }) {
    const [target, setTarget] = useState<HTMLElement | null>(null);
    useEffect(() => setTarget(document.getElementById("topbar-actions")), []);
    if (!target) return null;
    return createPortal(<span className="flex items-center gap-0.5 md:hidden">{children}</span>, target);
}

export function TicketHeader() {
    const { ticket, sidebar, selection } = useTicket();
    const canWrite = ticket.view === "full" && ticket.can_manage && ticket.status !== "closed";
    const [requesting, setRequesting] = useState(false);
    const [askMod, setAskMod] = useState(false);
    const [mod, setMod] = useState("");
    const [suggesting, setSuggesting] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const [name, setName] = useState("");
    const bugFiled = hasFiledIssue(ticket) === true;
    const watch = useSupportMutation<boolean>(
        (session, on) => supportRequest(session, on ? "PUT" : "DELETE", ticketPath(ticket.id, "/watch")),
        [["ticket", ticket.id], ["tickets"]],
    );
    const update = useSupportMutation<TicketUpdate>(
        (session, body) => supportRequest(session, "PUT", ticketPath(ticket.id), body),
        [["ticket", ticket.id], ["tickets"]],
    );
    const firstReply =
        ticket.first_response_at !== null
            ? duration(new Date(ticket.first_response_at).getTime() - new Date(ticket.created_at).getTime())
            : null;
    const watching = ticket.watching === true;
    const contactId = ticket.contact?.discord_user_id ?? null;
    const heading = ticketTitle(ticket, {
        users: contactId ? new Map([[contactId, ticket.contact?.display_name ?? ticket.contact_name ?? "player"]]) : undefined,
    });
    usePageCrumb(heading.fallback ? null : heading.text);
    const maintainer = ticket.view === "maintainer";
    const readOnly = isReadOnly(ticket);

    const toggleWatch = () =>
        watch.mutate(!watching, {
            onSuccess: () => toast.success(watching ? "You stopped watching this ticket." : "You're watching this ticket."),
            onError: (error) => toast.error(errorText(error)),
        });

    const save = (body: TicketUpdate, done: string, after?: () => void) =>
        update.mutate(body, {
            onSuccess: () => {
                toast.success(done);
                after?.();
            },
            onError: (error) => toast.error(errorText(error)),
        });

    const suggest = (value: string) => {
        if (value === "third_party_mod") {
            setMod(ticket.suggested_resolution === "third_party_mod" ? (ticket.resolution_detail ?? "") : "");
            setAskMod(true);
            return;
        }
        save({ suggested_resolution: value === NONE ? null : (value as Resolution) }, "Suggested resolution saved.");
    };

    const saveMod = () => {
        if (!mod.trim() || update.isPending) return;
        save({ suggested_resolution: "third_party_mod", resolution_detail: mod.trim() }, "Suggested resolution saved.", () => setAskMod(false));
    };

    const subject = name.trim();
    const subjectLength = Array.from(subject).length;
    const saveName = () => {
        if (!subject || subjectLength > MAX_SUBJECT || update.isPending) return;
        if (subject === ticket.subject) return setRenaming(false);
        save({ subject }, "Ticket renamed.", () => setRenaming(false));
    };

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            toast.success("Link copied.");
        } catch {
            toast.error("Couldn't copy the link. Copy it from the address bar.");
        }
    };

    const menu = (phone: boolean) => (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" className={selection.active ? "hidden" : undefined} aria-label="More">
                    <EllipsisVertical />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
                    {ticket.source === "discord" ? <DiscordMark /> : <Monitor className="size-3.5" />}
                    Opened {channelPhrase(ticket.source)}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {phone && canWrite && (
                    <DropdownMenuItem onSelect={() => setRequesting(true)}>
                        <FilePlus />
                        Request log
                    </DropdownMenuItem>
                )}
                <DropdownMenuItem disabled={watch.isPending} onSelect={toggleWatch}>
                    {watching ? <EyeOff /> : <Eye />}
                    {watching ? "Stop watching" : "Watch"}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void copyLink()}>
                    <Link2 />
                    Copy link
                </DropdownMenuItem>
                {ticket.view === "full" && canWrite && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            disabled={update.isPending}
                            onSelect={() => {
                                setName(ticket.subject ?? "");
                                setRenaming(true);
                            }}
                        >
                            <Pencil />
                            Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem
                            disabled={update.isPending}
                            onSelect={() =>
                                save(
                                    { priority: ticket.priority >= 1 ? 0 : 1 },
                                    ticket.priority >= 1 ? "Priority set to normal." : "Marked as high priority.",
                                )
                            }
                        >
                            <Flag />
                            {ticket.priority >= 1 ? "Set normal priority" : "Mark high priority"}
                        </DropdownMenuItem>
                        {phone ? (
                            <DropdownMenuItem onSelect={() => setSuggesting(true)}>
                                <Lightbulb />
                                Suggested resolution
                            </DropdownMenuItem>
                        ) : (
                            <DropdownMenuSub>
                                <DropdownMenuSubTrigger>
                                    <Lightbulb />
                                    Suggested resolution
                                </DropdownMenuSubTrigger>
                                <DropdownMenuSubContent className="max-h-(--radix-dropdown-menu-content-available-height) w-56 overflow-y-auto">
                                    <DropdownMenuRadioGroup value={ticket.suggested_resolution ?? NONE} onValueChange={suggest}>
                                        <DropdownMenuRadioItem value={NONE}>None</DropdownMenuRadioItem>
                                        {SUGGESTIONS.map((resolution) => {
                                            const locked = resolution === "bug_filed" && !bugFiled;
                                            return (
                                                <DropdownMenuRadioItem
                                                    key={resolution}
                                                    value={resolution}
                                                    disabled={locked}
                                                    title={locked ? "Link a GitHub issue first" : RESOLUTION_HINTS[resolution]}
                                                >
                                                    {resolutionLabel(resolution)}
                                                </DropdownMenuRadioItem>
                                            );
                                        })}
                                    </DropdownMenuRadioGroup>
                                </DropdownMenuSubContent>
                            </DropdownMenuSub>
                        )}
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );

    return (
        <>
            <TopBarActions>
                {ticket.ownership !== "agent" && (
                    <Button variant="ghost" size="icon-sm" onClick={() => sidebar.setOpen(true)} aria-label="Ticket details" title="Ticket details">
                        <PanelRight />
                    </Button>
                )}
                {maintainer ? (
                    <Button variant="ghost" size="icon-sm" disabled={watch.isPending} onClick={toggleWatch} aria-pressed={watching} aria-label={watching ? "Watching" : "Watch"}>
                        {watching ? <Eye /> : <EyeOff />}
                    </Button>
                ) : (
                    ticket.can_manage && menu(true)
                )}
            </TopBarActions>
            <header className="shrink-0 border-b px-3 py-2.5 md:hidden">
                <h1 className="truncate text-sm leading-5 font-semibold" title={ticket.subject || undefined}>
                    {heading.text}
                </h1>
                <PhoneChips ticket={ticket} onOpen={() => sidebar.setOpen(true)} />
            </header>
            <header className="shrink-0 border-b max-md:hidden">
                <div className="flex flex-col gap-2 px-4 py-3">
                    <h1 className="sr-only">
                        {heading.text}
                        {!heading.fallback && ` #${ticket.number}`}
                    </h1>
                    {ticket.escalated_at && ticket.view === "full" && (
                        <p className="-mt-1.5 text-xs text-muted-foreground">A maintainer's note or reply clears this and notifies you.</p>
                    )}
                    {ticket.escalated_at && ticket.view === "full" && <MoveOnLine ticket={ticket} />}
                    <div className="flex items-start gap-2.5">
                        <Chips ticket={ticket} />
                        <div className="ml-auto flex shrink-0 items-center gap-1.5">
                            {maintainer ? (
                                <>
                                    <Button variant="outline" size="sm" disabled={watch.isPending} onClick={toggleWatch} aria-pressed={watching}>
                                        <Eye />
                                        {watching ? "Watching" : "Watch"}
                                    </Button>
                                    <Button variant="outline" size="icon-sm" className="lg:hidden" onClick={() => sidebar.setOpen(true)} aria-label="Ticket details" title="Ticket details">
                                        <PanelRight />
                                    </Button>
                                </>
                            ) : (
                                <Owner ticket={ticket} onOpen={() => sidebar.setOpen(true)} />
                            )}
                            {!maintainer && !readOnly && menu(false)}
                        </div>
                    </div>
                    <div className={cn("flex-wrap items-center gap-x-1.5 gap-y-2", !selection.active && !maintainer && !readOnly ? "hidden md:flex" : "hidden")}>
                        <RequestsRow />
                        <span className="ml-auto flex items-center gap-1.5">
                            {ticket.view === "maintainer" && (
                                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                    <ShieldCheck className="size-3" />
                                    Maintainer view
                                </span>
                            )}
                            {firstReply !== null && (
                                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                    <Clock className="size-3" />
                                    First reply {firstReply}
                                </span>
                            )}
                            <Button variant="ghost" size="xs" disabled={watch.isPending} onClick={toggleWatch} aria-pressed={watching}>
                                <Eye />
                                {watching ? "Watching" : "Watch"}
                            </Button>
                        </span>
                    </div>
                </div>
            </header>
            {maintainer && <MaintainerBanner ticket={ticket} />}
            {canWrite && <RequestSheet open={requesting} onOpenChange={setRequesting} />}
            {canWrite && (
                <BottomSheet open={suggesting} onOpenChange={setSuggesting} title="Suggested resolution">
                    <div role="radiogroup" aria-label="Suggested resolution" className="flex flex-col gap-1.5">
                        {[NONE, ...SUGGESTIONS].map((value) => {
                            const locked = value === "bug_filed" && !bugFiled;
                            return (
                                <RadioRow
                                    key={value}
                                    title={value === NONE ? "None" : resolutionLabel(value as Resolution)}
                                    description={locked ? "Link a GitHub issue first" : RESOLUTION_HINTS[value as Resolution]}
                                    selected={value === (ticket.suggested_resolution ?? NONE)}
                                    disabled={locked || update.isPending}
                                    onSelect={() => {
                                        setSuggesting(false);
                                        suggest(value);
                                    }}
                                />
                            );
                        })}
                    </div>
                </BottomSheet>
            )}
            {canWrite && (
                <InsetDialog
                    open={renaming}
                    onOpenChange={setRenaming}
                    title="Rename ticket"
                    footer={
                        <>
                            <Button variant="outline" onClick={() => setRenaming(false)}>
                                Cancel
                            </Button>
                            <Button onClick={saveName} disabled={!subject || subjectLength > MAX_SUBJECT || update.isPending}>
                                {update.isPending && <Spinner />}
                                Save
                            </Button>
                        </>
                    }
                >
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="ticket-subject">Title</Label>
                        <Input
                            id="ticket-subject"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter" && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                                    event.preventDefault();
                                    saveName();
                                }
                            }}
                            aria-required
                            aria-invalid={subjectLength > MAX_SUBJECT || undefined}
                            aria-describedby="ticket-subject-hint"
                        />
                        <p
                            id="ticket-subject-hint"
                            className={cn("text-xs", subjectLength > MAX_SUBJECT ? "text-destructive" : "text-muted-foreground")}
                        >
                            {subjectLength > MAX_SUBJECT
                                ? `${subjectLength} of ${MAX_SUBJECT} characters. Shorten it to save.`
                                : `Players see this title. Up to ${MAX_SUBJECT} characters.`}
                        </p>
                    </div>
                </InsetDialog>
            )}
            {canWrite && (
                <InsetDialog
                    open={askMod}
                    onOpenChange={setAskMod}
                    title="Suggest a mod that isn't ours"
                    description="If the player says it's fixed, the ticket resolves with this mod named."
                    footer={
                        <>
                            <Button variant="outline" onClick={() => setAskMod(false)}>
                                Cancel
                            </Button>
                            <Button onClick={saveMod} disabled={!mod.trim() || update.isPending}>
                                {update.isPending && <Spinner />}
                                Save
                            </Button>
                        </>
                    }
                >
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="suggest-mod">Which mod?</Label>
                        <Input
                            id="suggest-mod"
                            value={mod}
                            maxLength={200}
                            placeholder="The mod's name, like Krypton"
                            onChange={(event) => setMod(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter" && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                                    event.preventDefault();
                                    saveMod();
                                }
                            }}
                            aria-required
                        />
                    </div>
                </InsetDialog>
            )}
        </>
    );
}

function MoveOnLine({ ticket }: { ticket: TicketDetail }) {
    const { access } = useTicket();
    const names = useStaffNames(ticket, access.view);
    const step = latestMoveOn(ticket);
    if (!step) return null;
    const hours = typeof step.data.after_hours === "number" ? step.data.after_hours : 24;
    return (
        <p className="-mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="size-3 shrink-0" />
            No answer from {nameOf(names, step.data.from_user_id)} in {hours} h, so {nameOf(names, step.data.notified_user_id)} was asked too.
        </p>
    );
}

function MaintainerBanner({ ticket }: { ticket: TicketDetail }) {
    const projects = useProjects().data ?? [];
    const escalation = [...ticket.events].reverse().find((event) => event.kind === "escalate");
    const projectId = escalation && typeof escalation.data.project_id === "string" ? escalation.data.project_id : null;
    const project = projectId ? projects.find((entry) => entry.id === projectId)?.name : null;
    const issue = ticket.issues?.[0];
    const reason =
        ticket.escalated_at && project
            ? `it was escalated to ${project}`
            : ticket.escalated_at
              ? "it was escalated to your project"
              : issue
                ? `it's linked to ${issue.repo}${issue.number !== null ? ` #${issue.number}` : ""}`
                : "it's linked to your project";
    return (
        <TkBanner tone="blue" icon={<Shield />}>
            You see this ticket because {reason}. Player details are hidden.
        </TkBanner>
    );
}
