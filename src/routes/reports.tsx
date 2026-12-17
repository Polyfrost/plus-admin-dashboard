import { useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, ChevronRight, Flag, Lock, MessageSquareX, MessagesSquare, Trash2, Users, X } from "lucide-react";
import { adminRequest } from "@/lib/store-api";
import { useSession } from "@/lib/session";
import { usePageCrumb } from "@/lib/support/crumbs";
import { cn } from "@/lib/utils";
import { ErrorBanner, Muted } from "@/components/store/shared";
import { EmptyList, ListSkeleton, friendlyError } from "@/components/store/kit";
import { MoreButton, formatTime, useCursorList, useNames } from "@/components/chat/shared";
import { useResolvedPlayer } from "@/components/moderation/shared";
import { PlayerAvatar, Tag } from "@/components/support/shared";
import { FilterChip } from "@/components/support/settings/projects/parts";
import { Skeleton } from "@/components/ui/skeleton";

const REASONS = [
    { value: "harassment", label: "Harassment or bullying" },
    { value: "hate_speech", label: "Hate speech" },
    { value: "spam", label: "Spam or scams" },
    { value: "inappropriate_profile", label: "Inappropriate name, profile or skin" },
    { value: "other", label: "Something else" },
] as const;
type Reason = (typeof REASONS)[number]["value"];

const reasonLabel = (reason: string) => REASONS.find((option) => option.value === reason)?.label ?? reason;

const WHERES = [
    { value: "chat", label: "Chat" },
    { value: "dm", label: "Direct message" },
    { value: "lfg", label: "LFG card" },
    { value: "profile", label: "Profile" },
] as const;
type Where = (typeof WHERES)[number]["value"];

const GROUP_KINDS: Record<string, string> = {
    dm: "Direct message",
    group: "Group chat",
    party: "Party chat",
    support: "Support chat",
};

const SHOWN_AROUND_PICKED = 3;

interface DiscordUser {
    id: string;
    name: string;
}

interface ReportedGroup {
    id: number | null;
    kind: string;
    name: string | null;
}

interface ReportSummary {
    id: number;
    reporter: string | null;
    target: string | null;
    target_discord_user?: DiscordUser | null;
    group_id: number | null;
    group: ReportedGroup | null;
    lfg_card_id: string | null;
    where: Where;
    reason: string;
    note: string;
    message_count: number;
    created_at: string;
}

interface EditVersion {
    content: string;
    replaced_at: string;
}

interface ReportedMessage {
    message_id: number;
    sender: string | null;
    external_author?: DiscordUser | null;
    sent_at: string;
    edited_at: string | null;
    deleted_at: string | null;
    content: string;
    edits: EditVersion[];
    is_context?: boolean;
}

interface ReportDetail extends ReportSummary {
    messages: ReportedMessage[];
}

interface ReportsSearch {
    id?: number;
    reason?: Reason;
    where?: Where;
    target?: string;
}

export const Route = createFileRoute("/reports")({
    component: Reports,
    validateSearch: (search: Record<string, unknown>): ReportsSearch => {
        const id = Number(search.id);
        return {
            id: Number.isInteger(id) && id > 0 ? id : undefined,
            reason: REASONS.find((option) => option.value === search.reason)?.value,
            where: WHERES.find((option) => option.value === search.where)?.value,
            target: typeof search.target === "string" && search.target.trim() ? search.target.trim() : undefined,
        };
    },
});

function whenText(iso: string) {
    const date = new Date(iso);
    const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (date.toDateString() === new Date().toDateString()) return `Today ${time}`;
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return `${date.toLocaleDateString([], { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })} ${time}`;
}

const shortWhen = (iso: string) =>
    new Date(iso).toDateString() === new Date().toDateString()
        ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : whenText(iso);

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const chatName = (group: ReportedGroup) => group.name ?? GROUP_KINDS[group.kind] ?? group.kind;

function whereText(report: ReportSummary) {
    if (report.where === "chat" && report.group) return chatName(report.group);
    return WHERES.find((option) => option.value === report.where)?.label ?? "Profile";
}

function Reports() {
    const { id } = Route.useSearch();
    return (
        <div className="grid min-h-[calc(100svh-3rem)] md:grid-cols-[310px_minmax(0,1fr)]">
            <div className={cn("flex min-h-0 flex-col md:border-r", id && "hidden md:flex")}>
                <ReportList />
            </div>
            <div className={cn("min-w-0", !id && "hidden md:block")}>
                {id ? (
                    <ReportView key={id} id={id} />
                ) : (
                    <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">Pick a report to read it.</div>
                )}
            </div>
        </div>
    );
}

