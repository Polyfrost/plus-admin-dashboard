import { describe, expect, it } from "vitest";
import { logLevels } from "@/components/support/ticket/attachments/log-levels";

describe("logLevels", () => {
    it("reads the level from the line's prefix and carries it to the lines that follow", () => {
        expect(
            logLevels([
                "no level yet",
                "[12:00:00] [main/INFO]: a player said ERROR",
                "[12:00:01] [main/WARN]: careful",
                "  still the warning",
                "[12:00:02] [main/ERROR]: failed",
                "[12:00:03 DEBUG] detail",
            ]),
        ).toEqual([null, "info", "warn", "warn", "error", "debug"]);
    });

    it("marks a stack trace as an error and nothing after it", () => {
        expect(
            logLevels(["---- Crash Report ----", "java.lang.NullPointerException: x", "\tat a.b(C.java:1)", "\t... 3 more", "", "-- Head --"]),
        ).toEqual([null, "error", "error", "error", null, null]);
    });
});
