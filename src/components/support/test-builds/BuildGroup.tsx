import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Ban, CircleCheck, Clock, Download, Ellipsis, ExternalLink, FlaskConical, Package, Rocket, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { ago, bytes } from "@/lib/support/format";
import type { TestBuild } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PlayerAvatar, Tag } from "@/components/support/shared";
import { PhoneRow, PhoneSheet } from "@/components/support/tools/mobile";
import {
    buildState,
    hasIt,
    lastWord,
    latestInstalls,
    playerName,
    shortDay,
    ticketLabel,
} from "@/components/support/test-builds/model";

export interface BuildActions {
    canSetVersion: (build: TestBuild) => boolean;
    canMarkBad: (build: TestBuild) => boolean;
    canUpload: (build: TestBuild) => boolean;
    onSetVersion: (build: TestBuild) => void;
    onMarkBad: (build: TestBuild) => void;
    onUpload: (build: TestBuild) => void;
}

function StateTag({ build }: { build: TestBuild }) {
    const state = buildState(build);
    if (state === "bad") return <Tag tone="red" square icon={<Ban />}>Bad</Tag>;
    if (state === "released" || state === "expired") return <Tag tone="outline" square>Expired</Tag>;
    if (state === "soon") return <Tag tone="amber" square icon={<Clock />}>Expires soon</Tag>;
    if (state === "pending") return <Tag tone="gray" square icon={<Clock />}>Uploading</Tag>;
    if (state === "failed") return <Tag tone="red" square>Not sent</Tag>;
    return <Tag tone="blue" square>Sent</Tag>;
}

function HasItText({ build }: { build: TestBuild }) {
    if (!build.sent_at) return <span className="text-muted-foreground">Not sent yet</span>;
    const summary = hasIt(build);
    if (summary.kind === "installed") {
        return (
            <span className="inline-flex items-center gap-1">
                <CircleCheck className="size-3 text-emerald-600 dark:text-emerald-400" />
                Installed{summary.installed > 1 ? ` by ${summary.installed}` : ""}
            </span>
        );
    }
    if (summary.kind === "downloaded") {
        return (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Download className="size-3" />
                Downloaded only
            </span>
        );
    }
    if (summary.kind === "removed") return <span className="text-muted-foreground">Removed</span>;
    return <span className="text-muted-foreground">Not downloaded yet</span>;
}

function FixVersion({ build }: { build: TestBuild }) {
    if (!build.target_version) return <span className="text-xs text-amber-700 dark:text-amber-400">Not set</span>;
    return (
        <span className="tabular-nums">
            {build.mod_id ? `${build.mod_id} ` : ""}
            {build.target_version}
        </span>
    );
}

function expiryText(build: TestBuild): string {
    const state = buildState(build);
    if (state === "released") return `Expired ${shortDay(build.released_at)}`;
    if (state === "expired") return `Expired ${shortDay(build.expires_at)}`;
    if (state === "pending" || state === "failed") return "";
    return shortDay(build.expires_at);
}