function ReportList() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const session = useSession();
    const target = useResolvedPlayer(session, search.target);
    const filtered = !!(search.reason || search.where || search.target);
    const set = (patch: Partial<ReportsSearch>) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false });

    const params = new URLSearchParams();
    if (search.reason) params.set("reason", search.reason);
    if (search.where) params.set("where", search.where);
    if (target.uuid) params.set("target", target.uuid);
    const query = params.toString();

    const header = (thisWeek?: number) => (
        <div className="flex flex-col gap-2.5 border-b p-4">
            <div className="flex items-baseline gap-2">
                <h1 className="grow text-lg font-semibold">Reports</h1>
                {thisWeek !== undefined && <span className="text-xs text-muted-foreground">{thisWeek} this week</span>}
            </div>
            <div className="flex flex-wrap gap-1.5">
                <FilterChip<Reason>
                    label="Reason"
                    options={REASONS.map((option) => ({ id: option.value, label: option.label }))}
                    value={search.reason ?? null}
                    onChange={(reason) => set({ reason: reason ?? undefined })}
                />
                <FilterChip<Where>
                    label="Where"
                    options={WHERES.map((option) => ({ id: option.value, label: option.label }))}
                    value={search.where ?? null}
                    onChange={(where) => set({ where: where ?? undefined })}
                />
                {search.target && (
                    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-input/30 pr-2.5 text-[13px] font-medium whitespace-nowrap">
                        <button
                            type="button"
                            onClick={() => set({ target: undefined })}
                            className="flex h-full items-center pl-2.5 text-muted-foreground hover:text-foreground"
                            aria-label="Clear reported player"
                        >
                            <X className="size-3.5" />
                        </button>
                        Reported player
                        <span className="max-w-40 truncate border-l pl-1.5 font-normal">{search.target}</span>
                    </span>
                )}
            </div>
            <ErrorBanner error={target.error} />
        </div>
    );

    if (!target.ready) return header();
    return (
        <ReportRows
            key={query}
            path={`/v1/admin/reports${query && `?${query}`}`}
            filtered={filtered}
            header={header}
            onReset={() => navigate({ search: {}, replace: true })}
        />
    );
}

function ReportRows({
    path,
    filtered,
    header,
    onReset,
}: {
    path: string;
    filtered: boolean;
    header: (thisWeek?: number) => ReactNode;
    onReset: () => void;
}) {
    const session = useSession();
    const { id } = Route.useSearch();
    const list = useCursorList<ReportSummary>(session, ["reports", session.env], path);
    const items = list.data?.pages.flatMap((page) => page.items) ?? [];
    const thisWeek = (list.data?.pages[0] as { this_week?: number } | undefined)?.this_week;
    const name = useNames(
        session,
        ["reports", session.env],
        items.flatMap((report) => [report.reporter, report.target].filter((uuid): uuid is string => !!uuid)),
    );

    return (
        <>
            {header(thisWeek)}
            {list.isPending ? (
                <div className="p-4">
                    <ListSkeleton />
                </div>
            ) : !list.data ? (
                <div className="p-4">
                    <ErrorBanner error={friendlyError(list.error, "reports")} />
                </div>
            ) : !items.length ? (
                <div className="p-4">
                    <EmptyList filtered={filtered} noun="reports" onReset={onReset} />
                </div>
            ) : (
                <div className="flex flex-col">
                    {items.map((report) => (
                        <Link
                            key={report.id}
                            to="/reports"
                            search={(prev) => ({ ...prev, id: report.id })}
                            className={cn("flex flex-col gap-1 border-b px-4 py-2.5 hover:bg-muted/50", report.id === id && "bg-muted")}
                        >
                            <span className="flex items-baseline gap-2">
                                <span className="grow truncate text-sm font-medium">{reasonLabel(report.reason)}</span>
                                <span className="text-xs text-muted-foreground">{formatTime(report.created_at)}</span>
                            </span>
                            <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                                <Who uuid={report.reporter} name={name} />
                                <ChevronRight className="size-3 shrink-0" />
                                <TargetWho report={report} name={name} />
                            </span>
                            <span className="truncate text-xs text-muted-foreground">{whereText(report)}</span>
                        </Link>
                    ))}
                    <div className="p-3">
                        <ErrorBanner error={list.error} />
                    </div>
                    <MoreButton list={list} />
                </div>
            )}
        </>
    );
}

function ProfileLink({ uuid, className, children }: { uuid: string; className?: string; children: ReactNode }) {
    return (
        <Link to="/players" search={{ tab: "lookup", uuid }} className={cn("hover:text-foreground hover:underline", className)}>
            {children}
        </Link>
    );
}

function Who({
    uuid,
    name,
    size = "sm",
    link = false,
}: {
    uuid: string | null;
    name: (uuid: string) => string;
    size?: "sm" | "md";
    link?: boolean;
}) {
    const label = uuid ? name(uuid) : "Unknown player";
    return (
        <span className="inline-flex min-w-0 items-center gap-1.5">
            <PlayerAvatar name={label} uuid={uuid} size={size} className={size === "sm" ? "size-4" : "size-5"} />
            {link && uuid ? (
                <ProfileLink uuid={uuid} className="truncate">
                    {label}
                </ProfileLink>
            ) : (
                <span className="truncate">{label}</span>
            )}
        </span>
    );
}

