// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import { keepSubscription, setPushWanted } from "./push";

const bytes = (text: string) => new TextEncoder().encode(text).buffer;
const key = (text: string) => btoa(text).replace(/=+$/, "");
const made = (text: string) => ({ endpoint: text, options: { applicationServerKey: bytes(text) }, unsubscribe: vi.fn(async () => true) });

let current: ReturnType<typeof made> | null = null;
const subscribe = vi.fn(async ({ applicationServerKey }: { applicationServerKey: Uint8Array }) => made(new TextDecoder().decode(applicationServerKey)));

beforeEach(() => {
    localStorage.clear();
    subscribe.mockClear();
    vi.stubGlobal("Notification", { permission: "granted" });
    const registration = { active: { scriptURL: "https://x/support-sw.js" }, pushManager: { getSubscription: async () => current, subscribe } };
    Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: { getRegistration: async () => registration, register: async () => registration },
    });
});

test("a changed server key replaces the subscription instead of turning push off", async () => {
    const old = (current = made("old"));
    expect((await keepSubscription(key("new"), "https://api"))?.endpoint).toBe("new");
    expect(old.unsubscribe).toHaveBeenCalled();
});

test("a matching subscription stays", async () => {
    current = made("same");
    expect(await keepSubscription(key("same"), "https://api")).toBe(current);
    expect(subscribe).not.toHaveBeenCalled();
});

test("a dropped subscription comes back only where push was on", async () => {
    current = null;
    expect(await keepSubscription(key("new"), "https://api")).toBeNull();
    setPushWanted(true);
    expect((await keepSubscription(key("new"), "https://api"))?.endpoint).toBe("new");
});
