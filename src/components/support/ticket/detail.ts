import { useEffect } from "react";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import { query, supportKey, supportRequest, ticketPath, useSupportQuery } from "@/lib/support/api";
import type { Page, TicketDetail, TicketSummary } from "@/lib/support/types";

type TicketList = InfiniteData<Page<TicketSummary>> | Page<TicketSummary> | TicketSummary[];

function readIn(rows: TicketSummary[], id: string): TicketSummary[] {
    return rows.some((row) => row.id === id && row.unread) ? rows.map((row) => (row.id === id ? { ...row, unread: false } : row)) : rows;
}

export function withTicketRead(list: TicketList | undefined, id: string): TicketList | undefined {
    if (Array.isArray(list)) return readIn(list, id);
    if (list && "pages" in list) {
        const pages = list.pages.map((page) => {
            const items = readIn(page.items, id);
            return items === page.items ? page : { ...page, items };
        });
        return pages.some((page, index) => page !== list.pages[index]) ? { ...list, pages } : list;
    }
    if (list?.items) {
        const items = readIn(list.items, id);
        return items === list.items ? list : { ...list, items };
    }
    return list;
}

/** Loading a ticket marks it read on the server, so a hidden tab has to ask not to. */
export function useTicketQuery(id: string | null, options: { enabled?: boolean; refetchOnMount?: "always"; refetchOnWindowFocus?: "always" }) {
    const session = useSession();
    return useSupportQuery<TicketDetail>(["ticket", id], id ? ticketPath(id) : null, {
        queryFn: () =>
            supportRequest<TicketDetail>(
                session,
                "GET",
                ticketPath(id!, query({ mark_read: document.visibilityState === "visible" ? undefined : false })),
            ),
        ...options,
    });
}

export function useTicketDetail(id: string) {
    const session = useSession();
    const client = useQueryClient();
    const detail = useTicketQuery(id, { refetchOnMount: "always", refetchOnWindowFocus: "always" });
    const { data } = detail;
    useEffect(() => {
        if (data?.unread !== false) return;
        const lists = { queryKey: supportKey(session.env, "tickets") };
        const loading = client.isFetching(lists) > 0;
        let changed = false;
        client.setQueriesData<TicketList>(lists, (list) => {
            const next = withTicketRead(list, id);
            changed ||= next !== list;
            return next;
        });
        if (changed || loading) void client.invalidateQueries(lists);
    }, [client, data, id, session.env]);
    return detail;
}
