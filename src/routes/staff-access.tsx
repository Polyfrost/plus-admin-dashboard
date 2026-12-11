import { createFileRoute, Link } from "@tanstack/react-router";
import { useSession } from "@/lib/session";
import { Page, PageHeader } from "@/components/page";
import { Badge, ErrorBanner, Muted, Table } from "@/components/store/shared";
import { EmptyList, FilterSelect, ListSkeleton, Toolbar, formatDate, friendlyError } from "@/components/store/kit";
import { MoreButton, useCursorList, useNames } from "@/components/chat/shared";
import { NamedPlayer, PlayerFilter, useResolvedPlayer } from "@/components/moderation/shared";

const SCOPES = [
    { value: "impersonation", label: "Signed in as player" },
    { value: "message_history", label: "Message history" },
    { value: "report", label: "Opened a report" },
] as const;
type Scope = (typeof SCOPES)[number]["value"];

const SCOPE_TONES: Record<string, "amber" | "blue" | "gray"> = {
    impersonation: "amber",
    message_history: "blue",
    report: "gray",
};

interface AccessEntry {
    id: number;
    staff: string | null;
    api_token: string | null;
    target: string | null;
    scope: string;
    reason: string | null;
    group_id: number | null;
    message_id: number | null;
    report_id: number | null;
    at: string;
}

interface AccessSearch {
    scope?: Scope;
    staff?: string;
    target?: string;
}

export const Route = createFileRoute("/staff-access")({
    component: StaffAccess,
    validateSearch: (search: Record<string, unknown>): AccessSearch => ({
        scope: SCOPES.find((option) => option.value === search.scope)?.value,
        staff: typeof search.staff === "string" && search.staff.trim() ? search.staff.trim() : undefined,
        target: typeof search.target === "string" && search.target.trim() ? search.target.trim() : undefined,
    }),
});

function StaffAccess() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const session = useSession();
    const staff = useResolvedPlayer(session, search.staff);
    const target = useResolvedPlayer(session, search.target);
    const filtered = !!(search.scope || search.staff || search.target);

    const params = new URLSearchParams();
    if (search.scope) params.set("scope", search.scope);
    if (staff.uuid) params.set("staff", staff.uuid);
    if (target.uuid) params.set("target", target.uuid);
    const query = params.toString();
    const set = (next: Partial<AccessSearch>) =>
        navigate({ search: (prev) => ({ ...prev, ...next }), replace: true, resetScroll: false });

    return (
        <Page>
            <PageHeader
                title="Staff access log"
                description="Every time staff signed in as a player, read a message's history or opened a report, with the reason they gave."
            />
            <Toolbar>
                <FilterSelect label="Kind" value={search.scope} onChange={(scope) => set({ scope })} options={SCOPES} all="All kinds" />
                <PlayerFilter label="Staff member" value={search.staff} onChange={(next) => set({ staff: next })} />
                <PlayerFilter label="Player" value={search.target} onChange={(next) => set({ target: next })} />
            </Toolbar>
            <ErrorBanner error={staff.error ?? target.error} />
            {staff.ready && target.ready && (
                <AccessTable
                    key={query}
                    path={`/v1/admin/staff-access${query && `?${query}`}`}
                    filtered={filtered}
                    onReset={() => navigate({ search: {}, replace: true })}
                />
            )}
        </Page>
    );
}

function AccessTable({ path, filtered, onReset }: { path: string; filtered: boolean; onReset: () => void }) {
    const session = useSession();
    const list = useCursorList<AccessEntry>(session, ["staff-access", session.env], path);

    if (list.isPending) return <ListSkeleton />;
    if (!list.data) return <ErrorBanner error={friendlyError(list.error, "the staff access log")} />;
    const pages = list.data.pages;
    if (!pages.some((page) => page.items.length)) return <EmptyList filtered={filtered} noun="entries" onReset={onReset} />;

    return (
        <>
            <Table headers={["When", "Who", "What", "Player", "Reason", "Details"]} empty={false}>
                {pages.map((page, index) => (
                    <AccessRows key={index} items={page.items} />
                ))}
            </Table>
            <ErrorBanner error={list.error} />
            <MoreButton list={list} />
        </>
    );
}

function AccessRows({ items }: { items: AccessEntry[] }) {
    const session = useSession();
    const name = useNames(
        session,
        ["staff-access", session.env],
        items.flatMap((entry) => [entry.staff, entry.target].filter((uuid): uuid is string => !!uuid)),
    );

    return (
        <>
            {items.map((entry) => (
                <tr key={entry.id}>
                    <td className="whitespace-nowrap">{formatDate(entry.at)}</td>
                    <td>
                        {entry.staff ? (
                            <NamedPlayer uuid={entry.staff} name={name} />
                        ) : entry.api_token ? (
                            <>
                                API token <span className="font-medium">{entry.api_token}</span>
                            </>
                        ) : (
                            <Muted>Unknown</Muted>
                        )}
                    </td>
                    <td>
                        <Badge tone={SCOPE_TONES[entry.scope] ?? "gray"}>
                            {SCOPES.find((option) => option.value === entry.scope)?.label ?? entry.scope}
                        </Badge>
                    </td>
                    <td>{entry.target ? <NamedPlayer uuid={entry.target} name={name} /> : <Muted>None</Muted>}</td>
                    <td className="max-w-sm whitespace-pre-wrap break-words">
                        {entry.reason ?? <Muted>{entry.report_id ? "Not needed for reports" : "None given"}</Muted>}
                    </td>
                    <td className="text-xs text-muted-foreground">
                        <Details entry={entry} />
                    </td>
                </tr>
            ))}
        </>
    );
}

function Details({ entry }: { entry: AccessEntry }) {
    const parts = [
        entry.report_id != null && (
            <Link key="report" to="/reports" search={{ id: entry.report_id }} className="text-primary hover:underline">
                Report #{entry.report_id}
            </Link>
        ),
        entry.group_id != null && <span key="group">Chat #{entry.group_id}</span>,
        entry.message_id != null && <span key="message">Message #{entry.message_id}</span>,
    ].filter(Boolean);
    if (!parts.length) return <Muted>None</Muted>;
    return <div className="flex flex-col gap-0.5">{parts}</div>;
}
