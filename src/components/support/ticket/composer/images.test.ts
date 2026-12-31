// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Session } from "@/lib/session";
import { usePendingImages } from "./images";

class SilentRequest {
    upload = {};
    open() {}
    setRequestHeader() {}
    send() {}
    abort() {}
}

beforeEach(() => {
    vi.stubGlobal("XMLHttpRequest", SilentRequest);
    URL.createObjectURL = () => "blob:preview";
    URL.revokeObjectURL = () => {};
});

afterEach(() => vi.unstubAllGlobals());

test("a message takes 10 images and says when more were dropped", () => {
    const session = { env: "https://backend.test" } as Session;
    const files = Array.from({ length: 11 }, (_, index) => new File(["x"], `${index}.png`, { type: "image/png" }));
    const { result } = renderHook(() => usePendingImages(session, "ticket"));
    act(() => result.current.add(files.slice(0, 10)));
    expect(result.current.images).toHaveLength(10);
    expect(result.current.notice).toBeNull();
    act(() => result.current.add(files.slice(10)));
    expect(result.current.images).toHaveLength(10);
    expect(result.current.notice).toBe("A message can have up to 10 images.");
});
