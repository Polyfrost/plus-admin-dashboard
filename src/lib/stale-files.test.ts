// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import { isMissingFile, reloadForMissingFile } from "./stale-files";

const FILE = "https://panel.example/assets/page-abc.js";
const missing = new Error(`Failed to fetch dynamically imported module: ${FILE}`);

beforeEach(() => sessionStorage.clear());

test("a missing page file is fetched past the cache, then the panel reloads once", async () => {
    const fetched = vi.fn(async (..._: unknown[]) => new Response());
    vi.stubGlobal("fetch", fetched);
    const reload = vi.fn();
    await reloadForMissingFile(missing, reload);
    expect(fetched).toHaveBeenCalledWith(FILE, { cache: "reload" });
    expect(reload).toHaveBeenCalledTimes(1);
    await reloadForMissingFile(missing, reload);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
});

test("each browser's wording counts as a missing file, other errors don't", () => {
    expect(isMissingFile(missing)).toBe(true);
    expect(isMissingFile(new TypeError(`error loading dynamically imported module: ${FILE}`))).toBe(true);
    expect(isMissingFile(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isMissingFile(new TypeError("x is undefined"))).toBe(false);
});
