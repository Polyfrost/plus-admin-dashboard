import { describe, expect, it } from "vitest";
import { ratingText, subline, type ReviewItem } from "./types";

const review = (fields: Partial<ReviewItem>) => ({ source: "thumbs_down", note: null, ...fields }) as ReviewItem;

describe("a thumbs-down review", () => {
    it("says so when the player changed the rating to thumbs up", () => {
        const item = review({ rating: 1 });
        expect(subline(item)).toBe("The player later changed it to thumbs up");
        expect(ratingText(item)).toBe("player later changed it to thumbs up");
    });

    it("keeps the plain text while the rating is still down", () => {
        const item = review({ rating: -1 });
        expect(subline(item)).toBe("No comment from the player");
        expect(ratingText(item)).toBe("player said thumbs down");
    });
});

it("doesn't call a thumbs up changed on other reviews", () => {
    expect(ratingText(review({ source: "reopen", rating: 1 }))).toBe("player said thumbs up");
});
