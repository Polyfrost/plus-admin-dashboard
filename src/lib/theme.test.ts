// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import { readTheme, setTheme } from "@/lib/theme";

const page = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
const script = page.querySelector("head > script:not([src])")!.textContent!;

const system = { matches: false, addEventListener: vi.fn() };
const isDark = () => document.documentElement.classList.contains("dark");

beforeEach(() => {
    vi.stubGlobal("matchMedia", () => system);
    system.addEventListener.mockClear();
    localStorage.clear();
    document.head.innerHTML = '<meta name="theme-color">';
});

it("follows the system until a theme is picked", () => {
    system.matches = true;
    window.eval(script);
    expect(isDark()).toBe(true);

    system.matches = false;
    system.addEventListener.mock.calls[0][1]();
    expect(isDark()).toBe(false);

    setTheme("dark");
    expect(isDark()).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe("dark");

    setTheme("system");
    expect(isDark()).toBe(false);
    expect(readTheme()).toBe("system");
});

it("starts in the picked theme", () => {
    system.matches = true;
    localStorage.setItem("theme", "light");
    window.eval(script);
    expect(isDark()).toBe(false);
});
