import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { adminRequest } from "@/lib/store-api";
import { useSession } from "@/lib/session";
import { Page, PageHeader } from "@/components/page";
import { Badge, Block, ErrorBanner, Fact, Muted, Table } from "@/components/store/shared";
import { EmptyList, FilterSelect, ListSkeleton, Toolbar, formatDate, friendlyError } from "@/components/store/kit";
import { MoreButton, useCursorList, useNames } from "@/components/chat/shared";
import { NamedPlayer, PlayerFilter, useResolvedPlayer } from "@/components/moderation/shared";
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

const GROUP_KINDS: Record<string, string> = {
    dm: "Direct message",
    group: "Group chat",
    party: "Party chat",
    support: "Support chat",
};

interface DiscordUser {
    id: string;
    name: string;
}

interface ReportSummary {
    id: number;
    reporter: string | null;
    target: string | null;
    target_discord_user?: DiscordUser | null;
    group_id: number | null;
    lfg_card_id: string | null;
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
}

interface ReportDetail extends ReportSummary {
    group: { id: number; kind: string; name: string | null } | null;
    messages: ReportedMessage[];
}

interface ReportsSearch {
    id?: number;
    reason?: Reason;
    target?: string;
}

export const Route = createFileRoute("/reports")({
    component: Reports,
    validateSearch: (search: Record<string, unknown>): ReportsSearch => {
        const id = Number(search.id);
        return {
            id: Number.isInteger(id) && id > 0 ? id : undefined,
            reason: REASONS.find((option) => option.value === search.reason)?.value,
            target: typeof search.target === "string" && search.target.trim() ? search.target.trim() : undefined,
        };
    },
});

function Reports() {
    const { id } = Route.useSearch();
    return <Page>{id ? <ReportView id={id} /> : <ReportList />}</Page>;
}

function ReportList() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const session = useSession();
    const target = useResolvedPlayer(session, search.target);
    const filtered = !!(search.reason || search.target);

    const params = new URLSearchParams();
    if (search.reason) params.set("reason", search.reason);
    if (target.uuid) params.set("target", target.uuid);
    const query = params.toString();

    return (
        <>
            <PageHeader title="Reports" description="Reports players sent from the game, newest first. Each one keeps a copy of the reported messages." />
            <Toolbar>
                <FilterSelect
                    label="Reason"
                    value={search.reason}
                    onChange={(reason) => navigate({ search: (prev) => ({ ...prev, reason }), replace: true, resetScroll: false })}
                    options={REASONS}
                    all="All reasons"
                />
                <PlayerFilter
                    label="Reported player"
                    value={search.target}
                    onChange={(next) => navigate({ search: (prev) => ({ ...prev, target: next }), replace: true, resetScroll: false })}
                />
            </Toolbar>
            <ErrorBanner error={target.error} />
            {target.ready && (
                <ReportTable
                    key={query}
                    path={`/v1/admin/reports${query && `?${query}`}`}
                    filtered={filtered}
                    onReset={() => navigate({ search: {}, replace: true })}
                />
            )}
        </>
    );
}

function ReportTable({ path, filtered, onReset }: { path: string; filtered: boolean; onReset: () => void }) {
    const session = useSession();
    const list = useCursorList<ReportSummary>(session, ["reports", session.env], path);

    if (list.isPending) return <ListSkeleton />;
    if (!list.data) return <ErrorBanner error={friendlyError(list.error, "reports")} />;
    const pages = list.data.pages;
    if (!pages.some((page) => page.items.length)) return <EmptyList filtered={filtered} noun="reports" onReset={onReset} />;

    return (
        <>
            <Table headers={["Report", "Reason", "Reported", "Sent by", "Messages", "Sent"]} empty={false}>
                {pages.map((page, index) => (
                    <ReportRows key={index} items={page.items} />
                ))}
            </Table>
            <ErrorBanner error={list.error} />
            <MoreButton list={list} />
        </>
    );
}

function ReportRows({ items }: { items: ReportSummary[] }) {
    const session = useSession();
    const name = useNames(
        session,
        ["reports", session.env],
        items.flatMap((report) => [report.reporter, report.target].filter((uuid): uuid is string => !!uuid)),
    );

    return (
        <>
            {items.map((report) => (
                <tr key={report.id}>
                    <td>
                        <Link
                            to="/reports"
                            search={(prev) => ({ ...prev, id: report.id })}
                            className="font-medium text-primary hover:underline"
                        >
                            #{report.id}
                        </Link>
                        {report.note && (
                            <div className="max-w-xs truncate text-xs text-muted-foreground" title={report.note}>
                                {report.note}
                            </div>
                        )}
                    </td>
                    <td>{reasonLabel(report.reason)}</td>
                    <td>
                        <Target report={report} name={name} />
                    </td>
                    <td>
                        <NamedPlayer uuid={report.reporter} name={name} />
                    </td>
                    <td className="tabular-nums">{report.message_count || <Muted>None</Muted>}</td>
                    <td className="whitespace-nowrap">{formatDate(report.created_at)}</td>
                </tr>
            ))}
        </>
    );
}

