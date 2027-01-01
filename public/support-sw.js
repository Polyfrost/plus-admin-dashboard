self.addEventListener("install", () => {
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
});

const METHODS = ["POST", "PUT", "DELETE"];

function readPayload(event) {
    if (!event.data) return {};
    try {
        const parsed = event.data.json();
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
        return { body: event.data.text() };
    }
}

function apiOrigin() {
    const value = new URLSearchParams(self.location.search).get("api");
    if (!value) return null;
    try {
        const url = new URL(value);
        if (url.protocol !== "https:" && url.protocol !== "http:") return null;
        return url.origin;
    } catch {
        return null;
    }
}

function targetPath(data) {
    if (typeof data.url === "string" && data.url) return data.url;
    if (data.ticket_id) return "/support/tickets/" + encodeURIComponent(data.ticket_id);
    const item = data.item_id || data.alert_id;
    if (item) return "/support/feed?item=" + encodeURIComponent(item);
    return "/support/feed";
}

function appUrl(path) {
    const origin = self.location.origin;
    let url;
    try {
        url = new URL(path, origin);
    } catch {
        return origin + "/#/support/feed";
    }
    if (url.origin !== origin) return origin + "/#/support/feed";
    if (url.hash.startsWith("#/")) return origin + "/" + url.hash;
    return origin + "/#" + url.pathname + url.search;
}

function readActions(payload) {
    if (!Array.isArray(payload.actions)) return [];
    return payload.actions.filter(
        (action) =>
            action &&
            typeof action.action === "string" &&
            typeof action.title === "string" &&
            typeof action.path === "string" &&
            action.path.startsWith("/") &&
            METHODS.includes(action.method),
    );
}

function maxActions() {
    const limit = self.Notification && typeof self.Notification.maxActions === "number" ? self.Notification.maxActions : 2;
    return Math.max(0, limit);
}

async function setBadge(count) {
    if (typeof count !== "number" || !Number.isFinite(count)) return;
    const nav = self.navigator;
    try {
        if (count > 0 && nav.setAppBadge) await nav.setAppBadge(count);
        else if (count <= 0 && nav.clearAppBadge) await nav.clearAppBadge();
    } catch {
        return;
    }
}

async function refreshBadge(origin) {
    try {
        const response = await fetch(origin + "/v1/admin/support/feed", { credentials: "include" });
        if (!response.ok) return;
        const body = await response.json();
        const items = Array.isArray(body) ? body : body && Array.isArray(body.items) ? body.items : null;
        if (items) await setBadge(items.length);
    } catch {
        return;
    }
}

// client.url can keep the address the tab was opened with, so hash routes have to be asked for.
function ask(client, message) {
    return new Promise((resolve) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => resolve(null), 300);
        channel.port1.onmessage = (event) => {
            clearTimeout(timer);
            channel.port1.close();
            resolve(event.data);
        };
        client.postMessage(message, [channel.port2]);
    });
}

async function openTabs() {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const sameOrigin = windows.filter((client) => client.url.startsWith(self.location.origin));
    return Promise.all(sameOrigin.map(async (client) => ({ client, at: await ask(client, { type: "support:where" }) })));
}

const shows = (tab, target) => !!tab.at && tab.at.path === new URL(target).hash.slice(1).split("?")[0];

function tagOf(payload) {
    if (typeof payload.tag === "string" && payload.tag) return payload.tag;
    if (payload.link_approval_id) return "support-link-" + payload.link_approval_id;
    if (payload.alert_id) return "support-alert-" + payload.alert_id;
    if (payload.ticket_id) return "support-ticket-" + payload.ticket_id;
    return null;
}

// Safari ends the subscription when a push shows nothing, also with the panel in focus.
const mustShow = () => /safari/i.test(self.navigator.userAgent) && !/chrom|android|edg/i.test(self.navigator.userAgent);

const LATE_MS = 30 * 60 * 1000;
const LATE_BATCH_MS = 2000;
// How long the backend lets a push wait. Older ones belong to an earlier start of the browser.
const LATE_MAX_MS = 24 * 60 * 60 * 1000;
const LATE_TAG = "support-late";
let lateBatch = null;
let lateQueue = Promise.resolve();

