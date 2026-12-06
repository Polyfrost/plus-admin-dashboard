import { useEffect, useRef, useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch, useSession } from "@/lib/session";
import { ApiError, parseErrorBody } from "@/lib/cosmetics-api";
import { adminRequest, useAdminQuery, type AdminCall, type Paged } from "@/lib/store-api";
import { errorMessage } from "@/components/store/kit";
import type { Granted, Reward } from "@/components/events/types";

/* Shapes mirroring the backend's `v1::events::gift_codes`. */

export interface GroupRef {
    id: number;
    name: string;
    prefix: string | null;
}

export type CodeStatusValue = "active" | "upcoming" | "ended" | "used_up" | "disabled";

export interface GiftCode {
    id: number;
    code: string;
    name: string;
    group: GroupRef | null;
    rewards: Reward[];
    max_redemptions: number | null;
    starts_at: string | null;
    ends_at: string | null;
    enabled: boolean;
    status: CodeStatusValue;
    redemptions: number;
    created_at: string;
    first_exported_at: string | null;
}

export type RecipientKind = "creator" | "partner" | "event" | "giveaway" | "internal" | "other";

export const RECIPIENT_KINDS: readonly { value: RecipientKind; label: string }[] = [
    { value: "creator", label: "Creator" },
    { value: "partner", label: "Partner" },
    { value: "event", label: "Event" },
    { value: "giveaway", label: "Giveaway" },
    { value: "internal", label: "Internal" },
    { value: "other", label: "Other" },
];

export const kindLabel = (kind: string) => RECIPIENT_KINDS.find((k) => k.value === kind)?.label ?? kind;

export interface Recipient {
    recipient_kind: RecipientKind;
    recipient: string | null;
    groups: number;
}

export interface GiftCodeGroup {
    id: number;
    name: string;
    prefix: string | null;
    rewards: Reward[];
    max_redemptions: number | null;
    starts_at: string | null;
    ends_at: string | null;
    enabled: boolean;
    code_length: number;
    codes: number;
    redeemed_codes: number;
    redemptions: number;
    created_at: string;
    recipient_kind: RecipientKind;
    recipient: string | null;
    notes: string | null;
    one_per_player: boolean;
    status: CodeStatusValue;
    pending_codes: number;
    exported_codes: number;
    created_by: { uuid: string; username: string | null } | null;
}

export interface Redemption {
    player: string;
    username: string | null;
    granted: Granted[];
    redeemed_at: string;
    revoked_at: string | null;
}

export interface RevokeSummary {
    redemptions: number;
    cosmetics_removed: number;
    coupons_disabled: number;
    coupons_already_used: number;
    coupons_not_synced: number;
    external_rewards: number;
}

const counted = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

export function showRevokeSummary(summary: RevokeSummary, noun: "player" | "redemption", disabled?: number) {
    if (!summary.redemptions) {
        if (disabled) toast.success(`Disabled ${codesLabel(disabled)}`, { description: "There was nothing left to take back." });
        else toast.info("Nothing left to take back.");
        return;
    }
    const details = [
        disabled && `Disabled ${codesLabel(disabled)}.`,
        summary.cosmetics_removed && `Removed ${counted(summary.cosmetics_removed, "cosmetic")}.`,
        summary.coupons_disabled && `Switched off ${counted(summary.coupons_disabled, "coupon")}.`,
        summary.coupons_already_used &&
            `${counted(summary.coupons_already_used, "coupon")} ${summary.coupons_already_used === 1 ? "was" : "were"} already used.`,
        summary.coupons_not_synced &&
            `PayNow didn't take the change for ${counted(summary.coupons_not_synced, "coupon")} yet. ${summary.coupons_not_synced === 1 ? "It's" : "They're"} off here, and we'll keep retrying PayNow every few minutes.`,
        summary.external_rewards &&
            `${counted(summary.external_rewards, "external reward")} ${summary.external_rewards === 1 ? "needs" : "need"} handling by hand.`,
    ].filter(Boolean);
    const lead = noun === "player" ? `Took back rewards from ${counted(summary.redemptions, "player")}.` : `Took back ${counted(summary.redemptions, "redemption")}.`;
    toast.success(lead, {
        description: details.length ? details.join(" ") : undefined,
        duration: summary.external_rewards || summary.coupons_not_synced ? 15000 : undefined,
    });
}

