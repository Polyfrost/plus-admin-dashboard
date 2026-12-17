import { isMe, type SupportAccess } from "@/lib/support/access";
import { DAY } from "@/lib/support/format";
import type {
    Channel,
    Project,
    TestBuild,
    TestBuildAnswer,
    TestBuildBatchIssue,
    TestBuildInstall,
    TestBuildOutcome,
    TestBuildResults,
} from "@/lib/support/types";

export type BuildState = "bad" | "released" | "pending" | "failed" | "expired" | "soon" | "sent";

export type Tab = "outstanding" | "bad" | "expired" | "all";

export const TABS: { id: Tab; label: string }[] = [
    { id: "outstanding", label: "Outstanding" },
    { id: "bad", label: "Bad" },
    { id: "expired", label: "Expired" },
    { id: "all", label: "All" },
];

export function parseTab(value: unknown): Tab | undefined {
    return TABS.find((tab) => tab.id === value)?.id;
}

const KEEP_LISTED = 14 * DAY;
const UPLOAD_WINDOW = 60 * 60_000;

export function buildState(build: TestBuild, now = Date.now()): BuildState {
    if (build.bad) return "bad";
    if (build.released_at) return "released";
    if (!build.sent_at) return now - new Date(build.created_at).getTime() >= UPLOAD_WINDOW ? "failed" : "pending";
    const expires = new Date(build.expires_at).getTime();
    if (expires <= now) return "expired";
    if (expires - now <= 3 * DAY) return "soon";
    return "sent";
}

export function endedAt(build: TestBuild): number {
    if (build.released_at) return new Date(build.released_at).getTime();
    return new Date(build.expires_at).getTime();
}

export function isOutstanding(build: TestBuild, now = Date.now()): boolean {
    const state = buildState(build, now);
    return state === "sent" || state === "soon" || state === "pending" || (state === "bad" && endedAt(build) > now);
}

export function inTab(build: TestBuild, tab: Tab, now = Date.now()): boolean {
    const state = buildState(build, now);
    if (tab === "all") return true;
    if (tab === "bad") return state === "bad";
    if (tab === "expired") return state === "expired" || state === "released";
    return isOutstanding(build, now) || now - endedAt(build) <= KEEP_LISTED;
}

export function tabCount(builds: TestBuild[], tab: Tab, now = Date.now()): number {
    if (tab === "outstanding") return builds.filter((build) => isOutstanding(build, now)).length;
    return builds.filter((build) => inTab(build, tab, now)).length;
}

export function latestInstalls(build: TestBuild): TestBuildInstall[] {
    const latest = new Map<string, TestBuildInstall>();
    for (const install of build.installs ?? []) {
        const key = `${install.contact_id}:${install.instance_id ?? ""}`;
        const seen = latest.get(key);
        if (!seen || new Date(install.updated_at).getTime() > new Date(seen.updated_at).getTime()) {
            latest.set(key, install);
        }
    }
    return [...latest.values()].sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
    );
}

export type HasIt = "installed" | "downloaded" | "removed" | "none";

export function hasIt(build: TestBuild): { kind: HasIt; installed: number; downloaded: number } {
    const rows = latestInstalls(build);
    const installedContacts = new Set(rows.filter((row) => row.action === "installed").map((row) => row.contact_id));
    const downloadedContacts = new Set(
        rows
            .filter((row) => row.action === "downloaded" && !installedContacts.has(row.contact_id))
            .map((row) => row.contact_id),
    );
    const installed = installedContacts.size;
    const downloaded = downloadedContacts.size;
    if (installed > 0) return { kind: "installed", installed, downloaded };
    if (downloaded > 0) return { kind: "downloaded", installed, downloaded };
    if (rows.some((row) => row.action === "removed")) return { kind: "removed", installed, downloaded };
    return { kind: "none", installed, downloaded };
}

export function playerName(build: TestBuild): string | null {
    if (build.contact_name) return build.contact_name;
    for (const install of latestInstalls(build)) if (install.contact_name) return install.contact_name;
    return null;
}

