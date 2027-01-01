// @vitest-environment jsdom
import { expect, test, vi } from "vitest";
import { claimReload, isMissingFile, refetchPageFiles } from "./stale-files";

const PAGE = "https://panel.example/assets/page-abc.js";
const SHARED = "https://panel.example/assets/shared-abc.js";
const missing = new Error(`Failed to fetch dynamically imported module: ${PAGE}`);

test("the page's file and the ones it imports are fetched past the cache", async () => {
    document.head.innerHTML = `<link rel="modulepreload" href="${PAGE}"><link rel="modulepreload" href="${SHARED}"><link rel="icon" href="/icon.png">`;
    const fetched = vi.fn(async (..._: unknown[]) => new Response());
    vi.stubGlobal("fetch", fetched);
    await refetchPageFiles(missing);
    expect(fetched.mock.calls.map(([file]) => file)).toEqual([PAGE, SHARED]);
    expect(fetched.mock.calls[0]![1]).toMatchObject({ cache: "reload" });
    fetched.mockClear();
    await refetchPageFiles(new TypeError("Importing a module script failed."));
    expect(fetched).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
});

test("a file that stays missing reloads the panel once a minute at most", () => {
    vi.useFakeTimers();
    expect(claimReload()).toBe(true);
    expect(claimReload()).toBe(false);
    vi.advanceTimersByTime(60_000);
    expect(claimReload()).toBe(true);
    vi.useRealTimers();
});

test("each browser's wording counts as a missing file, other errors don't", () => {
    expect(isMissingFile(missing)).toBe(true);
    expect(isMissingFile(new TypeError(`error loading dynamically imported module: ${PAGE}`))).toBe(true);
    expect(isMissingFile(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isMissingFile(new TypeError("x is undefined"))).toBe(false);
});