export function useGiftMutation<TVariables>(build: (variables: TVariables) => AdminCall) {
    const session = useSession();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (variables: TVariables) => {
            const { method, path, body } = build(variables);
            return adminRequest(session, method, path, body);
        },
        onSettled: () => invalidateGiftCodes(queryClient),
    });
}

export function useRevokeCode() {
    const mutation = useGiftMutation<{ id: number; players?: string[]; disable: boolean }>(({ id, ...body }) => ({
        method: "POST",
        path: `/v1/admin/gift-codes/${id}/revoke`,
        body,
    }));
    const run = (variables: { id: number; players?: string[]; disable: boolean }) =>
        void mutation.mutateAsync(variables).then(
            (data) => showRevokeSummary(data as RevokeSummary, "player"),
            (error: unknown) => toast.error(errorMessage(error)),
        );
    return { run, pending: mutation.isPending };
}

export type Tab = "codes" | "groups";

export interface GiftSearch {
    tab?: Tab;
    q?: string;
    status?: string;
    group?: string;
    sort?: string;
    kind?: string;
    recipient?: string;
    page?: number;
}

export const STATUSES = [
    { value: "active", label: "Active" },
    { value: "upcoming", label: "Upcoming" },
    { value: "ended", label: "Ended" },
    { value: "used_up", label: "Used up" },
    { value: "disabled", label: "Disabled" },
] as const;

export const CODE_SORTS = [
    { value: "newest", label: "Newest first" },
    { value: "oldest", label: "Oldest first" },
    { value: "most_redeemed", label: "Most redeemed" },
    { value: "ending_soonest", label: "Ending soonest" },
    { value: "code", label: "Code, A to Z" },
] as const;

export const GROUP_SORTS = [
    { value: "newest", label: "Newest first" },
    { value: "oldest", label: "Oldest first" },
    { value: "most_redeemed", label: "Most redeemed" },
    { value: "name", label: "Name, A to Z" },
] as const;

export const NO_GROUP = "none";

const route = getRouteApi("/gift-codes");

export function useGiftSearch() {
    const search = route.useSearch();
    const navigate = route.useNavigate();
    const set = (patch: Partial<GiftSearch>) =>
        void navigate({ search: (prev) => ({ ...prev, page: undefined, ...patch }), replace: true, resetScroll: false });
    const show = (next: GiftSearch) => void navigate({ search: next, resetScroll: false });
    return { search, set, show };
}

export function useDebounced<T>(value: T, ms: number): T {
    const [settled, setSettled] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setSettled(value), ms);
        return () => clearTimeout(timer);
    }, [value, ms]);
    return settled;
}

export function codeParams(filters: { q?: string; status?: string; group?: string; sort?: string }): URLSearchParams {
    const params = new URLSearchParams();
    if (filters.q?.trim()) params.set("search", filters.q.trim());
    if (filters.status) params.set("status", filters.status);
    if (filters.group === NO_GROUP) params.set("ungrouped", "true");
    else if (filters.group) params.set("group_id", filters.group);
    if (filters.sort && filters.sort !== "newest") params.set("sort", filters.sort);
    return params;
}

export function groupParams(filters: { q?: string; status?: string; sort?: string; kind?: string; recipient?: string }): URLSearchParams {
    const params = new URLSearchParams();
    if (filters.q?.trim()) params.set("search", filters.q.trim());
    if (filters.status) params.set("status", filters.status);
    if (filters.kind) params.set("recipient_kind", filters.kind);
    if (filters.recipient) params.set("recipient", filters.recipient);
    if (filters.sort && filters.sort !== "newest") params.set("sort", filters.sort);
    return params;
}

export const withQuery = (path: string, params: URLSearchParams) => {
    const query = params.toString();
    return query ? `${path}?${query}` : path;
};