export const OUTCOME_LABELS: Record<TestBuildOutcome, string> = {
    fixed: "Fixed",
    still_broken: "Still broken",
    new_problem: "New problem",
};

const ANSWER_WHERE: Record<Channel, string> = {
    discord: "Discord",
    ingame: "in game",
    launcher: "launcher",
    panel: "panel",
};

export function answersOf(build: TestBuild): TestBuildAnswer[] {
    return [...(build.answers ?? [])].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
}

export function latestOutcome(build: TestBuild): TestBuildOutcome | null {
    const answer = answersOf(build)[0];
    if (answer) return answer.outcome;
    return build.report ?? null;
}

export function resultCounts(build: TestBuild): { outcome: TestBuildOutcome | "no_answer"; label: string; count: number }[] {
    const results = build.results;
    if (!results) return [];
    const rows: { outcome: TestBuildOutcome | "no_answer"; label: string; count: number }[] = [
        { outcome: "fixed", label: "Fixed", count: results.fixed },
        { outcome: "still_broken", label: "Still broken", count: results.still_broken },
        { outcome: "new_problem", label: "New problem", count: results.new_problem },
        { outcome: "no_answer", label: "No answer", count: results.no_answer },
    ];
    return rows.filter((row) => row.count > 0);
}

export function resultsLine(build: TestBuild): string {
    return resultCounts(build)
        .map((row) => `${row.label} ${row.count}`)
        .join(" · ");
}