const isLate = (payload) => typeof payload.sent_at === "number" && Date.now() - payload.sent_at > LATE_MS;

async function drawLate(batch) {
    const shown = await self.registration.getNotifications({ tag: LATE_TAG }).catch(() => []);
    const lists = shown.map((notification) => (notification.data && notification.data.late) || []);
    // Firefox can also return notifications that a restart took off the screen.
    const earlier = lists.reduce((most, list) => (list.length > most.length ? list : most), []).filter((push) => Date.now() - push.sent_at < LATE_MAX_MS);
    const late = [...earlier, ...batch.map((push) => push.late)];
    // Safari doesn't always replace a notification with the same tag.
    if (mustShow()) for (const notification of shown) notification.close();
    if (late.length === 1) {
        const [{ title, options }] = batch;
        await self.registration.showNotification(title, { ...options, tag: LATE_TAG, renotify: false, data: { ...options.data, late } });
        return;
    }
    const updates = late.reduce((sum, push) => sum + push.updates, 0);
    const tickets = late.every((push) => push.ticket) ? new Set(late.map((push) => push.ticket)).size : 0;
    const urls = new Set(late.map((push) => push.url));
    await self.registration.showNotification("While you were away", {
        body: updates + " support updates" + (tickets > 0 ? ", on " + tickets + (tickets === 1 ? " ticket" : " tickets") : ""),
        icon: "/logo192.png",
        badge: "/logo192.png",
        tag: LATE_TAG,
        renotify: false,
        silent: earlier.length > 0,
        data: { url: urls.size === 1 ? late[0].url : appUrl("/support/feed"), late },
    });
}

function queueLate(batch) {
    const drawn = lateQueue.then(() => drawLate(batch));
    lateQueue = drawn.catch(() => undefined);
    return drawn;
}

// Pushes sent while the browser was closed all arrive when it starts, so they share one notification.
// Firefox shows a banner again for each replacement, so the ones after the first are drawn together. The
// first can't wait: Firefox ends a subscription whose pushes keep showing nothing for 3 seconds. The rest
// don't hold their push open: Firefox sends 10 at a time and the next 10 only once those are done.
function showLate(payload, title, options) {
    const updates = Math.max(1, Number(payload.folded) || 0);
    const push = { title, options, late: { url: options.data.url, ticket: payload.ticket_id || null, updates, sent_at: payload.sent_at } };
    if (mustShow()) return queueLate([push]);
    if (lateBatch) {
        lateBatch.push(push);
        return;
    }
    const batch = [];
    lateBatch = batch;
    setTimeout(() => {
        lateBatch = null;
        if (batch.length > 0) queueLate(batch).catch(() => undefined);
    }, LATE_BATCH_MS);
    return queueLate([push]);
}

async function showPush(payload, title, options) {
    const watching = payload.ticket_id && !payload.link_approval_id;
    if (watching && (await openTabs()).some((tab) => tab.at && tab.at.focused && shows(tab, options.data.url))) {
        if (!mustShow()) return;
        const tag = "support-seen";
        await self.registration.showNotification(title, { ...options, tag, renotify: false, silent: true });
        for (const shown of await self.registration.getNotifications({ tag })) shown.close();
        return;
    }
    if (isLate(payload)) {
        await showLate(payload, title, options);
        return;
    }
    await self.registration.showNotification(title, options);
}

self.addEventListener("push", (event) => {
    const payload = readPayload(event);
    const title = typeof payload.title === "string" && payload.title ? payload.title : "Poly+ Support";
    const actions = apiOrigin() ? readActions(payload).slice(0, maxActions()) : [];
    const data = Object.assign({}, payload, { actions, url: appUrl(targetPath(payload)) });
    const options = {
        body: typeof payload.body === "string" ? payload.body : "",
        icon: "/logo192.png",
        badge: "/logo192.png",
        data,
    };
    if (actions.length > 0) options.actions = actions.map((action) => ({ action: action.action, title: action.title }));
    const tag = tagOf(payload);
    if (tag) {
        options.tag = tag;
        options.renotify = true;
    }
    event.waitUntil(Promise.all([showPush(payload, title, options), setBadge(payload.badge)]));
});