function Target({ report, name }: { report: ReportSummary; name: (uuid: string) => string }) {
    if (report.target) return <NamedPlayer uuid={report.target} name={name} />;
    if (report.target_discord_user) return <>Discord user {report.target_discord_user.name}</>;
    if (report.lfg_card_id) return <Muted>A Looking for group card</Muted>;
    return <Muted>No single player</Muted>;
}

function ReportView({ id }: { id: number }) {
    const session = useSession();
    const report = useQuery({
        queryKey: ["reports", session.env, "view", id],
        queryFn: () => adminRequest(session, "GET", `/v1/admin/reports/${id}`) as Promise<ReportDetail>,
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        retry: false,
    });
    const data = report.data;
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
        <>
            <Link
                to="/reports"
                search={(prev) => ({ ...prev, id: undefined })}
                className="-mb-2 flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
                <ArrowLeft className="size-4" />
                All reports
            </Link>
            <PageHeader title={`Report #${id}`} description="Opening a report adds an entry to the staff access log." />
            {report.isPending ? (
                <div className="flex flex-col gap-4" role="status" aria-label="Loading the report">
                    <Skeleton className="h-24" />
                    <Skeleton className="h-64" />
                </div>
            ) : !data ? (
                <ErrorBanner error={friendlyError(report.error, "this report")} />
            ) : (
                <>
                    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Fact label="Reason">{reasonLabel(data.reason)}</Fact>
                        <Fact label="Reported">
                            <Target report={data} name={name} />
                        </Fact>
                        <Fact label="Sent by">
                            <NamedPlayer uuid={data.reporter} name={name} />
                        </Fact>
                        <Fact label="Sent">{formatDate(data.created_at)}</Fact>
                        {data.group && (
                            <Fact label="Chat">
                                {data.group.name ?? GROUP_KINDS[data.group.kind] ?? data.group.kind}
                                <span className="block text-xs text-muted-foreground">
                                    {data.group.name && `${GROUP_KINDS[data.group.kind] ?? data.group.kind} · `}#{data.group.id}
                                </span>
                            </Fact>
                        )}
                        {data.lfg_card_id && (
                            <Fact label="Looking for group card">
                                <span className="font-mono text-xs select-all">{data.lfg_card_id}</span>
                            </Fact>
                        )}
                    </dl>
                    <Block title="Note">
                        {data.note ? (
                            <p className="rounded-lg border bg-card px-4 py-3 text-sm whitespace-pre-wrap">{data.note}</p>
                        ) : (
                            <p className="text-sm text-muted-foreground">The player didn't add a note.</p>
                        )}
                    </Block>
                    <Block title="Messages" count={data.messages.length} note="Copied when the report was sent, with every earlier version of edited ones.">
                        {data.messages.length === 0 ? (
                            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                                This report has no messages.
                            </p>
                        ) : (
                            <ul className="flex flex-col gap-2">
                                {data.messages.map((message) => (
                                    <li key={message.message_id}>
                                        <MessageCard message={message} name={name} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Block>
                </>
            )}
        </>
    );
}

function MessageCard({ message, name }: { message: ReportedMessage; name: (uuid: string) => string }) {
    return (
        <article className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3 text-sm">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium">
                    {message.sender ? (
                        <NamedPlayer uuid={message.sender} name={name} />
                    ) : message.external_author ? (
                        `Discord user ${message.external_author.name}`
                    ) : (
                        <Muted>Unknown sender</Muted>
                    )}
                </span>
                <span className="text-xs text-muted-foreground">{formatDate(message.sent_at)}</span>
                {message.edited_at && <Badge tone="blue">Edited {formatDate(message.edited_at)}</Badge>}
                {message.deleted_at && <Badge tone="red">Deleted {formatDate(message.deleted_at)}</Badge>}
                <span className="ml-auto font-mono text-xs text-muted-foreground">#{message.message_id}</span>
            </header>
            {message.content ? <p className="whitespace-pre-wrap break-words">{message.content}</p> : <Muted>No text</Muted>}
            {message.edits.length > 0 && (
                <div className="flex flex-col gap-2 border-t pt-2">
                    <span className="text-xs font-medium text-muted-foreground">Earlier versions, oldest first</span>
                    <ol className="flex flex-col gap-2">
                        {message.edits.map((edit, index) => (
                            <li key={index} className="rounded-md bg-muted/40 px-3 py-2">
                                <p className="whitespace-pre-wrap break-words">{edit.content || <Muted>No text</Muted>}</p>
                                <span className="text-xs text-muted-foreground">Replaced {formatDate(edit.replaced_at)}</span>
                            </li>
                        ))}
                    </ol>
                </div>
            )}
        </article>
    );
}
