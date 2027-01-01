const RELOADED_KEY = "stale-files-reloaded";
const RELOAD_AGAIN_MS = 60_000;
const FETCH_TIMEOUT_MS = 5_000;

// Chrome, Firefox and Safari each word this differently, and Safari leaves out the address.
const MISSING_FILE = /^(?:Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed)/;

export const isMissingFile = (error: unknown) => error instanceof Error && MISSING_FILE.test(error.message);

/** Says yes once a minute, so a file that stays missing can't keep the panel reloading. */
export function claimReload() {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_KEY)) < RELOAD_AGAIN_MS) return false;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    return true;
}

/**
 * The browser can keep a 404 for hours, and a reload alone doesn't ask for the file again. The error only
 * names the page's own file, also when a file it imports is the missing one, so this takes those as well.
 */
export async function refetchPageFiles(error: Error) {
    const files = new Set([...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')].map((link) => link.href));
    const named = /https?:\S+/.exec(error.message)?.[0];
    if (named) files.add(named);
    const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
    await Promise.all([...files].map((file) => fetch(file, { cache: "reload", signal }).catch(() => undefined)));
}
