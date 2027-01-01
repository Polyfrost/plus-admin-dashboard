// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { StaffStatus } from "@/lib/support/types";

const request = vi.hoisted(() => vi.fn());
const keep = vi.hoisted(() => vi.fn());
vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "https://api" }) }));
vi.mock("@/lib/support/api", async (original) => ({
    ...(await original<typeof import("@/lib/support/api")>()),
    supportRequest: request,
    useInvalidateSupport: () => async () => undefined,
}));
vi.mock("@/components/support/me/push", async (original) => ({
    ...(await original<typeof import("@/components/support/me/push")>()),
    pushSupport: () => "ok",
    isInstalled: () => false,
    keepSubscription: keep,
    currentSubscription: keep,
}));

import { SupportError } from "@/lib/support/api";
import { usePush } from "./PushCard";

const status = (userId: number) => ({ user_id: userId, push: { configured: true, public_key: "key", subscriptions: 1 } }) as StaffStatus;
const settle = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Notification", { permission: "granted" });
    request.mockReset();
    keep.mockReset().mockResolvedValue({ endpoint: "https://push/1", toJSON: () => ({}), unsubscribe: async () => true });
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

test("push stays on and is saved again after the server didn't answer", async () => {
    request.mockRejectedValueOnce(new SupportError(502, {})).mockResolvedValue(undefined);
    const me = status(1);
    const { result } = renderHook(() => usePush(me));
    await settle(0);
    expect(result.current).toMatchObject({ on: true, checking: false });
    await settle(30_000);
    expect(request).toHaveBeenCalledTimes(2);
    await settle(60_000);
    expect(request).toHaveBeenCalledTimes(2);
});

test("push comes back after the browser's push service didn't answer", async () => {
    keep.mockRejectedValueOnce(new Error("AbortError"));
    const me = status(2);
    const { result } = renderHook(() => usePush(me));
    await settle(0);
    expect(result.current.on).toBe(false);
    await settle(30_000);
    expect(result.current.on).toBe(true);
});

test("push shows as off when the server refuses it", async () => {
    request.mockRejectedValue(new SupportError(403, {}));
    const me = status(3);
    const { result } = renderHook(() => usePush(me));
    await settle(60_000);
    expect(result.current.on).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
});

test("turning push off while it is being saved again keeps it off", async () => {
    let land = (): void => undefined;
    request
        .mockRejectedValueOnce(new SupportError(502, {}))
        .mockImplementationOnce(() => new Promise<void>((resolve) => (land = resolve)))
        .mockResolvedValue(undefined);
    const me = status(4);
    const { result } = renderHook(() => usePush(me));
    await settle(30_000);
    await act(() => result.current.turnOff());
    land();
    await settle(0);
    expect(result.current.on).toBe(false);
});