function TargetWho({
    report,
    name,
    size = "sm",
    link = false,
}: {
    report: ReportSummary;
    name: (uuid: string) => string;
    size?: "sm" | "md";
    link?: boolean;
}) {
    if (!report.target && report.target_discord_user) {
        return (
            <span className="inline-flex min-w-0 items-center gap-1.5">
                <PlayerAvatar name={report.target_discord_user.name} discordOnly size={size} className={size === "sm" ? "size-4" : "size-5"} />
                <span className="truncate">Discord user {report.target_discord_user.name}</span>
            </span>
        );
    }
    if (!report.target && hasSeveralAuthors(report)) {
        return (
            <span className="inline-flex min-w-0 items-center gap-1.5">
                <Users className={cn("shrink-0", size === "sm" ? "size-4" : "size-5")} />
                <span className="truncate">{"messages" in report ? "several players" : "Several players"}</span>
            </span>
        );
    }
    return <Who uuid={report.target} name={name} size={size} link={link} />;
}

function hasSeveralAuthors(report: ReportSummary | ReportDetail) {
    if (!("messages" in report)) return report.message_count > 1;
    const authors = new Set(
        report.messages
            .filter((message) => !message.is_context)
            .map((message) => message.sender ?? (message.external_author ? `discord:${message.external_author.id}` : null)),
    );
    return authors.size > 1;
}

function ReportView({ id }: { id: number }) {
    const session = useSession();
    const report = useQuery({
        queryKey: ["reports", session.env, "view", id],
        queryFn: () => adminRequest(session, "GET", `/v1/admin/reports/${id}`) as Promise<ReportDetail>,
        enabled: true,
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        retry: false,
    });
    const data = report.data;
    usePageCrumb(data ? reasonLabel(data.reason) : null);
    const name = useNames(
        session,
        ["reports", session.env],
        data
            ? [data.reporter, data.target, ...data.messages.map((message) => message.sender)].filter(
                  (uuid): uuid is string => !!uuid,
              )
            : [],
    );

    return (
        <div className="flex flex-col gap-3 px-5 py-4">
            <Link
                to="/reports"
                search={(prev) => ({ ...prev, id: undefined })}
                className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground md:hidden"
            >
                <ArrowLeft className="size-4" />
                All reports
            </Link>
            {report.isPending ? (
                <div className="flex flex-col gap-4" role="status" aria-label="Loading the report">
                    <Skeleton className="h-14" />
                    <Skeleton className="h-64" />
                </div>
            ) : !data ? (
                <ErrorBanner error={friendlyError(report.error, "this report")} />
            ) : (
                <ReportBody report={data} name={name} />
            )}
        </div>
    );
}

function ReportBody({ report, name }: { report: ReportDetail; name: (uuid: string) => string }) {
    const picked = report.messages.filter((message) => !message.is_context).length;
    const context = report.messages.length - picked;
    const chat = report.group && chatName(report.group);

    return (
        <>
            <div className="flex flex-col gap-1">
                <h1 className="text-xl font-semibold">{reasonLabel(report.reason)}</h1>
                <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                    <Who uuid={report.reporter} name={name} size="md" link />
                    <span>reported</span>
                    <TargetWho report={report} name={name} size="md" link />
                    <span>
                        {report.messages.length
                            ? `· ${whenText(report.created_at)} · ${plural(picked, "message picked", "messages picked")}`
                            : `· ${whereText(report)} · ${shortWhen(report.created_at)}`}
                    </span>
                </div>
            </div>
            <dl className="grid grid-cols-[70px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Note</dt>
                <dd className="break-words whitespace-pre-wrap">{report.note || <Muted>None</Muted>}</dd>
                {chat && (
                    <>
                        <dt className="text-muted-foreground">Chat</dt>
                        <dd>{chat}</dd>
                    </>
                )}
                {report.lfg_card_id && (
                    <>
                        <dt className="text-muted-foreground">LFG card</dt>
                        <dd className="font-mono text-xs break-all select-all">{report.lfg_card_id}</dd>
                    </>
                )}
            </dl>
            {report.messages.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center">
                    <span className="grid size-8 place-items-center rounded-md bg-muted">
                        <MessagesSquare className="size-4" />
                    </span>
                    <div>
                        <div className="text-sm font-medium">No messages picked</div>
                        <div className="text-sm text-muted-foreground">
                            Reports on an LFG card or a profile with no messages picked have no context.
                        </div>
                    </div>
                </div>
            ) : (
                <MessageList messages={report.messages} name={name} />
            )}
            {context > 0 && (
                <span className="flex items-start gap-1.5 text-xs text-muted-foreground">
                    <Lock className="mt-0.5 size-3 shrink-0" />
                    {context === 1
                        ? "1 context row is kept with this report and outlives later deletes."
                        : `${context} context rows are kept with this report and outlive later deletes.`}{" "}
                    Reports keep up to 100, nearest to the picked messages first.
                </span>
            )}
        </>
    );
}

