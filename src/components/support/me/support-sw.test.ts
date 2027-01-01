// @vitest-environment node
import { readFileSync } from "node:fs";
import { MessageChannel, type MessagePort } from "node:worker_threads";
import { expect, test, vi } from "vitest";

const source = readFileSync("public/support-sw.js", "utf8");
const ORIGIN = "https://panel.example";
const CHROME = "Mozilla/5.0 Chrome/130.0 Safari/537.36";
const SAFARI = "Mozilla/5.0 (Macintosh) Version/18.0 Safari/605.1.15";

interface Tab {
    path: string;
    focused?: boolean;
}

function tab({ path, focused = false }: Tab) {
    const opened: string[] = [];
    const client = {
        url: `${ORIGIN}/`,
        opened,
        focus: vi.fn(async () => client),
        navigate: vi.fn(async () => client),
        postMessage: (message: { type: string; hash?: string }, [port]: MessagePort[]) => {
            if (message.type === "support:open") opened.push(message.hash!);
            port!.postMessage(message.type === "support:where" ? { path, focused } : true);
        },
    };
    return client;
}

function worker(tabs: ReturnType<typeof tab>[], agent = CHROME) {
    const handlers: Record<string, (event: object) => void> = {};
    const closed = vi.fn();
    const fetched = vi.fn(async (..._: unknown[]) => new Response("{}"));
    const self = {
        addEventListener: (name: string, handler: (event: object) => void) => (handlers[name] = handler),
        location: new URL(`${ORIGIN}/support-sw.js?api=https%3A%2F%2Fapi.example`),
        navigator: { userAgent: agent },
        clients: { matchAll: async () => tabs, openWindow: vi.fn(async () => null) },
        registration: {
            showNotification: vi.fn(async (..._: unknown[]) => undefined),
            getNotifications: async () => [{ close: closed }],
            pushManager: { getSubscription: async () => null, subscribe: vi.fn(async (_: object) => subscription("https://push.example/new")) },
        },
    };
    new Function("self", "MessageChannel", "fetch", source)(self, MessageChannel, fetched);
    const fire = async (name: string, event: object) => {
        let work: unknown;
        handlers[name]!({ ...event, waitUntil: (promise: unknown) => (work = promise) });
        await work;
    };
    const push = (payload: object) => fire("push", { data: { json: () => payload } });
    return { self, fire, push, closed, fetched, shown: self.registration.showNotification };
}

const subscription = (endpoint: string) => ({ endpoint, options: { applicationServerKey: "key" }, toJSON: () => ({ endpoint }) });
const reply = { kind: "owner_reply", title: "Ticket #1", body: "New reply on ticket #1.", ticket_id: "t1" };

test("a ticket open in a focused window gets no notification", async () => {
    const sw = worker([tab({ path: "/support/tickets/t1", focused: true })]);
    await sw.push(reply);
    expect(sw.shown).not.toHaveBeenCalled();
});

test("Safari gets a silent one that closes at once, so it keeps the subscription", async () => {
    const sw = worker([tab({ path: "/support/tickets/t1", focused: true })], SAFARI);
    await sw.push(reply);
    expect(sw.shown.mock.calls[0]![1]).toMatchObject({ silent: true });
    expect(sw.closed).toHaveBeenCalled();
});

test("other tickets, unfocused windows and link approvals still notify, one per ticket", async () => {
    for (const open of [{ path: "/support/tickets/t2", focused: true }, { path: "/support/tickets/t1" }]) {
        const sw = worker([tab(open)]);
        await sw.push(reply);
        expect(sw.shown.mock.calls[0]![1]).toMatchObject({ tag: "support-ticket-t1", renotify: true });
    }
    const sw = worker([tab({ path: "/support/tickets/t1", focused: true })]);
    await sw.push({ ...reply, link_approval_id: "a1" });
    expect(sw.shown.mock.calls[0]![1]).toMatchObject({ tag: "support-link-a1" });
});

function tray(sw: ReturnType<typeof worker>, replaces: boolean) {
    const open: { tag: string; data: object; close: () => void }[] = [];
    sw.shown.mockImplementation(async (_, options) => {
        const next = { ...(options as { tag: string; data: object }), close: () => void open.splice(open.indexOf(next), 1) };
        if (replaces) open.filter((shown) => shown.tag === next.tag).forEach((shown) => shown.close());
        open.push(next);
    });
    sw.self.registration.getNotifications = (async ({ tag }: { tag: string }) => open.filter((shown) => shown.tag === tag)) as never;
    return open;
}

