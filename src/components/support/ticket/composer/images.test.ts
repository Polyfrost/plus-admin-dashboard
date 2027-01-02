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

const macroImage = (id: string) => ({ id, file_name: `${id}.png`, content_type: "image/png", size_bytes: 1 });

function answerWith(respond: (path: string) => Response | Promise<Response>) {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => respond(url)));
}

test("a macro's images are attached once, and one that's gone is named", async () => {
    const session = { env: "https://backend.test" } as Session;
    answerWith((path) => (path.endsWith("/lost") ? new Response("{}", { status: 410 }) : new Response("x")));
    const { result } = renderHook(() => usePendingImages(session, "ticket"));
    await act(() => result.current.addMacro("m1", [macroImage("a"), macroImage("lost")]));
    expect(result.current.images.map((image) => image.file.name)).toEqual(["a.png"]);
    expect(result.current.notice).toContain("lost.png");
    await act(() => result.current.addMacro("m1", [macroImage("a"), macroImage("b")]));
    expect(result.current.images.map((image) => image.file.name)).toEqual(["a.png", "b.png"]);
});

test("switching to another macro keeps images added by hand", async () => {
    const session = { env: "https://backend.test" } as Session;
    answerWith(() => new Response("x"));
    const { result } = renderHook(() => usePendingImages(session, "ticket"));
    act(() => result.current.add([new File(["x"], "mine.png", { type: "image/png" })]));
    await act(() => result.current.addMacro("m1", [macroImage("a")]));
    act(() => result.current.dropOtherMacros([macroImage("b")]));
    expect(result.current.images.map((image) => image.file.name)).toEqual(["mine.png"]);
});

test("a macro's images don't land on the next ticket", async () => {
    const session = { env: "https://backend.test" } as Session;
    let arrive = (_: Response) => {};
    answerWith(() => new Promise<Response>((resolve) => (arrive = resolve)));
    const { result, rerender } = renderHook(({ ticket }) => usePendingImages(session, ticket), { initialProps: { ticket: "one" } });
    let adding = Promise.resolve();
    act(() => void (adding = result.current.addMacro("m1", [macroImage("a")])));
    rerender({ ticket: "two" });
    arrive(new Response("x"));
    await act(() => adding);
    expect(result.current.images).toEqual([]);
});
