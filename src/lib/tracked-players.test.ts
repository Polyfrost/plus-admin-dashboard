import { describe, expect, test } from "vitest";
import type { PlayerActivity, PlayerOrder, PlayerSummary } from "./players-api";
import { addTracked, parseTracked, trackedEvents } from "./tracked-players";

const ME = "069a79f4-44e9-4726-a5be-fca90e38aaf5";
const ref = (uuid: string, username: string) => ({ uuid, username });
const summary = (first: string | null, last: string | null) => ({ first_login_at: first, last_login_at: last }) as PlayerSummary;
const activity = (over: Partial<PlayerActivity> = {}) => ({ ownership_events: [], event_claims: [], ...over }) as unknown as PlayerActivity;
const order = (over: Partial<PlayerOrder>) =>
    ({
        id: 1,
        recipient: ref(ME, "Notch"),
        buyer: null,
        status: "completed",
        refunded_minor: 0,
        charged_back_at: null,
        created_at: "2026-12-02T00:00:00Z",
        completed_at: null,
        lines: [{ product_name: "Cape", product_id: "c1" }],
        ...over,
    }) as PlayerOrder;
const owned = (over: object) => ({
    id: 1,
    cosmetic_id: 7,
    kind: "granted",
    provider: "paynow",
    transaction_id: null,
    transaction_line_id: null,
    occurred_at: "2026-12-02T00:00:00Z",
    expires_at: null,
    ...over,
});

describe("addTracked", () => {
    test("splits, dedupes across case and pinned UUIDs, and reports junk", () => {
        const known = [{ id: "notch", name: "Notch", uuid: ME, seenAt: 1 }];
        const { players, invalid } = addTracked(known, `NOTCH, jeb_ Jeb_\n${ME.replace(/-/g, "")} not-a-name`, 5);
        expect(players.map((player) => player.id)).toEqual(["notch", "jeb_"]);
        expect(players[1].seenAt).toBe(5);
        expect(invalid).toEqual(["not-a-name"]);
    });

    test("unreadable storage is an empty list", () => {
        expect(["", "{", "{}", '[null,{"id":1}]'].map(parseTracked)).toEqual([[], [], [], []]);
    });
});

describe("trackedEvents", () => {
    const texts = (...args: Parameters<typeof trackedEvents>) => trackedEvents(...args).map((event) => event.text);

    test("a first login counts once, later ones separately", () => {
        expect(texts(ME, summary(null, null), activity(), [])).toEqual([]);
        expect(texts(ME, summary("2026-12-01T00:00:00Z", "2026-12-01T00:00:01Z"), activity(), [])).toEqual(["Logged in for the first time"]);
        expect(texts(ME, summary("2026-12-01T00:00:00Z", "2026-12-03T00:00:00Z"), activity(), [])).toEqual([
            "Logged in",
            "Logged in for the first time",
        ]);
    });

    test("orders say who bought for whom, and skip unpaid ones", () => {
        const other = ref("853c80ef-3c37-49fd-aa49-938b674adae6", "jeb_");
        const self = ref(ME, "Notch");
        expect(
            texts(ME, summary(null, null), activity(), [
                order({}),
                order({ buyer: self }),
                order({ buyer: self, recipient: other }),
                order({ buyer: other }),
                order({ status: "pending" }),
                order({ status: "failed" }),
            ]),
        ).toEqual(["Bought Cape", "Bought Cape", "Bought Cape for jeb_", "Was gifted Cape by jeb_"]);
    });

    test("grants already covered by an order or a claim are not repeated", () => {
        const data = activity({
            ownership_events: [
                owned({ transaction_id: 1 }),
                owned({ provider: "event" }),
                owned({ provider: "admin_grant" }),
                owned({ kind: "revoked", transaction_id: 1 }),
            ],
        });
        expect(texts(ME, summary(null, null), data, [order({})])).toEqual(["Bought Cape", "Got a cosmetic (Admin grant):", "Lost a cosmetic:"]);
        expect(texts(ME, summary(null, null), data, [])).toContain("Got a cosmetic (PayNow):");
    });
});
