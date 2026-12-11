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
    if (typeof payload.tag === "string" && payload.tag) {
        options.tag = payload.tag;
        options.renotify = true;
    }
    event.waitUntil(Promise.all([self.registration.showNotification(title, options), setBadge(payload.badge)]));
});

async function openTarget(target) {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const sameOrigin = windows.filter((client) => client.url.startsWith(self.location.origin));
    const client =
        sameOrigin.find((candidate) => candidate.url.includes("#/support")) ||
        sameOrigin.find((candidate) => candidate.focused) ||
        sameOrigin[0];
    if (client) {
        try {
            const focused = await client.focus();
            const navigated = await (focused || client).navigate(target);
            if (navigated) return;
        } catch {
            await self.clients.openWindow(target);
            return;
        }
    }
    await self.clients.openWindow(target);
}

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
