const RELOADED_KEY = "stale-files-reloaded";
const RELOAD_AGAIN_MS = 60_000;

// Chrome, Firefox and Safari each word this differently, and Safari leaves out the address.
const MISSING_FILE = /^(?:Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed)/;

export const isMissingFile = (error: unknown) => error instanceof Error && MISSING_FILE.test(error.message);

/** Reloads into the current version, unless that was just tried. */
export async function reloadForMissingFile(error: Error, reload = () => location.reload()) {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY)) < RELOAD_AGAIN_MS) return;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    // The browser can keep the 404 for hours, and a reload alone doesn't ask for the file again.
    const file = /https?:\S+/.exec(error.message)?.[0];
    if (file) await fetch(file, { cache: "reload" }).catch(() => undefined);
    reload();
}