export function useUrlPaged<T>(path: string, size: number, settled: boolean) {
    const { search, set } = useGiftSearch();
    const page = search.page ?? 1;
    const separator = path.includes("?") ? "&" : "?";
    const query = useAdminQuery<Paged<T>>(`${path}${separator}page=${page}&nb=${size}`, true, true);
    const setPage = (next: number) => set({ page: next > 1 ? next : undefined });
    const lastPage = settled && query.data && !query.isPlaceholderData ? Math.max(1, query.data.total_pages) : undefined;
    useEffect(() => {
        if (lastPage !== undefined && page > lastPage) set({ page: lastPage > 1 ? lastPage : undefined });
    });
    return { ...query, page, setPage };
}

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomChars(length: number): string {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

export const MIN_CODE_LENGTH = 6;
export const MAX_CODE_LENGTH = 16;
export const MAX_AMOUNT = 1_000_000;
export const BACKGROUND_AMOUNT = 20_000;

export const capacityOf = (length: number) => Math.floor(CODE_ALPHABET.length ** length / 1_000_000);

export function minCodeLength(total: number): number {
    let length = MIN_CODE_LENGTH;
    while (length < MAX_CODE_LENGTH && capacityOf(length) < total) length++;
    return length;
}

export const codesLabel = (count: number) => `${count.toLocaleString()} ${count === 1 ? "code" : "codes"}`;

export const prefixLabel = (prefix: string | null) => (prefix ? `${prefix}-` : null);

function filenameOf(header: string | null): string {
    const encoded = header?.match(/filename\*=(?:UTF-8'')?([^;]+)/i);
    if (encoded) {
        try {
            return decodeURIComponent(encoded[1].trim().replace(/^"|"$/g, ""));
        } catch {
            return "gift-codes.csv";
        }
    }
    return header?.match(/filename="?([^";]+)"?/i)?.[1].trim() || "gift-codes.csv";
}

export function invalidateGiftCodes(queryClient: QueryClient) {
    void queryClient.invalidateQueries({ queryKey: ["store"] });
    void queryClient.invalidateQueries({ queryKey: ["analytics", "/gift-codes/groups"] });
    queryClient.removeQueries({ queryKey: ["analytics", "/gift-codes"] });
}

export function useRefetchWhile(active: boolean, refetch: (options: { cancelRefetch: boolean }) => unknown) {
    const queryClient = useQueryClient();
    const latest = useRef(refetch);
    const was = useRef(active);
    useEffect(() => {
        latest.current = refetch;
    });
    useEffect(() => {
        if (was.current && !active) invalidateGiftCodes(queryClient);
        was.current = active;
        if (!active) return;
        const timer = setInterval(() => void latest.current({ cancelRefetch: false }), 2000);
        return () => clearInterval(timer);
    }, [active, queryClient]);
}

export function useCsvExport() {
    const session = useSession();
    const queryClient = useQueryClient();
    const [pending, setPending] = useState(false);

    const run = async (params: URLSearchParams) => {
        setPending(true);
        try {
            const response = await apiFetch(session, withQuery("/v1/admin/gift-codes/export", params));
            if (!response.ok) {
                throw new ApiError(response.status, parseErrorBody(response.status, await response.text()));
            }
            const url = URL.createObjectURL(await response.blob());
            invalidateGiftCodes(queryClient);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = filenameOf(response.headers.get("Content-Disposition"));
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 0);
            const skipped = Number(response.headers.get("X-Gift-Codes-Skipped") ?? 0);
            if (skipped > 0) {
                toast.warning(`${skipped.toLocaleString()} ${skipped === 1 ? "group is" : "groups are"} still being made and ${skipped === 1 ? "isn't" : "aren't"} in this file`, {
                    description: "Export again once their codes are ready to get them too.",
                    duration: 10000,
                });
            }
        } catch (error) {
            invalidateGiftCodes(queryClient);
            toast.error(`Couldn't export the codes: ${(error as Error).message}`);
        } finally {
            setPending(false);
        }
    };

    return { run, pending };
}
