import type { ReleaseSource } from "@/lib/support/types";

export const RELEASE_SOURCES: { id: ReleaseSource; label: string; hint: string }[] = [
    { id: "modrinth", label: "Modrinth", hint: "Per MC version and loader" },
    { id: "github_releases", label: "GitHub releases", hint: "Published releases" },
    { id: "oneclient_bundles", label: "OneClient bundles", hint: "The mods in each bundle" },
    { id: "self", label: "Self", hint: "The backend's own version" },
    { id: "none", label: "None", hint: "Maintainer clicks Shipped now" },
];

export const SOURCE_LABELS: Record<ReleaseSource, string> = Object.fromEntries(
    RELEASE_SOURCES.map((source) => [source.id, source.label]),
) as Record<ReleaseSource, string>;

export function needsRef(source: ReleaseSource): boolean {
    return source === "modrinth" || source === "github_releases";
}

export function refLabel(source: ReleaseSource): string {
    return source === "github_releases" ? "Repo for releases" : "Modrinth project ID";
}

export const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function repoListError(repo: string, others: string[]): string | null {
    if (!REPO_PATTERN.test(repo)) return "Use owner/repo, like Polyfrost/Polydium.";
    if (others.some((other) => other.toLowerCase() === repo.toLowerCase())) return "Already on the list.";
    return null;
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(name: string): string {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);
}