export function answerWhen(answer: TestBuildAnswer): string {
    const time = new Date(answer.updated_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    return `${shortDay(answer.updated_at)}, ${time} · ${ANSWER_WHERE[answer.channel] ?? answer.channel}`;
}

function dayClock(iso: string, now = Date.now()): string {
    const date = new Date(iso);
    const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const days = Math.round((new Date(date.toDateString()).getTime() - new Date(new Date(now).toDateString()).getTime()) / DAY);
    if (days === 0) return `today at ${time}`;
    if (days === 1) return `tomorrow at ${time}`;
    return `${shortDay(iso)} at ${time}`;
}

export function askLine(build: TestBuild, now = Date.now()): string {
    if (build.ask_channel === "discord" && build.asks_at) return `Discord asks ${dayClock(build.asks_at, now)}`;
    if (!build.asked_at) return "–";
    if (build.ask_channel === "launcher") return "Asked on the launcher card";
    if (build.ask_channel === "game") return "Asked on the in-game card";
    if (build.ask_channel === "discord") return `Asked on Discord ${dayClock(build.asked_at, now)}`;
    return "–";
}

export function lastWord(build: TestBuild, now = Date.now()): string {
    const state = buildState(build, now);
    if (state === "bad") return build.bad_reason || "Marked bad";
    if (state === "released") return `Fix shipped in ${build.target_version ?? "a release"}`;
    if (state === "pending") return "Waiting for the upload to finish";
    if (state === "failed") return "The upload never finished, so the player didn't get it";
    const outcome = latestOutcome(build);
    if (outcome) return `Reported back: ${OUTCOME_LABELS[outcome].toLowerCase()}`;
    if (state === "sent" || state === "soon") return "No reply yet";
    return "";
}

export function isBundles(project: Project | undefined): boolean {
    return project?.release_source === "oneclient_bundles";
}

export function maintains(project: Project | undefined, access: SupportAccess): boolean {
    if (!project) return false;
    if (access.userId !== null && project.maintainer_ids.includes(access.userId)) return true;
    return (project.maintainer_names ?? []).some((name) => isMe(access, null, name));
}

export function outsideOnly(project: Project | undefined): boolean {
    const people = project?.maintainers ?? [];
    return people.length > 0 && people.every((person) => person.outside);
}

export function shortId(id: string): string {
    return id.length > 8 ? id.slice(0, 8) : id;
}

export function ticketLabel(build: TestBuild): string {
    return build.ticket_number != null ? `#${build.ticket_number}` : `Ticket ${shortId(build.ticket_id)}`;
}

export function shortDay(iso: string | null | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export interface BuildRow {
    id: string;
    build: TestBuild;
    members: TestBuild[];
}

export function buildRows(builds: TestBuild[]): BuildRow[] {
    const rows: BuildRow[] = [];
    const batches = new Map<string, BuildRow>();
    for (const build of builds) {
        const seen = build.batch_id ? batches.get(build.batch_id) : undefined;
        if (seen) {
            seen.members.push(build);
            continue;
        }
        const row = { id: build.batch_id ? `batch:${build.batch_id}` : build.id, build, members: [build] };
        if (build.batch_id) batches.set(build.batch_id, row);
        rows.push(row);
    }
    return rows;
}

export function isBatch(row: BuildRow): boolean {
    return row.members.length > 1 || (row.build.batch_tickets ?? 0) > 1;
}

function sumResults(members: TestBuild[]): TestBuildResults | undefined {
    if (!members.some((member) => member.results)) return undefined;
    return members.reduce<TestBuildResults>(
        (sum, member) => ({
            fixed: sum.fixed + (member.results?.fixed ?? 0),
            still_broken: sum.still_broken + (member.results?.still_broken ?? 0),
            new_problem: sum.new_problem + (member.results?.new_problem ?? 0),
            no_answer: sum.no_answer + (member.results?.no_answer ?? 0),
        }),
        { fixed: 0, still_broken: 0, new_problem: 0, no_answer: 0 },
    );
}

export function mergedBuild(row: BuildRow): TestBuild {
    if (row.members.length === 1) return row.build;
    return {
        ...row.build,
        installs: row.members.flatMap((member) => member.installs ?? []),
        answers: row.members.flatMap((member) => member.answers ?? []),
        results: sumResults(row.members),
        ticket_numbers: row.members.flatMap((member) => member.ticket_numbers ?? []),
    };
}

export function partialBatch(row: BuildRow): string {
    const total = row.build.batch_tickets ?? 0;
    return total > row.members.length ? `Showing ${row.members.length} of ${total} tickets` : "";
}

const LEAD_ORDER: BuildState[] =["sent", "soon", "pending", "released", "expired", "failed", "bad"];

export function batchLead(row: BuildRow, now = Date.now()): TestBuild {
    if (row.members.length === 1) return row.build;
    const rank = (build: TestBuild) => LEAD_ORDER.indexOf(buildState(build, now));
    return row.members.reduce((best, member) => (rank(member) < rank(best) ? member : best), row.build);
}

const STATE_WORDS: Record<BuildState, string> = {
    sent: "sent",
    soon: "expiring soon",
    pending: "uploading",
    failed: "not sent",
    expired: "expired",
    released: "released",
    bad: "bad",
};

export function mixedStates(row: BuildRow, now = Date.now()): { state: BuildState; count: number; label: string }[] {
    const counts = new Map<BuildState, number>();
    for (const member of row.members) {
        const state = buildState(member, now);
        counts.set(state, (counts.get(state) ?? 0) + 1);
    }
    if (counts.size < 2) return [];
    return LEAD_ORDER.filter((state) => counts.has(state)).map((state) => ({
        state,
        count: counts.get(state) ?? 0,
        label: `${counts.get(state)} ${STATE_WORDS[state]}`,
    }));
}

export function batchTarget(row: BuildRow, can: (build: TestBuild) => boolean): TestBuild | null {
    const member = row.members.find(can);
    if (!member) return null;
    if (row.members.length === 1) return member;
    return { ...member, ticket_numbers: row.members.flatMap((item) => item.ticket_numbers ?? []) };
}

export function batchHasIt(members: TestBuild[]): { installed: number; downloaded: number } {
    let installed = 0;
    let downloaded = 0;
    for (const member of members) {
        const summary = hasIt(member);
        if (summary.kind === "installed") installed += 1;
        else if (summary.kind === "downloaded") downloaded += 1;
    }
    return { installed, downloaded };
}

export function batchIssueLabel(issue: TestBuildBatchIssue): string {
    return `${issue.repo.slice(issue.repo.indexOf("/") + 1)}#${issue.number}`;
}

export function joinNames(names: string[]): string {
    if (names.length <= 1) return names.join("");
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
