const THEME_KEY = "theme";

export type Theme = "system" | "light" | "dark";

export function readTheme(): Theme {
    const theme = localStorage.getItem(THEME_KEY);
    return theme === "light" || theme === "dark" ? theme : "system";
}

export function setTheme(theme: Theme) {
    if (theme === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
    // browsers only send this to other tabs; the script in index.html applies the theme on it
    window.dispatchEvent(new StorageEvent("storage", { key: THEME_KEY }));
}

/** A fixed color made for dark surfaces, with its lightness mirrored in the light theme. */
export function adaptColor(color: string): string {
    return color.startsWith("#") ? `light-dark(oklch(from ${color} min(1.12 - l, 0.8) c h), ${color})` : color;
}
