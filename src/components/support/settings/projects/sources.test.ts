import { describe, expect, it } from "vitest";
import { repoListError } from "./sources";

describe("repoListError", () => {
    it("takes only owner/repo", () => {
        expect(repoListError("Polyfrost/Polydium", [])).toBeNull();
        expect(repoListError("Polydium", [])).toContain("owner/repo");
        expect(repoListError("https://github.com/Polyfrost/Polydium", [])).toContain("owner/repo");
    });

    it("refuses the same repo in another case", () => {
        expect(repoListError("polyfrost/POLYDIUM", ["Polyfrost/OneConfig", "Polyfrost/Polydium"])).toBe("Already on the list.");
        expect(repoListError("Polyfrost/PolyPlus", ["Polyfrost/Polydium"])).toBeNull();
    });
});
