self.addEventListener("install", () => {
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
});

function readPayload(event) {
    if (!event.data) return {};
    try {
        const parsed = event.data.json();
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
        return { body: event.data.text() };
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

self.addEventListener("push", (event) => {
    const payload = readPayload(event);
    const nested = payload.data && typeof payload.data === "object" ? payload.data : {};
    const data = Object.assign({}, payload, nested);
    delete data.data;
    const title = typeof payload.title === "string" && payload.title ? payload.title : "Poly+ Support";
    const options = {
        body: typeof payload.body === "string" ? payload.body : "",
        icon: "/logo192.png",
        badge: "/logo192.png",
        data: Object.assign({}, data, { url: appUrl(targetPath(data)) }),
    };
    if (typeof payload.tag === "string" && payload.tag) {
        options.tag = payload.tag;
        options.renotify = true;
    }
    event.waitUntil(self.registration.showNotification(title, options));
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

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const data = event.notification.data || {};
    const target = typeof data.url === "string" && data.url ? data.url : appUrl(targetPath(data));
    event.waitUntil(openTarget(target));
});