function MessageList({ messages, name }: { messages: ReportedMessage[]; name: (uuid: string) => string }) {
    const [showEarlier, setShowEarlier] = useState(false);
    const [showLater, setShowLater] = useState(false);
    const pickedAt = messages.flatMap((message, index) => (message.is_context ? [] : [index]));
    const first = pickedAt.length ? pickedAt[0] : 0;
    const last = pickedAt.length ? pickedAt[pickedAt.length - 1] : messages.length - 1;
    const from = showEarlier ? 0 : Math.max(0, first - SHOWN_AROUND_PICKED);
    const to = showLater ? messages.length : Math.min(messages.length, last + SHOWN_AROUND_PICKED + 1);
    const hiddenEarlier = from;
    const hiddenLater = messages.length - to;

    return (
        <div className="flex flex-col overflow-hidden rounded-lg border">
            {hiddenEarlier > 0 && (
                <MoreRow onClick={() => setShowEarlier(true)}>{plural(hiddenEarlier, "earlier context message", "earlier context messages")}</MoreRow>
            )}
            {messages.slice(from, to).map((message) => (
                <MessageRow key={message.message_id} message={message} name={name} />
            ))}
            {hiddenLater > 0 && (
                <MoreRow onClick={() => setShowLater(true)}>{plural(hiddenLater, "later context message", "later context messages")}</MoreRow>
            )}
        </div>
    );
}

function MoreRow({ onClick, children }: { onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex items-center justify-center gap-1.5 border-t px-3.5 py-[7px] text-xs text-muted-foreground first:border-t-0 hover:bg-muted/50 hover:text-foreground"
        >
            <ChevronDown className="size-3" />
            {children}
        </button>
    );
}

function MessageRow({ message, name }: { message: ReportedMessage; name: (uuid: string) => string }) {
    const context = !!message.is_context;
    const tombstone = !!message.deleted_at && !message.content;
    const author = message.sender
        ? name(message.sender)
        : message.external_author
          ? `Discord user ${message.external_author.name}`
          : "Unknown player";

    return (
        <div
            className={cn(
                "flex gap-2.5 border-t px-3.5 py-1.5 first:border-t-0",
                !context && "bg-[color-mix(in_oklab,var(--destructive)_7%,transparent)]",
            )}
        >
            <div className={cn("flex min-w-0 flex-1 items-start gap-2.5", context && "opacity-50")}>
                {tombstone ? (
                    <span className="grid size-6 shrink-0 place-items-center rounded-[4px] bg-muted" aria-hidden>
                        <MessageSquareX className="size-3" />
                    </span>
                ) : message.external_author && !message.sender ? (
                    <PlayerAvatar name={message.external_author.name} discordOnly size="md" />
                ) : (
                    <PlayerAvatar name={author} uuid={message.sender} size="md" />
                )}
                <div className="flex min-w-0 grow flex-col gap-[3px]">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {message.sender ? (
                            <ProfileLink uuid={message.sender} className="text-[13px] font-medium">
                                {author}
                            </ProfileLink>
                        ) : (
                            <b className="text-[13px] font-medium">{author}</b>
                        )}
                        <span className="text-muted-foreground">{whenText(message.sent_at)}</span>
                        {!context && (
                            <Tag tone="red" square icon={<Flag />}>
                                Reported
                            </Tag>
                        )}
                        {context && (
                            <Tag tone="gray" square>
                                Context
                            </Tag>
                        )}
                        {message.deleted_at && !tombstone && (
                            <Tag tone="outline" square icon={<Trash2 />}>
                                Deleted {shortWhen(message.deleted_at)}
                            </Tag>
                        )}
                        {message.edited_at && <span className="text-muted-foreground">(edited)</span>}
                    </div>
                    <div className="text-sm break-words whitespace-pre-wrap">
                        {tombstone ? (
                            <span className="text-muted-foreground italic">Deleted message. Its text was erased 30 days after it was deleted.</span>
                        ) : (
                            message.content
                        )}
                    </div>
                    {message.edits.map((edit, index) => (
                        <div
                            key={index}
                            className="mt-0.5 max-w-full border-l-2 py-0.5 pl-2 text-xs text-muted-foreground break-words whitespace-pre-wrap"
                        >
                            Earlier version, {shortWhen(index === 0 ? message.sent_at : message.edits[index - 1].replaced_at)}: {edit.content}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
