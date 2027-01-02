import { ticketPath, useSupportQuery } from "@/lib/support/api";
import type { PlayerRef } from "@/lib/players-api";
import type { Paged } from "@/lib/store-api";

export interface GiftOptions {
    limit: number;
    left: number;
    cosmetics: {
        /** Any variant stands for its whole group. */
        id: number;
        name: string;
        type: string;
        variants: number;
        cover_url: string | null;
        preview_url: string | null;
    }[];
}

export interface GiftsGiven {
    gifts: { id: string; cosmetic_id: number | null; name: string }[];
    left: number;
}

interface StaffRef {
    id: number;
    name?: string | null;
}

export interface SupportGift {
    id: string;
    player: PlayerRef;
    cosmetic_id: number | null;
    cosmetic_name: string;
    ticket_id: string | null;
    ticket_number: number | null;
    given_by: StaffRef | null;
    reason: string;
    created_at: string;
    revoked_at: string | null;
    revoked_by: StaffRef | null;
}

export function useGiftOptions(ticketId: string, enabled: boolean) {
    return useSupportQuery<GiftOptions>(["gift-options", ticketId], ticketPath(ticketId, "/gifts"), { enabled, staleTime: 5 * 60_000 });
}

export function useSupportGifts(page: number, enabled = true) {
    return useSupportQuery<Paged<SupportGift>>(["gifts", page], `/admin/support/gifts?page=${page}&nb=50`, { enabled });
}
