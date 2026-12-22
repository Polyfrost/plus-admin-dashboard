import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { apiFetch, useSession, type Me } from "@/lib/session";
import { KEY_FORBIDDEN, Perm, has } from "@/lib/permissions";
import { adminRequest, usePagedQuery, type Catalog, type CatalogCosmetic, type Paged } from "@/lib/store-api";
import type { BonusRef, Send } from "@/lib/sets-api";

export const PLAYER_SLOTS = [
    { slot: "cape", label: "Cape" },
    { slot: "backpack", label: "Backpack" },
    { slot: "glasses", label: "Glasses" },
    { slot: "wings", label: "Wings" },
    { slot: "left_hand", label: "Left hand" },
    { slot: "right_hand", label: "Right hand" },
    { slot: "hat", label: "Hat" },
    { slot: "aura", label: "Aura" },
    { slot: "boots", label: "Boots" },
    { slot: "shoulder", label: "Shoulder" },
    { slot: "pet", label: "Pet" },
    { slot: "nameplate", label: "Nameplate" },
    { slot: "effect_a", label: "Effect A" },
    { slot: "effect_b", label: "Effect B" },
    { slot: "tail", label: "Tail" },
] as const;

export type PlayerSlot = (typeof PLAYER_SLOTS)[number]["slot"];

export type EmotePrivacy = "everyone" | "friends" | "nobody";

export const PRIVACY_LABELS: Record<EmotePrivacy, string> = {
    everyone: "Anyone can send duo emote requests",
    friends: "Only friends can send duo emote requests",
    nobody: "Nobody can send duo emote requests",
};

export interface Discovery {
    set_id: number;
    name: string;
    cosmetic_ids: number[];
    discovered_at: string;
    delivered_at: string | null;
}

export interface CustomColors {
    cosmetic_id: number;
    active: boolean;
    palette: Record<string, number>;
    aura_default: boolean;
}

export interface LiveState {
    bonuses: BonusRef[];
    active_emote_id: number | null;
}

export interface PlayerCosmetics {
    uuid: string;
    username: string | null;
    equipped: Record<string, number>;
    particle_color: number | null;
    shared_emote_privacy: EmotePrivacy | string;
    pet_preferences: { interactions: boolean; updated_at: string | null };
    discoveries: Discovery[];
    colors: CustomColors[];
    live: LiveState | null;
}

export type PlayerCatalogCosmetic = CatalogCosmetic & {
    variant_key?: string | null;
    asset_id?: number | null;
    slots?: string[];
    color_slots?: { name: string }[];
};

export type PlayerCatalog = Omit<Catalog, "cosmetics"> & { cosmetics: PlayerCatalogCosmetic[] };

const UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
    return UUID.test(value.trim());
}

