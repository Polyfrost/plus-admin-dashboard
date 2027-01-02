import type { ReactNode } from "react";
import {
    AlertTriangle,
    ArrowRightLeft,
    ChevronsUp,
    CircleCheck,
    CircleHelp,
    CircleSlash,
    Copy,
    Gamepad,
    Gift,
    Hourglass,
    Merge,
    MessageSquare,
    Monitor,
    UserCheck,
    Ban,
    Bell,
    Bot,
    CircleDot,
    Eye,
    FileQuestion,
    Flag,
    FlaskConical,
    Globe,
    Hand,
    Info,
    Languages,
    Link2,
    ListChecks,
    Pause,
    Pencil,
    Play,
    Rocket,
    Shield,
    Clock,
    Siren,
    Tag,
    ThumbsDown,
    ThumbsUp,
    UserRound,
    User,
    Undo2,
    Wand2,
    X,
} from "lucide-react";
import {
    REQUEST_LABELS,
    STATUS_LABELS,
    categoryLabel,
    handoffLabel,
    languageLabel,
    lower,
    resolutionLabel,
    slotLabel,
} from "@/lib/support/copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { isMe } from "@/lib/support/access";
import { clock, day, atClock, clockInline } from "@/lib/support/format";
import type { Project, RequestKind, SupportRequest, TicketDetail, TicketEvent, TicketStatus } from "@/lib/support/types";
import { useTicket } from "@/components/support/ticket/context";
import { resolvedText } from "@/components/support/ticket/composer/Resolves";
import { nameOf, useStaffNames } from "@/components/support/ticket/sidebar/escalation";
import { ScreenEvent } from "@/components/support/ticket/timeline/screening";
import { TicketLink } from "@/components/support/ticket/timeline/TicketLink";
import { SysLine } from "@/components/support/ticket/ui";
import {
    channelPhrase,
    contactName,
    dataNumber,
    dataString,
    dataStrings,
    personaName,
    replyAuthor,
    shortDay,
} from "@/components/support/ticket/timeline/lib";

type Tone = "muted" | "warn" | "danger";

interface Described {
    icon: ReactNode;
    text: ReactNode;
    tone?: Tone;
    time?: boolean;
    end?: boolean;
}

const REFUSALS: Record<string, string> = {
    new_tickets_per_day: "new tickets per day",
    cooldown: "cooldown",
    alt_account: "alt account",
    alt_unsolved: "unsolved alt ticket",
    open_tickets: "open tickets",
    blocked: "block",
};

const FLAG_LABELS: Record<string, string> = { wrong: "wrong", tone: "the wrong tone", unsafe: "unsafe" };

function statusLabel(value: string | null): string {
    if (!value) return "a new status";
    return STATUS_LABELS[value as TicketStatus] ?? value;
}

function requestLabel(value: string | null): string {
    if (!value) return "a file";
    return REQUEST_LABELS[value as RequestKind] ?? value.replace(/_/g, " ");
}

const REQUEST_WORDS: Partial<Record<RequestKind, string>> = {
    latest_log: "latest.log",
    crash_report: "a crash report",
    launcher_log: "the launcher log",
    hs_err: "the hs_err file",
    spark_profile: "a spark profile",
    screenshot: "a screenshot",
    mod_list: "the mod list",
};

const DELIVERY_ERRORS: Record<string, string> = {
    dms_closed: "DMs closed",
    no_shared_server: "no shared server",
    blocked: "the player blocked the bot",
    unknown_user: "the account is gone",
};

const OPENED_ICONS: Record<string, ReactNode> = {
    ingame: <Gamepad />,
    discord: <MessageSquare />,
    launcher: <Monitor />,
};

const OPENED_WHERE: Record<string, string> = {
    ingame: "in-game",
    discord: "on Discord",
    launcher: "in the launcher",
    panel: "in the panel",
};

function requestFor(ticket: TicketDetail, event: TicketEvent, kind: string | null): SupportRequest | null {
    const requests = ticket.requests ?? [];
    const id = dataString(event.data, "request_id");
    if (id) return requests.find((request) => request.id === id) ?? null;
    if (!kind) return null;
    const at = new Date(event.created_at).getTime();
    return (
        requests
            .filter((request) => request.kind === kind && Math.abs(new Date(request.created_at).getTime() - at) < 60_000)
            .sort((a, b) => Math.abs(new Date(a.created_at).getTime() - at) - Math.abs(new Date(b.created_at).getTime() - at))[0] ??
        null
    );
}

function fulfilledBy(ticket: TicketDetail, request: SupportRequest): string {
    if (request.attachment_id) {
        const file = ticket.attachments.find((item) => item.id === request.attachment_id);
        if (file) return file.file_name;
    }
    if (request.spark_url) return "a spark link";
    return "a file";
}