test("pushes that waited for the browser to start share one notification", async () => {
    vi.useFakeTimers();
    try {
        const sent_at = Date.now() - 8 * 60 * 60 * 1000;
        const arrive = async (sw: ReturnType<typeof worker>, tickets: string[]) => {
            const before = sw.shown.mock.calls.length;
            const pushes = Promise.all(tickets.map((ticket_id) => sw.push({ ...reply, url: `/support/tickets/${ticket_id}`, ticket_id, sent_at })));
            await vi.advanceTimersByTimeAsync(0);
            expect(sw.shown.mock.calls.length).toBeGreaterThan(before);
            await vi.advanceTimersByTimeAsync(2000);
            await pushes;
        };
        const sw = worker([]);
        const open = tray(sw, true);
        await arrive(sw, ["t1"]);
        expect(open).toMatchObject([{ body: reply.body, data: { url: `${ORIGIN}/#/support/tickets/t1` } }]);
        await arrive(sw, ["t1"]);
        expect(open).toMatchObject([{ body: "2 support updates, on 1 ticket", data: { url: `${ORIGIN}/#/support/tickets/t1` } }]);
        await arrive(sw, ["t1", "t2", "t3"]);
        expect(open).toMatchObject([{ body: "5 support updates, on 3 tickets", silent: true, data: { url: `${ORIGIN}/#/support/feed` } }]);
        expect(sw.shown).toHaveBeenCalledTimes(4);
        await sw.push({ ...reply, ticket_id: "t4", sent_at: Date.now() });
        expect(open).toHaveLength(2);
        expect(open[1]).toMatchObject({ tag: "support-ticket-t4", renotify: true });

        const safari = worker([], SAFARI);
        const stacked = tray(safari, false);
        await arrive(safari, ["t1", "t2", "t3"]);
        expect(safari.shown).toHaveBeenCalledTimes(3);
        expect(stacked).toMatchObject([{ body: "3 support updates, on 3 tickets" }]);
    } finally {
        vi.useRealTimers();
    }
});

test("late pushes don't hold back the next ones the browser has waiting", async () => {
    vi.useFakeTimers();
    try {
        const sent_at = Date.now() - 8 * 60 * 60 * 1000;
        const sw = worker([]);
        const open = tray(sw, true);
        for (let page = 0; page < 3; page++) {
            const pushes = Array.from({ length: 10 }, (_, index) => sw.push({ ...reply, ticket_id: `t${page * 10 + index}`, sent_at }));
            let done = false;
            void Promise.all(pushes).then(() => (done = true));
            await vi.advanceTimersByTimeAsync(0);
            expect(done).toBe(true);
        }
        expect(sw.shown).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(2000);
        expect(sw.shown).toHaveBeenCalledTimes(2);
        expect(open).toMatchObject([{ body: "30 support updates, on 30 tickets" }]);
    } finally {
        vi.useRealTimers();
    }
});

test("a late notification from the day before isn't counted again", async () => {
    vi.useFakeTimers();
    try {
        const sw = worker([]);
        const open = tray(sw, true);
        const arrive = async (ticket_id: string) => {
            await sw.push({ ...reply, ticket_id, sent_at: Date.now() - 8 * 60 * 60 * 1000 });
            await vi.advanceTimersByTimeAsync(2000);
        };
        await arrive("t1");
        await arrive("t2");
        expect(open).toMatchObject([{ body: "2 support updates, on 2 tickets" }]);
        await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
        await arrive("t3");
        expect(sw.shown.mock.lastCall![1]).toMatchObject({ body: reply.body, data: { ticket_id: "t3" } });
    } finally {
        vi.useRealTimers();
    }
});

test("a click goes to the tab that shows the ticket and opens it by its hash route", async () => {
    const [other, same] = [tab({ path: "/support/tickets/t2" }), tab({ path: "/support/tickets/t1" })];
    const sw = worker([other, same]);
    await sw.fire("notificationclick", {
        action: "",
        notification: { close: vi.fn(), data: { url: `${ORIGIN}/#/support/tickets/t1` } },
    });
    expect(same.focus).toHaveBeenCalled();
    expect(same.opened).toEqual(["#/support/tickets/t1"]);
    expect(other.focus).not.toHaveBeenCalled();
    expect(sw.self.clients.openWindow).not.toHaveBeenCalled();
});

test("a subscription the browser replaced is saved again and the old one removed", async () => {
    const sw = worker([]);
    await sw.fire("pushsubscriptionchange", { oldSubscription: subscription("https://push.example/old") });
    const sent = sw.fetched.mock.calls.map(([url, init]) => [url, (init as RequestInit).method, JSON.parse((init as RequestInit).body as string)]);
    const url = "https://api.example/v1/admin/support/me/push";
    expect(sent).toEqual([
        [url, "POST", { endpoint: "https://push.example/new" }],
        [url, "DELETE", { endpoint: "https://push.example/old" }],
    ]);
});