export function normalizeUuid(value: string): string {
    const hex = value.trim().replace(/-/g, "").toLowerCase();
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export class PlayerRequestError extends Error {
    constructor(
        message: string,
        readonly status: number,
    ) {
        super(message);
        this.name = "PlayerRequestError";
    }
}

export function describeFailure(
    request: "lookup" | "cosmetics",
    status: number,
    text: string,
    input = "",
): string {
    const detail = text.trim();
    if (status === 401) return "Your session has expired. Sign in again.";
    if (status === 403 && request === "lookup") {
        return "Searching by username needs the Manage cosmetics permission. Enter their UUID instead.";
    }
    if (status === 403) return "You need the Manage cosmetics permission to view players.";
    if (status >= 500) {
        return detail
            ? `The server ran into an error (${status}): ${detail}`
            : `The server ran into an error (${status}). Try again in a bit.`;
    }
    if (request === "lookup" && status === 404) {
        return input
            ? `No player called "${input}" has signed in to PolyPlus yet.`
            : "No player with that name has signed in to PolyPlus yet.";
    }
    if (request === "lookup" && status === 400) return "Enter a username or UUID.";
    if (request === "cosmetics" && status === 404) return "No player with that UUID has signed in to PolyPlus yet.";
    if (request === "cosmetics" && status === 400) return "That isn't a valid UUID.";
    return detail || `Request failed (${status}).`;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const numberOr = <T>(value: unknown, fallback: T): number | T =>
    typeof value === "number" && Number.isFinite(value) ? value : fallback;

const stringOr = <T>(value: unknown, fallback: T): string | T => (typeof value === "string" ? value : fallback);

function numberRecord(value: unknown): Record<string, number> {
    if (!isObject(value)) return {};
    const out: Record<string, number> = {};
    for (const [key, entry] of Object.entries(value)) {
        if (typeof entry === "number" && Number.isFinite(entry)) out[key] = entry;
    }
    return out;
}

function parseDiscovery(value: unknown): Discovery | null {
    if (!isObject(value)) return null;
    const setId = numberOr(value.set_id, null);
    if (setId === null) return null;
    return {
        set_id: setId,
        name: stringOr(value.name, `Set #${setId}`),
        cosmetic_ids: Array.isArray(value.cosmetic_ids)
            ? value.cosmetic_ids.filter((id): id is number => typeof id === "number")
            : [],
        discovered_at: stringOr(value.discovered_at, ""),
        delivered_at: stringOr(value.delivered_at, null),
    };
}

function parseColors(value: unknown): CustomColors | null {
    if (!isObject(value)) return null;
    const cosmeticId = numberOr(value.cosmetic_id, null);
    if (cosmeticId === null) return null;
    return {
        cosmetic_id: cosmeticId,
        active: value.active === true,
        palette: numberRecord(value.palette),
        aura_default: value.aura_default === true,
    };
}

function parseBonus(value: unknown): BonusRef | null {
    if (!isObject(value)) return null;
    const id = numberOr(value.id, null);
    if (id === null) return null;
    const bonus: BonusRef = { id, hash: stringOr(value.hash, "") };
    if (typeof value.url === "string") bonus.url = value.url;
    return bonus;
}

function compact<T>(values: unknown, parse: (value: unknown) => T | null): T[] {
    if (!Array.isArray(values)) return [];
    return values.map(parse).filter((value): value is T => value !== null);
}

export function parsePlayerCosmetics(raw: unknown): PlayerCosmetics {
    if (!isObject(raw) || typeof raw.uuid !== "string") {
        throw new Error("The server sent a player response this page can't read.");
    }
    const pets = isObject(raw.pet_preferences) ? raw.pet_preferences : {};
    const live = isObject(raw.live) ? raw.live : null;
    return {
        uuid: raw.uuid,
        username: stringOr(raw.username, null),
        equipped: numberRecord(raw.equipped),
        particle_color: numberOr(raw.particle_color, null),
        shared_emote_privacy: stringOr(raw.shared_emote_privacy, "everyone"),
        pet_preferences: {
            interactions: pets.interactions !== false,
            updated_at: stringOr(pets.updated_at, null),
        },
        discoveries: compact(raw.discoveries, parseDiscovery),
        colors: compact(raw.colors, parseColors),
        live: live && {
            bonuses: compact(live.bonuses, parseBonus),
            active_emote_id: numberOr(live.active_emote_id, null),
        },
    };
}

export async function resolvePlayer(send: Send, input: string): Promise<string> {
    const value = input.trim();
    if (!value) throw new Error("Enter a username or UUID.");
    if (isUuid(value)) return normalizeUuid(value);
    const response = await send(playerLookupPath(value), { method: "GET" });
    const text = await response.text();
    if (!response.ok) {
        throw new PlayerRequestError(describeFailure("lookup", response.status, text, value), response.status);
    }
    const found = JSON.parse(text) as { uuid?: unknown };
    if (typeof found.uuid !== "string" || !isUuid(found.uuid)) throw new Error("The username lookup didn't return a UUID.");
    return normalizeUuid(found.uuid);
}

export function playerLookupPath(name: string): string {
    return `/v1/admin/players/lookup?name=${encodeURIComponent(name.trim())}`;
}

export function playerCosmeticsPath(uuid: string): string {
    return `/v1/admin/players/${encodeURIComponent(uuid.trim())}/cosmetics`;
}

export async function fetchPlayerCosmetics(send: Send, uuid: string): Promise<PlayerCosmetics> {
    const response = await send(playerCosmeticsPath(uuid), { method: "GET" });
    const text = await response.text();
    if (!response.ok) {
        throw new PlayerRequestError(describeFailure("cosmetics", response.status, text), response.status);
    }
    return parsePlayerCosmetics(JSON.parse(text));
}

export function usePlayerSend(): Send {
    const session = useSession();
    return (path, init) => apiFetch(session, path, init);
}

export function usePlayerCosmetics(uuid: string | undefined) {
    const session = useSession();
    const send = usePlayerSend();
    return useQuery({
        queryKey: ["players", session.env, uuid],
        queryFn: () => fetchPlayerCosmetics(send, uuid as string),
        enabled: uuid !== undefined,
        retry: false,
    });
}

export function findCosmetic(catalog: PlayerCatalog | undefined, id: number): PlayerCatalogCosmetic | undefined {
    return catalog?.cosmetics.find((cosmetic) => cosmetic.id === id);
}

export function cosmeticName(catalog: PlayerCatalog | undefined, id: number): string {
    const cosmetic = findCosmetic(catalog, id);
    if (!cosmetic) return `Cosmetic #${id}`;
    const group = cosmetic.group_id == null ? undefined : catalog?.groups.find((item) => item.id === cosmetic.group_id);
    const own = cosmetic.variant_name ?? cosmetic.name;
    if (group) return own && own !== group.name ? `${group.name} · ${own}` : group.name;
    return own ?? `Cosmetic #${id}`;
}

export interface EquippedRow {
    slot: string;
    label: string;
    cosmeticId: number;
    name: string;
    variantKey: string | null;
    cosmetic: PlayerCatalogCosmetic | undefined;
}

const slotLabel = (slot: string) =>
    PLAYER_SLOTS.find((entry) => entry.slot === slot)?.label ??
    slot.charAt(0).toUpperCase() + slot.slice(1).replace(/_/g, " ");

export function equippedRows(equipped: Record<string, number>, catalog: PlayerCatalog | undefined): EquippedRow[] {
    const known: string[] = PLAYER_SLOTS.map((entry) => entry.slot);
    const slots = [
        ...known.filter((slot) => slot in equipped),
        ...Object.keys(equipped)
            .filter((slot) => !known.includes(slot))
            .sort(),
    ];
    return slots.map((slot) => {
        const cosmeticId = equipped[slot];
        const cosmetic = findCosmetic(catalog, cosmeticId);
        return {
            slot,
            label: slotLabel(slot),
            cosmeticId,
            name: cosmeticName(catalog, cosmeticId),
            variantKey: cosmetic?.variant_key ?? null,
            cosmetic,
        };
    });
}

export function formatRgb(color: number): string {
    return `#${(color & 0xffffff).toString(16).padStart(6, "0")}`;
}

export interface Swatch {
    name: string;
    color: number | null;
}

export function paletteSwatches(entry: CustomColors, cosmetic: PlayerCatalogCosmetic | undefined): Swatch[] {
    const names = new Set([
        ...Object.keys(entry.palette),
        ...(cosmetic?.color_slots ?? []).map((slot) => slot.name),
    ]);
    return [...names]
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({ name, color: entry.palette[name] ?? null }));
}

export function formatTime(iso: string | null | undefined): string {
    if (!iso) return "Never";
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

export function privacyLabel(privacy: string): string {
    return PRIVACY_LABELS[privacy as EmotePrivacy] ?? `Unknown setting (${privacy})`;
}

export function bonusName(
    id: number,
    sets: { id: number; name: string }[] | undefined,
    discoveries: Discovery[],
): string {
    return (
        sets?.find((set) => set.id === id)?.name ??
        discoveries.find((discovery) => discovery.set_id === id)?.name ??
        `Set #${id}`
    );
}

/* ------------------------------------------------- admin player profile */

export interface PlayerRef {
    uuid: string;
    username: string | null;
}

export interface PlayerRole {
    id: number;
    name: string;
    color: number | null;
    position: number;
    permissions: string;
}

export interface LinkedAccount {
    provider: string;
    provider_user_id: string;
    username: string | null;
    linked_at: string;
}

export interface Spend {
    currency: string;
    amount_minor: number;
}

export interface PlayerSummary {
    uuid: string;
    username: string | null;
    created_at: string;
    first_login_at: string | null;
    blacklisted: boolean;
    status_override: string | null;
    refund_count: number;
    chargeback_count: number;
    invite_code: string | null;
    roles: PlayerRole[];
    online: boolean;
    last_login_day: string | null;
    last_login_at: string | null;
    last_seen_at: string | null;
    geo: { country: string; first_seen_at: string; last_seen_at: string } | null;
    client: {
        client_version: string | null;
        minecraft_version: string | null;
        loader: string | null;
        os: string | null;
        os_version: string | null;
        java_version: string | null;
        first_seen_at: string;
        last_seen_at: string;
    } | null;
    linked_accounts: LinkedAccount[];
    counts: {
        owned_cosmetics: number;
        friends: number;
        blocks: number;
        blocked_by: number;
        orders: number;
        /** Players who used their invite code, plus any staff adjustment. */
        invites: number;
        event_claims: number;
    };
    playtime_seconds: number;
    session_count: number;
    /** Null without VIEW_REVENUE. */
    lifetime_spend: Spend[] | null;
}

export interface OwnedVariant {
    cosmetic_id: number;
    name: string | null;
    variant_name: string | null;
    type: string;
    acquired_via: string;
    acquired_at: string;
    expires_at: string | null;
    transaction_id: number | null;
    transaction_line_id: number | null;
    cover_url: string | null;
    preview_url: string | null;
}

export type OwnedItem =
    | { kind: "group"; group_id: number; name: string; type: string; variants: OwnedVariant[] }
    | ({ kind: "cosmetic" } & OwnedVariant);

export interface Outfit {
    id: number;
    name: string;
    favorite: boolean;
    active: boolean;
    blank: boolean;
    cosmetics: Record<string, number>;
    updated_at: string;
}

/** A page of owned items, plus the whole of what is equipped and the outfits. */
export interface PlayerInventory extends Paged<OwnedItem> {
    equipped: Record<string, number>;
    outfits: Outfit[];
}

export interface AppliedCoupon {
    coupon_id: string;
    usage_amount: number;
}

export interface OrderLine {
    id: number;
    product_id: string;
    product_name: string | null;
    bundle_id: number | null;
    cosmetic_group_id: number | null;
    cosmetic_id: number | null;
    recipient: PlayerRef | null;
    quantity: number;
    price_minor: number;
    discount_minor: number;
    subtotal_minor: number;
    tax_minor: number;
    total_minor: number;
    currency: string;
    status: string;
    sale_id: string | null;
}

export interface PlayerOrder {
    id: number;
    recipient: PlayerRef | null;
    /** Who paid, when someone gifted it. */
    buyer: PlayerRef | null;
    provider: string;
    provider_transaction_id: string | null;
    status: string;
    amount_minor: number | null;
    currency: string | null;
    discount_minor: number | null;
    subtotal_minor: number | null;
    tax_minor: number | null;
    tax_inclusive: boolean | null;
    applied_coupons: unknown;
    billing_email: string | null;
    billing_name: string | null;
    billing_country: string | null;
    referral_code: string | null;
    ordered_at: string | null;
    completed_at: string | null;
    created_at: string;
    refunded_minor: number;
    refunded_at: string | null;
    charged_back_at: string | null;
    lines: OrderLine[];
}

export interface Redemption {
    id: number;
    discount_id: number;
    discount_name: string | null;
    code: string | null;
    transaction_id: number | null;
    redeemed_at: string;
}

export interface PlayerOrders {
    orders: { items: PlayerOrder[]; cursor?: string | null };
    discount_redemptions: Redemption[];
}

export interface PlayerSocial {
    friends: { player: PlayerRef; kind: string; since: string }[];
    incoming_requests: FriendRequest[];
    outgoing_requests: FriendRequest[];
    blocking: Block[];
    blocked_by: Block[];
    party: { id: string; leader: PlayerRef | null; members: PlayerRef[]; joined_at: string } | null;
    referred_by: Referral | null;
    referred: Referral[];
    creator_codes: { transaction_id: number; referral_code: string; created_at: string }[];
}

export interface GroupMembership {
    group_id: number;
    kind: string;
    /** A Special Chat group. */
    special: boolean;
    name: string | null;
    role: string;
    joined_at: string;
}

export interface FriendRequest {
    id: number;
    player: PlayerRef;
    status: string;
    created_at: string;
}

export interface Block {
    player: PlayerRef;
    created_at: string;
}

export interface Referral {
    player: PlayerRef;
    created_at: string;
}

export type ClaimGranted =
    | { type: "cosmetic"; cosmetic_ids: number[]; emote_ids: number[] }
    | { type: "coupon"; code: string; discount_id: number; expires_at: string | null }
    | { type: "external"; name: string; message: string; preview_url: string | null };

export interface PerfRun {
    id: number;
    reported_at: string;
    client_version: string;
    minecraft_version: string;
    loader: string;
    os: string;
    cpu: string | null;
    gpu: string | null;
    shaders: boolean | null;
    mod_count: number;
    avg_fps: number;
    median_fps: number;
    low1_fps: number;
}

export interface PlayerActivity {
    start: string;
    end: string;
    daily: { day: string; logged_in: boolean; playtime_seconds: number; sessions: number }[];
    clients: {
        day: string;
        client_version: string | null;
        minecraft_version: string | null;
        loader: string | null;
        os: string | null;
        country: string | null;
    }[];
    sessions: {
        id: number;
        started_at: string;
        last_heartbeat_at: string;
        ended_at: string | null;
        end_reason: string | null;
        duration_seconds: number;
    }[];
    perf: { total_reports: number; latest: PerfRun[] };
    event_claims: { event_id: number; event_name: string | null; slot: string; granted: ClaimGranted; claimed_at: string }[];
    ownership_events: {
        id: number;
        cosmetic_id: number;
        kind: "granted" | "revoked" | "expired" | string;
        provider: string;
        transaction_id: number | null;
        transaction_line_id: number | null;
        occurred_at: string;
        expires_at: string | null;
    }[];
}

export interface ListedPlayer extends PlayerRef {
    /** Null for players who never signed in. */
    first_login_at: string | null;
    last_seen_at: string | null;
    blacklisted: boolean;
    country: string | null;
    online: boolean;
}

export const PLAYER_STATUSES = [
    { value: "online", label: "Online now" },
    { value: "signed_in", label: "Has signed in" },
    { value: "never_signed_in", label: "Never signed in" },
    { value: "blacklisted", label: "Blacklisted" },
] as const;

/** Values are days. */
export const JOINED_WITHIN = [
    { value: "1", label: "Joined in the last day" },
    { value: "7", label: "Joined in the last 7 days" },
    { value: "30", label: "Joined in the last 30 days" },
] as const;

export const PLAYER_LINKS = [
    { value: "linked", label: "Discord linked" },
    { value: "unlinked", label: "Discord not linked" },
] as const;

export const PLAYER_SORTS = [
    { value: "newest", label: "Newest first" },
    { value: "oldest", label: "Oldest first" },
    { value: "last_seen", label: "Last seen" },
    { value: "username", label: "Name, A to Z" },
] as const;

/** The player list's filters, as kept in the page's URL. */
export interface PlayerFilters {
    q?: string;
    status?: (typeof PLAYER_STATUSES)[number]["value"];
    joined?: (typeof JOINED_WITHIN)[number]["value"];
    discord?: (typeof PLAYER_LINKS)[number]["value"];
    sort?: (typeof PLAYER_SORTS)[number]["value"];
    page?: number;
}

export function parsePlayerFilters(search: Record<string, unknown>): PlayerFilters {
    const pick = <T extends string>(options: readonly { value: T }[], value: unknown) =>
        options.find((option) => option.value === String(value))?.value;
    const page = Number(search.page);
    return {
        // The router reads `?q=123` as a number.
        q: typeof search.q === "string" || typeof search.q === "number" ? String(search.q) || undefined : undefined,
        status: pick(PLAYER_STATUSES, search.status),
        joined: pick(JOINED_WITHIN, search.joined),
        discord: pick(PLAYER_LINKS, search.discord),
        sort: pick(PLAYER_SORTS, search.sort),
        page: Number.isSafeInteger(page) && page > 1 ? page : undefined,
    };
}

/** `cosmeticId` keeps only owners of that cosmetic or any variant of its group. */
export function playersPath(filters: PlayerFilters, cosmeticId?: number): string {
    const params = new URLSearchParams();
    if (filters.q?.trim()) params.set("search", filters.q.trim());
    if (filters.status) params.set("status", filters.status);
    if (filters.joined) params.set("joined_within_days", filters.joined);
    if (filters.discord) params.set("discord_linked", String(filters.discord === "linked"));
    if (cosmeticId !== undefined) params.set("cosmetic_id", String(cosmeticId));
    if (filters.sort) params.set("sort", filters.sort);
    params.set("page", String(filters.page ?? 1));
    params.set("nb", "50");
    return `/v1/admin/players?${params}`;
}

export interface PlayerDevice {
    cpu: string | null;
    /** Null, like the RAM, on devices only known from older reports. */
    cpu_cores: number | null;
    ram_gb: number | null;
    gpu: string | null;
    os: string | null;
    first_seen_at: string;
    last_seen_at: string;
}

export interface RelatedPlayer {
    player: PlayerRef;
    strength: "weak" | "medium" | "strong";
    shared_addresses: number;
    shared_devices: PlayerDevice[];
    last_seen_at: string;
}

export interface PlayerDevices {
    devices: PlayerDevice[];
    possibly_related: RelatedPlayer[];
}

export function adminPlayerPath(uuid: string, part = ""): string {
    return `/v1/admin/players/${encodeURIComponent(uuid)}${part && `/${part}`}`;
}

const topPosition = (roles: { position: number }[]) => Math.max(-Infinity, ...roles.map((role) => role.position));

/** Whether `me` ranks high enough to edit the player: themselves, or anyone ranked below them. The backend enforces it. */
export function outranksPlayer(me: Me, player: { uuid: string; roles: PlayerRole[] }): boolean {
    if (me.id === player.uuid || has(me.permissions, Perm.ADMINISTRATOR)) return true;
    if (player.roles.some((role) => has(BigInt(role.permissions), Perm.ADMINISTRATOR))) return false;
    return topPosition(player.roles) < topPosition(me.roles);
}

/** Whether `me` may give an API token this role. The backend enforces it. */
export function canGiveTokenRole(me: Me, role: PlayerRole): boolean {
    const flags = BigInt(role.permissions);
    if ((flags & KEY_FORBIDDEN) !== 0n) return false;
    if (has(me.permissions, Perm.ADMINISTRATOR)) return true;
    return has(me.permissions, flags) && role.position < topPosition(me.roles);
}

/** Every query for one player shares this prefix, so one refresh reloads the profile. */
export const playerKey = (env: string, uuid: string) => ["players", env, uuid];

export function usePlayerResource<T>(uuid: string, part: "" | "inventory" | "social" | "subscriptions" | "devices") {
    const session = useSession();
    return useQuery({
        queryKey: [...playerKey(session.env, uuid), part || "summary"],
        queryFn: () => adminRequest(session, "GET", adminPlayerPath(uuid, part)) as Promise<T>,
        enabled: true,
        retry: false,
    });
}

/** A paged part of the profile, refreshed with the rest of it. */
export function usePlayerPage<T, R extends Paged<T> = Paged<T>>(uuid: string, part: string, size?: number) {
    const session = useSession();
    return usePagedQuery<T, R>(adminPlayerPath(uuid, part), size, playerKey(session.env, uuid));
}

export function usePlayerActivity(uuid: string, start: string, end: string) {
    const session = useSession();
    return useQuery({
        queryKey: [...playerKey(session.env, uuid), "activity", start, end],
        queryFn: () =>
            adminRequest(session, "GET", `${adminPlayerPath(uuid, "activity")}?start=${start}&end=${end}`) as Promise<PlayerActivity>,
        enabled: true,
        retry: false,
    });
}

export function usePlayerOrders(uuid: string) {
    const session = useSession();
    return useInfiniteQuery({
        queryKey: [...playerKey(session.env, uuid), "orders"],
        queryFn: ({ pageParam }) =>
            adminRequest(
                session,
                "GET",
                `${adminPlayerPath(uuid, "orders")}${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ""}`,
            ) as Promise<PlayerOrders>,
        initialPageParam: "",
        getNextPageParam: (last) => last.orders.cursor || undefined,
        enabled: true,
        retry: false,
    });
}

type OrderTone = "gray" | "green" | "amber" | "red";

/** Chargebacks and refunds win over the stored status, which can lag them. */
export function orderState(order: Pick<PlayerOrder, "status" | "refunded_minor" | "charged_back_at">): { label: string; tone: OrderTone } {
    if (order.charged_back_at || order.status === "chargeback") return { label: "Charged back", tone: "red" };
    if (order.status === "refunded") return { label: "Refunded", tone: "red" };
    if (order.refunded_minor > 0 || order.status === "partially_refunded") return { label: "Part refunded", tone: "amber" };
    if (order.status === "completed") return { label: "Completed", tone: "green" };
    if (order.status === "failed") return { label: "Failed", tone: "red" };
    return { label: "Pending", tone: "gray" };
}

/** `applied_coupons` is stored as PayNow sent it; anything unreadable is dropped. */
export function appliedCoupons(value: unknown): AppliedCoupon[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap((entry) =>
        isObject(entry) && typeof entry.coupon_id === "string"
            ? [{ coupon_id: entry.coupon_id, usage_amount: numberOr(entry.usage_amount, 0) }]
            : [],
    );
}

export function playerLabel(player: PlayerRef | null | undefined): string {
    if (!player) return "Unknown player";
    return player.username ?? player.uuid;
}

export const ownedVariantName = (variant: OwnedVariant) =>
    variant.variant_name ?? variant.name ?? `Cosmetic #${variant.cosmetic_id}`;

/** Cosmetic id to display name, a group's variants prefixed with the group. */
export function ownedNames(items: OwnedItem[]): Map<number, string> {
    const names = new Map<number, string>();
    for (const item of items) {
        if (item.kind === "cosmetic") names.set(item.cosmetic_id, ownedVariantName(item));
        else for (const variant of item.variants) names.set(variant.cosmetic_id, `${item.name} · ${ownedVariantName(variant)}`);
    }
    return names;
}
