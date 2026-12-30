import { expect, test } from "vitest";
import { paramsFor } from "./QueuePage";
import { toggleListed, validateQueueSearch } from "./search";

test("excluded tags survive the URL and reach the list request", () => {
    const search = validateQueueSearch({ tab: "open", exclude_tags: "spam,beta" });
    expect(paramsFor("open", search)).toMatchObject({ status: "open", exclude_tags: "spam,beta" });
    expect(paramsFor("live", search)).toMatchObject({ exclude_tags: "spam,beta" });
});

test("picking a listed tag again takes it out", () => {
    expect(toggleListed(undefined, "spam")).toBe("spam");
    expect(toggleListed("spam", "beta")).toBe("spam,beta");
    expect(toggleListed("spam,beta", "spam")).toBe("beta");
    expect(toggleListed("beta", "beta")).toBeUndefined();
});