async function openTarget(target) {
    const tabs = await openTabs();
    const tab = tabs.find((candidate) => shows(candidate, target)) || tabs.find((candidate) => candidate.at) || tabs[0];
    if (tab) {
        try {
            const client = (await tab.client.focus()) || tab.client;
            if (tab.at && (await ask(client, { type: "support:open", hash: new URL(target).hash }))) return;
            if (await client.navigate(target)) return;
        } catch {
            await self.clients.openWindow(target);
            return;
        }
    }
    await self.clients.openWindow(target);
}

async function renewSubscription(event) {
    const origin = apiOrigin();
    const key = event.oldSubscription && event.oldSubscription.options.applicationServerKey;
    let next = event.newSubscription || (await self.registration.pushManager.getSubscription());
    if (!next && key) next = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    if (!next || !origin) return;
    const send = (method, body) =>
        fetch(origin + "/v1/admin/support/me/push", {
            method,
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
    await send("POST", next.toJSON());
    if (event.oldSubscription && event.oldSubscription.endpoint !== next.endpoint) {
        await send("DELETE", { endpoint: event.oldSubscription.endpoint });
    }
}

self.addEventListener("pushsubscriptionchange", (event) => {
    event.waitUntil(renewSubscription(event));
});

async function failureText(response) {
    if (response.status === 401) return "Your panel session ended. Open the panel to sign in.";
    let body = null;
    try {
        body = await response.json();
    } catch {
        body = null;
    }
    if (body && typeof body.message === "string" && body.message) return body.message;
    if (response.status === 403) return "You can't do that anymore. Open the panel to check.";
    if (response.status === 404) return "That's gone. Open the panel to check.";
    return "That didn't work. Open the panel to try again.";
}

function personaOf(data) {
    const match = typeof data.body === "string" ? /^(.+?) wants to send a link/.exec(data.body) : null;
    return match ? match[1] : null;
}

function successText(action, data) {
    const ticket = data.number ? "#" + data.number + " · " : "";
    const persona = personaOf(data);
    const reply = persona ? persona + "'s reply" : "The reply";
    if (action.action === "approve") return ticket + reply + " goes out with the link";
    if (action.action === "deny") return ticket + reply + " goes out without the link";
    if (action.action === "claim") return "It's on your list now.";
    return "";
}

function failureTitle(action, data) {
    if (action.action === "claim") return data.number ? "Couldn't claim #" + data.number : "Couldn't claim the ticket";
    if (action.action === "approve") return "Couldn't approve the link";
    if (action.action === "deny") return "Couldn't deny the link";
    if (action.action === "reconfirm") return "Couldn't re-confirm the overflow";
    return "That didn't work";
}

async function runAction(notification, action) {
    const data = notification.data || {};
    const origin = apiOrigin();
    const followUp = (title, body) =>
        self.registration.showNotification(title, {
            body,
            icon: "/logo192.png",
            badge: "/logo192.png",
            tag: "support-action-" + (data.link_approval_id || data.ticket_id || data.alert_id || action.action),
            data: { url: data.url },
        });
    if (!origin) {
        await openTarget(data.url || appUrl("/support/feed"));
        return;
    }
    let response;
    try {
        response = await fetch(origin + "/v1" + action.path, {
            method: action.method,
            credentials: "include",
            headers: action.body === undefined ? undefined : { "Content-Type": "application/json" },
            body: action.body === undefined ? undefined : JSON.stringify(action.body),
        });
    } catch {
        await followUp(failureTitle(action, data), "Couldn't reach the server. Open the panel to try again.");
        return;
    }
    if (response.ok) {
        await Promise.all([followUp(typeof action.done === "string" && action.done ? action.done : "Done", successText(action, data)), refreshBadge(origin)]);
        return;
    }
    await followUp(failureTitle(action, data), await failureText(response));
}

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const data = event.notification.data || {};
    const action = event.action && Array.isArray(data.actions) ? data.actions.find((item) => item.action === event.action) : null;
    if (action) {
        event.waitUntil(runAction(event.notification, action));
        return;
    }
    const target = typeof data.url === "string" && data.url ? data.url : appUrl(targetPath(data));
    event.waitUntil(openTarget(target));
});