function span(minutes: number): string {
    if (minutes < 60 || minutes % 60 !== 0) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

function byAgent(event: TicketEvent): boolean {
    return dataString(event.data, "by") === "agent" || !!event.data.run_id;
}

function systemName(ticket: TicketDetail, event: TicketEvent, persona: string): string {
    if (byAgent(event)) return persona;
    if (dataString(event.data, "by") === "handoff") {
        const at = new Date(event.created_at).getTime();
        let handoff: TicketEvent | null = null;
        for (const item of ticket.events) {
            if (item.kind !== "handoff" || new Date(item.created_at).getTime() > at + 1000) continue;
            if (!handoff || new Date(item.created_at).getTime() >= new Date(handoff.created_at).getTime()) handoff = item;
        }
        if (handoff && byAgent(handoff)) return persona;
    }
    return "Intake";
}

export function describe(
    event: TicketEvent,
    ticket: TicketDetail,
    projects: Map<string, string>,
    people: Map<number, string>,
    self: boolean,
    list: Project[],
): Described | null {
    const data = event.data;
    const actor = event.actor_name;
    const who = actor ?? "Someone";
    const persona = personaName(ticket);
    const action = dataString(data, "action");

    switch (event.kind) {
        case "status": {
            const to = dataString(data, "to");
            const reason = dataString(data, "reason");
            const resolution = dataString(data, "resolution");
            if (reason === "created") {
                if (dataString(data, "split_from")) return { icon: <CircleDot />, text: "Opened by a split" };
                const source = dataString(data, "source") ?? ticket.source;
                const parts = [`Opened ${OPENED_WHERE[source] ?? channelPhrase(source)} ${atClock(event.created_at)}`];
                if (data.welcome === true) parts.push("welcome sent");
                const from = dataString(data, "projects_from");
                const names = dataStrings(data, "project_ids").map((id) => projects.get(id)).filter(Boolean);
                if (from && names.length) {
                    parts.push(`${names.join(", ")} set from the ${from === "crash_report" ? "crash report" : from === "latest_log" ? "log" : from.replace(/_/g, " ")}`);
                }
                return { icon: OPENED_ICONS[source] ?? <CircleDot />, text: parts.join(" · "), time: false };
            }
            if (reason === "split") return null;
            if (reason === "contact_reply") {
                const from = dataString(data, "from");
                if (from === "resolved" || from === "closed") {
                    return { icon: <Undo2 />, text: "Reopened by the player's reply", time: false };
                }
                if (from === "pending") return null;
                return { icon: <CircleDot />, text: `The player wrote, so the ticket moved to ${statusLabel(to)}` };
            }
            if (reason === "same_problem") return { icon: <Undo2 />, text: "Reopened by the player: same problem", time: false };
            if (reason === "reply") {
                if (to === "pending") return null;
                const author = replyAuthor(event, ticket);
                return { icon: <CircleDot />, text: `${author ? `${author}'s` : "A"} reply moved the ticket to ${statusLabel(to)}` };
            }
            if (reason === "greeting_only") {
                return { icon: <CircleDot />, text: "Only a greeting so far, so the ticket waits on the player" };
            }
            if (reason === "issue_draft") return { icon: <CircleDot />, text: "On hold while the issue draft waits" };
            if (reason === "player_solved" || reason === "solve_check_no_turn" || reason === "solve_check_takeover") {
                return {
                    icon: <CircleDot />,
                    text: `The player pressed Solved${resolution ? `. Resolved as ${resolutionLabel(resolution)}` : ""}`,
                };
            }
            if (reason === "auto_close") return { icon: <CircleDot />, text: "Closed automatically" };
            if (to === "resolved" && resolution) {
                const by = actor ?? (data.by_agent === true || data.agent === true ? persona : null);
                const issue = data.linked_issue as { repo?: string; number?: number; url?: string } | undefined;
                if (issue && by) {
                    const name = `${issue.repo ?? "an issue"}${typeof issue.number === "number" ? ` #${issue.number}` : ""}`;
                    return {
                        icon: <CircleDot />,
                        text: (
                            <>
                                {by} linked{" "}
                                {issue.url ? (
                                    <a href={issue.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                                        {name}
                                    </a>
                                ) : (
                                    name
                                )}{" "}
                                and resolved this ticket: {resolutionLabel(resolution)}
                            </>
                        ),
                        time: false,
                    };
                }
                return {
                    icon: by ? <CircleCheck /> : <CircleDot />,
                    text: by ? `${by} resolved this ticket: ${resolutionLabel(resolution)}` : `Resolved as ${resolutionLabel(resolution)}`,
                    time: !by,
                };
            }
            if (to === "closed") return { icon: <CircleDot />, text: actor ? `${actor} closed this ticket` : "The ticket closed" };
            return {
                icon: <CircleDot />,
                text: actor ? `${actor} set the status to ${statusLabel(to)}` : `The ticket moved to ${statusLabel(to)}`,
            };
        }
        case "claim":
            if ((data.action_via ?? data.via) === "back") return { icon: <Hand />, text: self ? "You came back and got this ticket back" : `${who} came back and got this ticket back` };
            if (self && !data.auto) return { icon: <Hand />, text: "You claimed this" };
            return {
                icon: <Hand />,
                text: data.auto ? `${who} claimed this ticket by replying` : `${who} claimed this ticket`,
            };
        case "release":
            return { icon: <Hand />, text: `${who} released this ticket. It's up for grabs.` };
        case "auto_release":
            return { icon: <Hand />, text: "Released after 36 h with no reply from the owner. It's up for grabs." };
        case "away_release":
            if (solvedAt(ticket, event)) return { icon: <Hand />, text: "Released because the owner is away" };
            return { icon: <Hand />, text: "Released because the owner is away. It's up for grabs." };
        case "handover_request":
            return { icon: <ArrowRightLeft />, text: `${who} asked ${nameOf(people, data.owner_id, "the owner")} to hand this over` };
        case "handover_kept":
            return { icon: <ArrowRightLeft />, text: `${who} kept this ticket` };
        case "takeover": {
            const from = dataString(data, "from_name") ?? (data.from === "agent" || !data.from ? persona : null);
            return { icon: <UserCheck />, text: from ? `${who} took over from ${from}` : `${who} took over this ticket` };
        }
        case "assign": {
            if (data.to === "agent") return { icon: <Bot />, text: `${actor ?? systemName(ticket, event, persona)} assigned this to ${persona}` };
            const to = dataString(data, "to_name") ?? dataString(data, "assignee_name");
            if (data.to === null && !to) return { icon: <UserRound />, text: `${who} removed the assignee` };
            return { icon: <UserRound />, text: to ? `${who} assigned this to ${to}` : `${who} assigned this ticket` };
        }
        case "handoff": {
            const code = dataString(data, "reason");
            if (code === "guardrail" && ticket.events.some((other) => other.kind === "held_reply")) return null;
            const reason = lower(handoffLabel(code));
            const told = code === "screened" ? " · the player got the usual line that a person will reply here" : "";
            return {
                icon: <User />,
                text: `Handed off${reason ? `: ${reason}` : ""}${told}`,
                time: false,
            };
        }
        case "hand_back":
            return { icon: <Bot />, text: `${who} handed this back to ${persona}` };
        case "pause": {
            if (self) return { icon: <Pause />, text: `You paused ${persona}` };
            const until = dataString(data, "until");
            const minutes = until ? Math.round((new Date(until).getTime() - new Date(event.created_at).getTime()) / 60_000) : NaN;
            return { icon: <Pause />, text: `${who} paused ${persona}${minutes > 0 ? ` for ${span(minutes)}` : ""}` };
        }
        case "resume":
            return { icon: <Play />, text: actor ? `${actor} let ${persona} carry on` : `${persona} carried on after the pause` };
        case "category": {
            const to = categoryLabel(dataString(data, "to"));
            if (data.by === "contact") return { icon: <Tag />, text: `The player picked ${to}` };
            if (dataString(data, "reason") === "rule") return { icon: <Tag />, text: `A rule set the category to ${to}` };
            return { icon: <Tag />, text: actor ? `${actor} set the category to ${to}` : `Category set to ${to}` };
        }
        case "project": {
            const names = dataStrings(data, "to").map((id) => projects.get(id) ?? "a project");
            const list = names.length ? names.join(", ") : "none";
            if (data.by === "pass") {
                const primary = dataStrings(data, "to")[0];
                return primary ? { icon: <Tag />, text: `${projects.get(primary) ?? "Another project"} is now the primary project`, time: false } : null;
            }
            if (dataString(data, "reason") === "rule") return { icon: <Tag />, text: `A rule set the projects to ${list}` };
            return { icon: <Tag />, text: actor ? `${actor} set the projects to ${list}` : `Projects set to ${list}` };
        }
        case "resolution":
            return {
                icon: <Tag />,
                text: `${who} set the resolution to ${resolutionLabel(dataString(data, "to"))}`,
            };
        case "tag": {
            const from = new Set(dataStrings(data, "from"));
            const to = dataStrings(data, "to");
            const added = to.filter((tag) => !from.has(tag));
            const removed = [...from].filter((tag) => !to.includes(tag));
            const parts: string[] = [];
            if (added.length) parts.push(`added ${added.join(", ")}`);
            if (removed.length) parts.push(`removed ${removed.join(", ")}`);
            const subject = actor ?? (dataString(data, "reason") === "rule" ? "A rule" : systemName(ticket, event, persona));
            return { icon: <Tag />, text: `${subject} ${parts.join(" and ") || "changed the tags"}` };
        }
        case "priority": {
            const to = dataNumber(data, "to");
            const level = to === null ? "a new level" : to > 0 ? "High" : "Normal";
            const reason = lower(handoffLabel(dataString(data, "reason")));
            return {
                icon: <ChevronsUp />,
                text: `${actor ?? systemName(ticket, event, persona)} set the priority to ${level}${reason ? `: ${reason}` : ""}`,
            };
        }
        case "link": {
            if (action === "slot") {
                const from = dataNumber(data, "from");
                const to = dataNumber(data, "to");
                if (from !== null && to !== null) {
                    return { icon: <ArrowRightLeft />, text: `Moved from ${slotLabel(from)} to ${to}` };
                }
                if (to !== null) return { icon: <ArrowRightLeft />, text: `Moved to ${slotLabel(to)}` };
                return { icon: <ArrowRightLeft />, text: from !== null ? `Moved off ${slotLabel(from)}` : "Moved to another bot" };
            }
            if (action === "merged") {
                return { icon: <Link2 />, text: "The player linked their Discord. Their Discord-only messages were merged in." };
            }
            if (action === "detached") return { icon: <Link2 />, text: "Discord was unlinked from this player" };
            return { icon: <Link2 />, text: "The player's account link changed" };
        }
        case "merge": {
            const link = <TicketLink id={dataString(data, "ticket_id")} number={dataNumber(data, "number")} />;
            if (action === "split_from") return { icon: <Merge />, text: <>Split from {link}</> };
            if (action === "split_to") {
                const count = dataStrings(data, "message_ids").length || (Array.isArray(data.message_ids) ? data.message_ids.length : 0);
                return {
                    icon: <Merge />,
                    text: (
                        <>
                            {who} split {count ? `${count} ${count === 1 ? "message" : "messages"}` : "messages"} into {link}
                        </>
                    ),
                };
            }
            if (action === "merged_into") return { icon: <Merge />, text: <>{who} merged this into {link}</> };
            if (action === "merged_from") return { icon: <Merge />, text: <>{who} merged {link} into this ticket</> };
            return { icon: <Merge />, text: `${who} merged tickets` };
        }
        case "block": {
            if (action === "unblock") return { icon: <Ban />, text: `${who} unblocked this player` };
            if (action !== "block") return { icon: <Ban />, text: "The player's block changed" };
            const until = dataString(data, "until");
            const reason = dataString(data, "reason");
            const span = data.indefinite ? "for good" : until ? `until ${day(until)}` : "";
            return {
                icon: <Ban />,
                text: `${who} blocked this player${span ? ` ${span}` : ""}${reason ? `: ${reason}` : ""}`,
                tone: "danger",
            };
        }
        case "subject": {
            const to = dataString(data, "to");
            const name = actor ?? persona;
            return { icon: <Pencil />, text: to ? `${name} renamed the ticket to “${to}”` : `${name} renamed the ticket` };
        }
        case "incident": {
            const title = dataString(data, "title");
            if (action === "detached" || action === "detach" || action === "removed") {
                const from = title ? `the incident ${title}` : "its incident";
                if (dataString(data, "by") === "fix") return { icon: <Siren />, text: `Left ${from} when its fix came out` };
                return { icon: <Siren />, text: `${dataString(data, "by") === "player" ? "The player" : who} took this out of ${from}` };
            }
            if (action === "fixed") return { icon: <Siren />, text: `The incident${title ? ` ${title}` : ""} was marked fixed` };
            const known = title ? `the known issue ${title}` : "a known issue";
            if (action === "banner") return { icon: <Siren />, text: `Asked the player if this is ${known}` };
            if (action === "chosen") return { icon: <Siren />, text: `The player said this is ${known}` };
            if (action === "not_this_incident") return { icon: <Siren />, text: `The player said this isn't ${known}` };
            if (action === "fix_sent") {
                return {
                    icon: <Siren />,
                    text: data.delivered === false ? "The incident's fix is out, but the player wasn't told" : "Told the player the incident's fix is out",
                };
            }
            if (action !== "join") return { icon: <Siren />, text: `${actor ? `${actor}: ` : ""}incident update` };
            const incident = title ? `the incident ${title}` : "an incident";
            return { icon: <Siren />, text: actor ? `${actor} added this to ${incident}` : `Joined ${incident}` };
        }
        case "escalate": {
            const note = dataString(data, "note");
            if (action === "cleared" || action === "removed" || data.escalated === false) {
                return { icon: <Siren />, text: `${who} took this off Needs dev` };
            }
            if (action === "next") {
                const hours = dataNumber(data, "after_hours") ?? 24;
                return {
                    icon: <Clock />,
                    text: `No answer from ${nameOf(people, data.from_user_id)} in ${hours} h, so ${nameOf(people, data.notified_user_id)} was asked too.`,
                    time: false,
                };
            }
            if (action === "pass") {
                const to = (data.to ?? {}) as Record<string, unknown>;
                const project = typeof to.project_id === "string" ? projects.get(to.project_id) ?? "another project" : null;
                const asked = nameOf(people, data.notified_user_id);
                if (project) return { icon: <ArrowRightLeft />, text: `${who} passed it to ${project} · asked ${asked}` };
                const userId = Number(to.user_id ?? data.notified_user_id);
                const home = ticket.project_ids
                    .map((id) => list.find((item) => item.id === id))
                    .find((item) => item?.maintainer_ids.includes(userId));
                return { icon: <ArrowRightLeft />, text: `${who} passed the escalation to ${asked}${home ? ` (${home.name})` : ""}` };
            }
            const escalatedTo = projects.get(dataString(data, "project_id") ?? "");
            if (escalatedTo) {
                const by = data.run_id ? persona : who;
                const asked = data.notified_user_id != null ? ` · asked ${nameOf(people, data.notified_user_id)}` : "";
                return { icon: <CircleHelp />, text: `${by} escalated to ${escalatedTo}${asked}` };
            }
            return { icon: <Siren />, text: `${who} sent this to a developer${note ? `: ${note}` : ""}`, tone: "warn" };
        }
        case "snooze": {
            const until = dataString(data, "until") ?? dataString(data, "snoozed_until");
            const release = (data.release ?? {}) as Record<string, unknown>;
            const version = dataString(data, "version") ?? dataString(release, "version");
            if (!until && !version) return { icon: <Bell />, text: actor ? `${actor} ended the snooze` : "The snooze ended" };
            const product = projects.get(dataString(release, "project_id") ?? "") ?? null;
            const target = [product, version].filter(Boolean).join(" ");
            return {
                icon: <Bell />,
                text: `${who} snoozed this ${version ? `until ${target} is out` : `until ${clock(until)}`}`,
            };
        }
        case "rule": {
            const name = dataString(data, "name");
            const rule = name ? `The rule ${name}` : "A rule";
            const outcome = dataString(data, "outcome");
            const resolvedAs = data.resolved === true ? dataString(data, "resolved_as") : null;
            const resolved = resolvedAs ? ` and resolved the ticket as ${resolvedText(resolvedAs, dataString(data, "resolved_detail"))}` : "";
            if (outcome === "suggested") return { icon: <Wand2 />, text: `${rule} suggested a reply. It wasn't sent.` };
            if (outcome === "dismissed") return { icon: <X />, text: `${actor ?? "Staff"} dismissed a suggested reply` };
            if (outcome === "sent") return { icon: <Wand2 />, text: `${rule} sent an automatic reply${resolved}` };
            if (outcome === "accepted") return { icon: <Wand2 />, text: `${actor ?? "Staff"} sent a reply ${name ? `the rule ${name}` : "a rule"} suggested${resolved}` };
            if (resolvedAs) return { icon: <Wand2 />, text: `${rule} resolved the ticket as ${resolvedText(resolvedAs, dataString(data, "resolved_detail"))}` };
            return { icon: <Wand2 />, text: `${rule} changed this ticket` };
        }
        case "language": {
            const to = languageLabel(dataString(data, "to"));
            if (data.by === "discord_locale") return { icon: <Languages />, text: `Language set to ${to} from the player's Discord language` };
            return { icon: <Languages />, text: `${actor ?? systemName(ticket, event, persona)} set the language to ${to}` };
        }
        case "choice": {
            const outcome = dataString(data, "outcome");
            const refusal = dataString(data, "refusal");
            const link = (
                <TicketLink
                    id={dataString(data, "result_ticket_id")}
                    number={dataNumber(data, "result_number") ?? dataNumber(data, "number")}
                />
            );
            if (refusal) {
                return {
                    icon: <FileQuestion />,
                    text: `No new ticket: the ${REFUSALS[refusal] ?? refusal.replace(/_/g, " ")} limit refused it. The messages were dropped.`,
                    tone: "warn",
                };
            }
            if (outcome === "same") return { icon: <FileQuestion />, text: "The player picked Same problem" };
            if (outcome === "new") return { icon: <FileQuestion />, text: <>The player picked Something new. Moved to {link}.</> };
            if (outcome === "timeout_new") return { icon: <FileQuestion />, text: <>No pick in 24 hours. Moved to {link}.</> };
            if (outcome === "closed_new") return { icon: <FileQuestion />, text: <>The ticket closed before a pick. Moved to {link}.</> };
            if (outcome === "reopened_elsewhere") {
                return { icon: <FileQuestion />, text: "The ticket reopened before a pick. The waiting messages were added here." };
            }
            return { icon: <FileQuestion />, text: "The player's choice was settled" };
        }
        case "agent_cutoff": {
            const until = dataString(data, "until");
            if (action === "lifted" || data.lifted === true || (!until && data.until === null)) {
                return { icon: <Shield />, text: `The cutoff was lifted. ${persona} can answer this player again.` };
            }
            return {
                icon: <Bot />,
                text: `Third flag in 7 days · ${persona} is off for ${contactName(ticket)}${until ? ` until ${shortDay(until)}` : ""}`,
                tone: "warn",
                time: false,
            };
        }
        case "request": {
            const code = dataString(data, "kind");
            const kind = requestLabel(code);
            const by = actor ?? (dataString(data, "reason") === "agent" || data.agent === true ? persona : null);
            const request = requestFor(ticket, event, code);
            if (action === "declined") return { icon: <ListChecks />, text: `The player declined the request for ${kind.toLowerCase()}.` };
            if (action === "fulfilled") {
                if (request) return null;
                return { icon: <ListChecks />, text: `${kind} came in` };
            }
            if (!action || action === "created" || action === "added") {
                const name = contactName(ticket);
                if (code === "spark_profile") {
                    const reply = request?.fulfilled_at
                        ? ticket.messages.find((message) => request.spark_url && message.content.trim() === request.spark_url)
                        : undefined;
                    if (request?.status === "fulfilled" && reply?.channel === "ingame") {
                        return { icon: <Gamepad />, text: `Spark profile requested in game · started by ${name} · 60 s · sent`, time: false };
                    }
                    if (request?.status === "fulfilled") {
                        return { icon: <ListChecks />, text: `${by ?? "Support"} asked for a spark profile · ${name} sent it ${clockInline(request.fulfilled_at)}`, time: false };
                    }
                }
                const word = (code && REQUEST_WORDS[code as RequestKind]) ?? kind.toLowerCase();
                const via = dataString(data, "reason");
                const source = via === "macro" ? " with a macro" : via === "rule" ? " by a rule" : "";
                if (request?.status === "fulfilled" && request.fulfilled_at) {
                    return {
                        icon: <ListChecks />,
                        text: `${by ?? "Support"} asked for ${word}${source} · fulfilled ${clockInline(request.fulfilled_at)} by ${fulfilledBy(ticket, request)}`,
                        time: false,
                    };
                }
                return { icon: <ListChecks />, text: `${by ?? "Support"} asked for ${word}${source}` };
            }
            if (action === "cancelled") return { icon: <ListChecks />, text: `${by ?? "Someone"} cancelled the request for ${kind}` };
            const via = dataString(data, "reason");
            const source = via === "macro" ? " with a macro" : via === "rule" ? " by a rule" : "";
            return { icon: <ListChecks />, text: `${by ?? "Support"} asked for ${kind}${source}` };
        }
        case "link_approval": {
            const host = dataString(data, "host");
            const target = host ? `the link to ${host}` : "a link";
            const decision = action === "decided" ? dataString(data, "decision") : action;
            if (decision === "approved" || decision === "approve") return { icon: <Globe />, text: `${who} approved ${target}` };
            if (decision === "denied" || decision === "deny") return { icon: <Globe />, text: `${who} denied ${target}` };
            if (decision === "always_allow") return { icon: <Globe />, text: `${who} approved ${target} and always allows the site now` };
            if (action === "expired") return { icon: <Globe />, text: `Nobody answered in time, so ${target} wasn't approved` };
            if (action === "rewrite") return { icon: <Globe />, text: `${persona} is rewriting the reply without ${target}` };
            if (action === "cancelled" || action === "dropped") return { icon: <Globe />, text: `The approval for ${target} was dropped` };
            return { icon: <Globe />, text: `${persona}'s reply has ${target} that needs approval`, tone: "warn" };
        }
        case "solve_check": {
            const choice = dataString(data, "choice");
            const label = choice === "self_resolved" ? "I fixed it myself" : "It's fixed";
            const name = contactName(ticket);
            if (action === "asked") {
                return { icon: <Hourglass />, text: `Pending on ${name} · solved as self_resolved in 36 h with no answer`, time: false };
            }
            if (action === "ended" || action === "cleared") return { icon: <Info />, text: "The Solved check ended" };
            return { icon: <CircleCheck />, text: `${name} clicked Solved: "${label}"` };
        }
        case "issue": {
            const repo = dataString(data, "repo");
            const number = dataNumber(data, "number");
            const url = dataString(data, "url");
            const name = repo ? `${repo}${number !== null ? ` #${number}` : ""}` : "an issue";
            const linked = url ? (
                <a href={url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:text-foreground hover:underline">
                    {name}
                </a>
            ) : (
                name
            );
            const by = actor ?? (data.by_agent === true ? persona : who);
            if (action === "draft") return { icon: <CircleDot />, text: <>{who} saved an issue draft for {repo ?? "GitHub"}</> };
            if (action === "discarded") return { icon: <CircleDot />, text: <>{who} discarded the issue draft for {repo ?? "GitHub"}</> };
            if (action === "unlinked") return { icon: <CircleDot />, text: <>{who} unlinked {linked}</> };
            if (action === "linked" && data.again === true) {
                const reports = dataNumber(data, "reports_after_fix");
                const notified = dataStrings(data, "notified");
                return {
                    icon: <CircleDot />,
                    text: (
                        <>
                            {by} linked this to {linked} again
                            {reports !== null && ` · ${reports} ${reports === 1 ? "report" : "reports"} after the fix`}
                            {notified.length > 0 && ` · ${listNames(notified)} notified once for this issue`}
                        </>
                    ),
                    time: false,
                };
            }
            if (action === "linked") return { icon: <CircleDot />, text: <>{by} linked {linked}</> };
            if (action === "closed") {
                const state = dataString(data, "state");
                const closedBy = dataString(data, "closed_by");
                if (state === "closed_completed") {
                    return {
                        icon: <CircleCheck />,
                        text: <>{linked} closed as completed · waiting for a maintainer to confirm the version</>,
                        time: false,
                    };
                }
                if (state === "closed_not_planned") {
                    return {
                        icon: <CircleSlash />,
                        text: (
                            <>
                                {linked} closed as not planned{closedBy ? ` by ${closedBy}` : ""}
                            </>
                        ),
                        time: false,
                    };
                }
                if (state === "closed_duplicate") {
                    const of = data.duplicate_of as { repo?: string; number?: number } | undefined;
                    const target = of?.repo && typeof of.number === "number" ? ` of ${of.repo} #${of.number}` : "";
                    return { icon: <Copy />, text: <>{linked} closed as a duplicate{target}</>, time: false };
                }
                return { icon: <CircleCheck />, text: <>{linked} closed</>, time: false };
            }
            if (action === "fixed_version") {
                const version = dataString(data, "version");
                const product = dataString(data, "mod_name") ?? projects.get(dataString(data, "project_id") ?? "") ?? null;
                const watches = dataNumber(data, "watches");
                return {
                    icon: <UserCheck />,
                    text: [
                        `${who} confirmed: fixed in ${[product, version].filter(Boolean).join(" ") || "a new version"}`,
                        watches ? `release watch set on ${watches} linked ${watches === 1 ? "ticket" : "tickets"}` : null,
                    ]
                        .filter(Boolean)
                        .join(" · "),
                    time: false,
                };
            }
            return { icon: <CircleDot />, text: <>{actor ?? persona} filed {linked}</> };
        }
        case "delivery_failed": {
            const line = dataString(data, "line") ?? "Couldn't deliver on Discord";
            const error = dataString(data, "error");
            const why = error ? `: ${DELIVERY_ERRORS[error] ?? error.replace(/_/g, " ")}` : "";
            return {
                icon: <AlertTriangle />,
                text: `${line}${why}. It resends when they write again.`,
                tone: "warn",
                time: false,
                end: true,
            };
        }
        case "queue": {
            const name = contactName(ticket);
            if (action === "dropped" || action === "full") {
                return { icon: <Clock />, text: `${name}'s queue was full, so later messages were dropped. The bot said so once.`, tone: "warn", time: false };
            }
            const count = dataNumber(data, "count") ?? 10;
            const limit = dataString(data, "limit") === "hour" ? "an hour" : "a minute";
            return {
                icon: <Clock />,
                text: `${name} went over ${count} messages ${limit}. The bot said once: "Got it, passing these on in a moment."`,
                time: false,
            };
        }
        case "open_in_discord": {
            const file = dataString(data, "file_name") ?? "A file";
            const name = contactName(ticket);
            const sent = ticket.attachments.some((item) => item.file_name === file && item.storage === "discord_ref");
            return {
                icon: <MessageSquare />,
                text: sent
                    ? `${file} was over the 8 MB in-game cap · ${name} sent it on Discord`
                    : `${file} was over the 8 MB in-game cap · ${name} was asked to send it on Discord`,
                time: false,
            };
        }
        case "discord_update_failed":
            return { icon: <AlertTriangle />, text: "Couldn't update on Discord", tone: "warn" };
        case "link_button": {
            const slot = dataNumber(data, "slot");
            return {
                icon: <Link2 />,
                text: `${who} sent the Link Minecraft account button${slot !== null ? ` from ${slotLabel(slot)}` : ""}`,
            };
        }
        case "release_watch": {
            const version = dataString(data, "version");
            if (action === "fired") {
                const product = projects.get(dataString(data, "project_id") ?? "") ?? null;
                const release = [product, version].filter(Boolean).join(" ");
                if (data.delivered === false) {
                    return { icon: <Rocket />, text: `${release || "The watched version"} is out. No fix message was sent.`, time: false };
                }
                const info = ticket.client_info;
                if (info?.instance_type?.toLowerCase().includes("bundle") && version) {
                    const target = [info.mc_version, info.loader].filter(Boolean).join(" ");
                    return {
                        icon: <Rocket />,
                        text: `Release check saw ${version} in ${contactName(ticket)}'s OneClient bundle${target ? ` for ${target}` : ""}`,
                        time: false,
                    };
                }
                return { icon: <Rocket />, text: `Release watch sent the ${release ? `${release} ` : ""}fix message`, time: false };
            }
            if (action === "removed" || action === "deleted") return { icon: <Bell />, text: `${who} removed the watch for ${version ?? "a release"}` };
            const fromBuild = ticket.events.some((item) => item.kind === "test_build" && item.data.watch_id === data.watch_id);
            if (data.source === "test_build" && data.watch_id && fromBuild) return null;
            return { icon: <Bell />, text: `${actor ?? persona} will tell the player when ${version ?? "the fix"} is out` };
        }
        case "watch":
            return {
                icon: <Eye />,
                text: action === "unwatch" || data.watching === false ? `${who} stopped watching` : `${who} is watching this ticket`,
            };
        case "test_build": {
            const label = dataString(data, "label") ?? dataString(data, "file_name");
            const build = label ? `test build ${label}` : "a test build";
            const version = dataString(data, "target_version");
            const product = projects.get(dataString(data, "project_id") ?? "") ?? null;
            const fix = version ? [product, version].filter(Boolean).join(" ") : null;
            const watch = data.watch_id ? ", release watch added" : "";
            if (action === "outcome") return null;
            if (action === "bad" || data.bad === true) return { icon: <FlaskConical />, text: `${who} marked ${label ? `the ${build}` : build} bad` };
            if (action === "updated") {
                if (!fix) return null;
                return { icon: <FlaskConical />, text: `${who} set the fix version for ${build} to ${fix}${watch}` };
            }
            return {
                icon: <FlaskConical />,
                text: `${who} sent ${build}${fix ? ` · fix version ${fix}${watch}` : ""}`,
                time: false,
            };
        }
        case "flag": {
            const kind = FLAG_LABELS[dataString(data, "kind") ?? ""] ?? "a problem";
            return {
                icon: <Flag />,
                text: `${who} flagged a reply from ${persona} as ${kind}${data.retract ? " and retracted it" : ""}`,
                tone: "warn",
            };
        }
        case "held_reply": {
            const reason = dataString(data, "reason");
            return { icon: <Shield />, text: `A reply check held ${persona}'s reply${reason ? `: ${reason}` : ""}`, tone: "danger" };
        }
        case "kb_gap": {
            const topic = dataString(data, "topic") ?? dataString(data, "question");
            return { icon: <FileQuestion />, text: `No help article covers this${topic ? `: ${topic}` : ""}` };
        }
        case "agent_mode": {
            const to = dataString(data, "to") ?? dataString(data, "mode");
            return { icon: <Bot />, text: `The agent mode here is now ${to ?? "different"}` };
        }
        case "edit":
            if (data.by === "contact" || !actor) return null;
            return { icon: <Info />, text: `${actor} edited a message` };
        case "delete":
            if (data.by === "contact") return null;
            return { icon: <Info />, text: `${who} deleted a message` };
        case "rating": {
            const rating = dataNumber(data, "rating");
            const up = rating !== null && rating > 0;
            return { icon: up ? <ThumbsUp /> : <ThumbsDown />, text: `The player gave a thumbs ${up ? "up" : "down"}` };
        }
        case "gift": {
            const names = listNames(dataStrings(data, "cosmetics")) || "a cosmetic";
            if (action === "taken_back") {
                return { icon: <Gift />, text: `${who} took back the gift of ${names}${data.kept === true ? ", which the player also got another way and keeps" : ""}` };
            }
            const reason = dataString(data, "reason");
            return { icon: <Gift />, text: `${who} gave the player ${names}${reason ? `: “${reason}”` : ""}` };
        }
        case "blocked_bot_told":
            return { icon: <Ban />, text: "The player was told they're blocked" };
        default:
            return {
                icon: <Info />,
                text: `${actor ? `${actor}: ` : ""}${event.kind.replace(/_/g, " ")}`,
            };
    }
}

function solvedAt(ticket: TicketDetail, event: TicketEvent): boolean {
    const at = new Date(event.created_at).getTime();
    let latest: TicketEvent | null = null;
    for (const item of ticket.events) {
        if (item.kind !== "status") continue;
        const time = new Date(item.created_at).getTime();
        if (time > at) continue;
        if (!latest || time >= new Date(latest.created_at).getTime()) latest = item;
    }
    const status = latest ? dataString(latest.data, "to") : null;
    return status === "resolved" || status === "closed";
}

function listNames(names: string[]): string {
    if (names.length <= 1) return names.join("");
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const TONES: Record<Tone, "muted" | "warn" | "red"> = {
    muted: "muted",
    warn: "warn",
    danger: "red",
};

export function EventLine({
    event,
    ticket,
    projects,
}: {
    event: TicketEvent;
    ticket: TicketDetail;
    projects: Project[];
}) {
    const phone = useIsMobile();
    const { access } = useTicket();
    const people = useStaffNames(ticket, access.view);
    if (event.kind === "screen") return <ScreenEvent ticket={ticket} event={event} />;
    if (event.kind === "escalate" && ticket.view === "maintainer") return null;
    const map = new Map(projects.map((project) => [project.id, project.name]));
    const described = describe(event, ticket, map, people, phone && isMe(access, event.actor_user_id, event.actor_name), projects);
    if (!described) return null;
    return (
        <SysLine
            icon={described.icon}
            tone={TONES[described.tone ?? "muted"]}
            className={described.end ? "self-end text-right" : undefined}
        >
            {described.text}
            {described.time === false ? "" : ` · ${clock(event.created_at)}`}
        </SysLine>
    );
}