export function RowMenu({ build, actions }: { build: TestBuild; actions: BuildActions }) {
    const setVersion = actions.canSetVersion(build);
    const markBad = actions.canMarkBad(build);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon-xs"
                    className="[&_svg:not([class*='size-'])]:size-4"
                    aria-label={`Actions for ${build.label}`}
                    onClick={(event) => event.stopPropagation()}
                >
                    <Ellipsis />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
                <DropdownMenuItem asChild>
                    <Link to="/support/tickets/$ticketId" params={{ ticketId: build.ticket_id }}>
                        <ExternalLink />
                        Open {ticketLabel(build)}
                    </Link>
                </DropdownMenuItem>
                {(setVersion || markBad) && <DropdownMenuSeparator />}
                {setVersion && (
                    <DropdownMenuItem onSelect={() => actions.onSetVersion(build)}>
                        <Rocket />
                        {build.target_version ? "Change fix version" : "Set fix version"}
                    </DropdownMenuItem>
                )}
                {markBad && (
                    <DropdownMenuItem variant="destructive" onSelect={() => actions.onMarkBad(build)}>
                        <Ban />
                        Mark bad
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function dim(build: TestBuild): boolean {
    const state = buildState(build);
    return state === "bad" || state === "expired" || state === "released" || state === "failed";
}

const HEAD = "h-10 px-2 text-left text-[13px] font-medium whitespace-nowrap first:pl-4 last:pr-4";
const CELL = "overflow-hidden px-2 py-1.5 text-ellipsis whitespace-nowrap first:pl-4 last:pr-4";

export function BuildGroup({
    name,
    builds,
    selected,
    onSelect,
    actions,
}: {
    name: string;
    builds: TestBuild[];
    selected: string | null;
    onSelect: (id: string | null) => void;
    actions: BuildActions;
}) {
    const toggle = (id: string) => onSelect(selected === id ? null : id);
    const open = builds.find((build) => build.id === selected) ?? null;
    return (
        <section className="hidden flex-col gap-4 md:flex">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="flex items-center gap-2 text-[15px] leading-[22px] font-semibold">
                    <Package className="size-4" />
                    {name}
                </h2>
                <span className="ml-auto text-xs text-muted-foreground">
                    A build's fix version adds a release watch to its ticket. Nothing reverts until it's set.
                </span>
            </div>
            <div className="overflow-hidden rounded-xl border bg-card">
                <table className="w-full table-fixed border-collapse text-sm">
                    <colgroup>
                        <col className="w-[220px]" />
                        <col className="w-[160px]" />
                        <col className="w-[80px]" />
                        <col className="w-[80px]" />
                        <col className="w-[130px]" />
                        <col className="w-[96px]" />
                        <col className="w-[124px]" />
                        <col className="w-[136px]" />
                        <col />
                        <col className="w-[56px]" />
                    </colgroup>
                    <thead>
                        <tr className="border-b">
                            <th className={HEAD}>Build</th>
                            <th className={HEAD}>Ticket and player</th>
                            <th className={HEAD}>Sent by</th>
                            <th className={HEAD}>Sent</th>
                            <th className={HEAD}>Link expires</th>
                            <th className={HEAD}>Fix version</th>
                            <th className={HEAD}>Status</th>
                            <th className={HEAD}>Has it</th>
                            <th className={HEAD}>Last word</th>
                            <th className={HEAD}>
                                <span className="sr-only">Actions</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {builds.map((build) => {
                            const player = playerName(build);
                            const faded = dim(build);
                            return (
                                <tr
                                    key={build.id}
                                    aria-selected={build.id === selected}
                                    className={cn(
                                        "cursor-pointer border-b last:border-b-0 hover:bg-muted/50",
                                        build.id === selected && "bg-muted hover:bg-muted",
                                        faded && "[&>td]:opacity-55",
                                    )}
                                    onClick={() => toggle(build.id)}
                                >
                                    <td className={CELL}>
                                        <button
                                            type="button"
                                            className="max-w-full truncate font-mono text-[13px] leading-[18px]"
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                toggle(build.id);
                                            }}
                                        >
                                            {build.label}
                                        </button>
                                    </td>
                                    <td className={CELL}>
                                        <span className="flex min-w-0 items-center gap-2">
                                            <span className="font-medium tabular-nums">{ticketLabel(build)}</span>
                                            {player && (
                                                <>
                                                    <PlayerAvatar name={player} uuid={player === build.contact_name ? build.contact_uuid : null} size="sm" />
                                                    <span className="truncate">{player}</span>
                                                </>
                                            )}
                                        </span>
                                    </td>
                                    <td className={CELL}>{build.uploaded_by_name ?? "A maintainer"}</td>
                                    <td className={cn(CELL, "text-muted-foreground")}>{build.sent_at ? ago(build.sent_at) : "Not yet"}</td>
                                    <td className={cn(CELL, "text-muted-foreground")}>{expiryText(build)}</td>
                                    <td className={CELL}>
                                        <FixVersion build={build} />
                                    </td>
                                    <td className={CELL}>
                                        <StateTag build={build} />
                                    </td>
                                    <td className={cn(CELL, "text-xs")}>
                                        <HasItText build={build} />
                                    </td>
                                    <td className={cn(CELL, "text-xs text-muted-foreground")}>{lastWord(build)}</td>
                                    <td className={cn(CELL, "text-right")}>
                                        <RowMenu build={build} actions={actions} />
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {open && <BuildDetail build={open} actions={actions} projectName={name} />}
        </section>
    );
}

function phoneLine(build: TestBuild): string {
    const state = buildState(build);
    if (state === "expired") return `Link expired ${shortDay(build.expires_at)}`;
    if (state === "soon" && !build.report) return `Link expires ${shortDay(build.expires_at)}`;
    return lastWord(build);
}

export function PhoneBuildList({
    builds,
    actions,
    projectName,
}: {
    builds: TestBuild[];
    actions: BuildActions;
    projectName: (build: TestBuild) => string;
}) {
    const [openId, setOpenId] = useState<string | null>(null);
    const [shown, setShown] = useState<TestBuild | null>(null);
    const open = builds.find((build) => build.id === openId) ?? null;
    if (open && open !== shown) setShown(open);
    const close = () => setOpenId(null);
    const then = (run: (build: TestBuild) => void) => () => {
        if (!shown) return;
        close();
        run(shown);
    };
    return (
        <>
            <ul className="flex flex-col md:hidden">
                {builds.map((build) => {
                    const player = playerName(build);
                    return (
                        <PhoneRow key={build.id} lead={<FlaskConical className="mt-px size-4 shrink-0" />} onClick={() => setOpenId(build.id)}>
                            <span className="truncate font-mono text-xs font-medium">{build.label}</span>
                            <span className="flex min-w-0 items-center gap-1.5 text-xs">
                                <span className="truncate">{[ticketLabel(build), player].filter(Boolean).join(" ")}</span>
                                <StateTag build={build} />
                            </span>
                            <span className="truncate text-xs text-muted-foreground">{phoneLine(build)}</span>
                        </PhoneRow>
                    );
                })}
            </ul>
            <PhoneSheet
                open={!!open}
                onOpenChange={(next) => !next && close()}
                title={<span className="font-mono text-[15px]">{shown?.label}</span>}
                description={shown ? [ticketLabel(shown), playerName(shown)].filter(Boolean).join(" ") : undefined}
                autoFocus={false}
                footer={
                    shown && (
                        <>
                            <Button variant="outline" asChild>
                                <Link to="/support/tickets/$ticketId" params={{ ticketId: shown.ticket_id }}>
                                    <ExternalLink />
                                    Open {ticketLabel(shown)}
                                </Link>
                            </Button>
                            {actions.canSetVersion(shown) && (
                                <Button variant="outline" onClick={then(actions.onSetVersion)}>
                                    <Rocket />
                                    Fix version
                                </Button>
                            )}
                            {actions.canMarkBad(shown) && (
                                <Button variant="ghost" className="text-destructive" onClick={then(actions.onMarkBad)}>
                                    <Ban />
                                    Mark bad
                                </Button>
                            )}
                        </>
                    )
                }
            >
                {shown && (
                    <BuildDetail
                        build={shown}
                        actions={{
                            ...actions,
                            onUpload: (build) => {
                                close();
                                actions.onUpload(build);
                            },
                        }}
                        projectName={projectName(shown)}
                        bare
                    />
                )}
            </PhoneSheet>
        </>
    );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</dd>
        </>
    );
}

function hasItLine(build: TestBuild): string {
    if (!build.sent_at) return "Nobody yet. The player gets the link once the upload finishes";
    const installs = latestInstalls(build);
    if (installs.length === 0) return "Nobody has downloaded it yet";
    return installs
        .map((install) => {
            const name = install.contact_name ?? "A player";
            const where = install.instance_name ? `${name}'s ${install.instance_name} instance` : `${name}'s instance`;
            if (install.action === "installed") return `Installed in ${where}`;
            if (install.action === "downloaded") return `${name} downloaded it, not installed through OneClient`;
            return install.instance_name ? `Removed from ${where}` : `${name} removed it`;
        })
        .join(". ");
}

function fixLine(build: TestBuild, projectName: string): ReactNode {
    if (!build.target_version) {
        return <span className="text-amber-700 dark:text-amber-400">Not set. Nothing reverts until it's set.</span>;
    }
    const version = `${projectName} ${build.mod_id ? `${build.mod_id} ` : ""}${build.target_version}`;
    if (build.released_at) return `${version} · released ${shortDay(build.released_at)}`;
    const setAt = build.target_set_at ? new Date(build.target_set_at).getTime() : null;
    const when =
        setAt === null
            ? ""
            : Math.abs(setAt - new Date(build.created_at).getTime()) < 60 * 60_000
              ? "set at upload, "
              : `set ${shortDay(build.target_set_at)}, `;
    return `${version} · ${when}added a release watch with the restart line`;
}

function BuildDetail({ build, actions, projectName, bare }: { build: TestBuild; actions: BuildActions; projectName: string; bare?: boolean }) {
    const words = build.last_word;
    return (
        <div className={cn("flex flex-col gap-2.5", !bare && "rounded-xl bg-card p-4 ring-1 ring-foreground/10")}>
            <div className="flex flex-wrap items-center gap-2">
                <FlaskConical className="size-4" />
                <span className="min-w-0 font-mono text-[13px] font-medium break-all">{build.file_name}</span>
                <Tag tone="gray" square>
                    Test build
                </Tag>
            </div>
            <dl className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 text-[13px] leading-5">
                <Row label="Uploaded by">
                    {build.uploaded_by_name ?? "A maintainer"}
                    <span className="text-xs text-muted-foreground">
                        for{" "}
                        <Link to="/support/tickets/$ticketId" params={{ ticketId: build.ticket_id }} className="hover:underline">
                            {ticketLabel(build)}
                        </Link>
                        , {projectName} maintainer
                    </span>
                </Row>
                <Row label="File">
                    <span className="font-mono text-xs break-all">
                        {bytes(build.size_bytes)} · sha256 {build.sha256.slice(0, 4)}…{build.sha256.slice(-4)}
                    </span>
                </Row>
                <Row label="Fix version">
                    {fixLine(build, projectName)}
                </Row>
                {build.bad && <Row label="Marked bad">{build.bad_reason || "No reason given"}</Row>}
                <Row label="Has it">{hasItLine(build)}</Row>
                <Row label="Last word">
                    {words ? `${words.name ?? playerName(build) ?? "The player"}, ${shortDay(words.at)}: "${words.text}"` : lastWord(build) || "Nothing yet"}
                </Row>
            </dl>
            {actions.canUpload(build) && !["sent", "soon", "pending"].includes(buildState(build)) && (
                <Button size="xs" variant="outline" className="self-start" onClick={() => actions.onUpload(build)}>
                    <Upload />
                    Upload a new build
                </Button>
            )}
        </div>
    );
}

export function ExpiredCards({ builds, actions, projectName }: { builds: TestBuild[]; actions: BuildActions; projectName: (build: TestBuild) => string }) {
    return (
        <div className="flex flex-col gap-2.5">
            {builds.map((build) => {
                const player = playerName(build);
                const who = [ticketLabel(build), player].filter(Boolean).join(" ");
                const released = !!build.released_at;
                return (
                    <div key={build.id} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[13px]">{build.label}</span>
                            <StateTag build={build} />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {released
                                ? `${who} · the fix shipped in ${projectName(build)} ${build.target_version ?? ""} first, and ${player ?? "the player"} got the release message with the restart line.`
                                : build.bad
                                  ? `${who} · marked bad: ${build.bad_reason || "no reason given"}`
                                  : `${who} · link expired ${shortDay(build.expires_at)}. The player's page now says the link expired.`}
                        </p>
                        {!released && actions.canUpload(build) && (
                            <div className="mt-2.5 flex gap-1.5">
                                <Button size="xs" variant="outline" onClick={() => actions.onUpload(build)}>
                                    <Upload />
                                    Upload a new build
                                </Button>
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
