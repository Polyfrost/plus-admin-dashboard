import { useEffect } from "react";

export const WORKER_URL = "/support-sw.js";
export const WORKER_SCOPE = "/";

export function workerUrl(api: string): string {
    return `${WORKER_URL}?api=${encodeURIComponent(api)}`;
}

export type PushSupport = "ok" | "insecure" | "ios_install" | "unsupported";

function isIos(): boolean {
    const agent = navigator.userAgent;
    if (/iPad|iPhone|iPod/.test(agent)) return true;
    return /Macintosh/.test(agent) && navigator.maxTouchPoints > 1;
}

export function isInstalled(): boolean {
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return standalone || window.matchMedia("(display-mode: standalone)").matches;
}

export function pushSupport(): PushSupport {
    if (typeof window === "undefined") return "unsupported";
    if (!window.isSecureContext) return "insecure";
    const capable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (capable) return "ok";
    return isIos() && !isInstalled() ? "ios_install" : "unsupported";
}

export function vapidKey(fromStatus: string | null | undefined): string | null {
    const fromEnv = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
    return fromStatus || fromEnv || null;
}

function keyBytes(key: string) {
    const padded = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(padded);
    const out = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index += 1) out[index] = raw.charCodeAt(index);
    return out;
}

function sameKey(subscription: PushSubscription, key: Uint8Array): boolean {
    const current = subscription.options.applicationServerKey;
    if (!current) return false;
    const bytes = new Uint8Array(current);
    if (bytes.length !== key.length) return false;
    return bytes.every((value, index) => value === key[index]);
}

export function matchesKey(subscription: PushSubscription, key: string): boolean {
    return sameKey(subscription, keyBytes(key));
}

function whenActive(registration: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
    if (registration.active) return Promise.resolve(registration);
    const worker = registration.installing ?? registration.waiting;
    if (!worker) return navigator.serviceWorker.ready;
    return new Promise((resolve, reject) => {
        worker.addEventListener("statechange", () => {
            if (worker.state === "activated") resolve(registration);
            if (worker.state === "redundant") reject(new Error("The notification worker didn't start."));
        });
    });
}

export async function currentSubscription(): Promise<PushSubscription | null> {
    if (!("serviceWorker" in navigator)) return null;
    const registration = await navigator.serviceWorker.getRegistration(WORKER_SCOPE);
    if (!registration) return null;
    return registration.pushManager.getSubscription();
}

export async function pointWorkerAt(api: string): Promise<void> {
    const registration = await navigator.serviceWorker.getRegistration(WORKER_SCOPE);
    const script = registration?.active?.scriptURL ?? registration?.waiting?.scriptURL ?? registration?.installing?.scriptURL;
    if (!registration || !script) return;
    const current = new URL(script);
    if (current.pathname !== WORKER_URL || current.search === new URL(workerUrl(api), location.origin).search) return;
    await navigator.serviceWorker.register(workerUrl(api), { scope: WORKER_SCOPE });
}

function answerWorker(event: MessageEvent) {
    const port = event.ports[0];
    if (!port) return;
    if (event.data?.type === "support:where") {
        port.postMessage({ path: location.hash.slice(1).split("?")[0], focused: document.hasFocus() });
    }
    if (event.data?.type === "support:open" && typeof event.data.hash === "string" && event.data.hash.startsWith("#/")) {
        location.hash = event.data.hash;
        port.postMessage(true);
    }
}

export function useWorkerApi(api: string) {
    useEffect(() => {
        if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
        void pointWorkerAt(api).catch(() => undefined);
    }, [api]);
    useEffect(() => {
        if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
        const { serviceWorker } = navigator;
        serviceWorker.addEventListener("message", answerWorker);
        return () => serviceWorker.removeEventListener("message", answerWorker);
    }, []);
}

const WANTED = "support.push.wanted";

export function setPushWanted(wanted: boolean) {
    try {
        if (wanted) localStorage.setItem(WANTED, "1");
        else localStorage.removeItem(WANTED);
    } catch {
        return;
    }
}

function pushWanted(): boolean {
    try {
        return localStorage.getItem(WANTED) === "1";
    } catch {
        return false;
    }
}

/** The subscription this browser should have: renewed when the server's key changed or the browser dropped it. */
export async function keepSubscription(key: string | null, api: string): Promise<PushSubscription | null> {
    if (Notification.permission !== "granted") return null;
    const existing = await currentSubscription();
    if (!existing && !pushWanted()) return null;
    if (key && (!existing || !matchesKey(existing, key))) return subscribeBrowser(key, api);
    if (existing) await pointWorkerAt(api).catch(() => undefined);
    return existing;
}

export async function subscribeBrowser(key: string, api: string): Promise<PushSubscription> {
    const registered = await navigator.serviceWorker.register(workerUrl(api), { scope: WORKER_SCOPE });
    const registration = await whenActive(registered);
    const applicationServerKey = keyBytes(key);
    const existing = await registration.pushManager.getSubscription();
    if (existing && sameKey(existing, applicationServerKey)) return existing;
    if (existing) await existing.unsubscribe();
    return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
}
