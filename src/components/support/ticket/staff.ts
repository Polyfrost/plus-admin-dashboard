import type { StaffMember } from "@/lib/support/types";
import { MAX_CLAIMS } from "@/components/support/queue/data";

export function rosterOf(data: StaffMember[] | { items: StaffMember[] } | undefined): StaffMember[] {
    if (!data) return [];
    return Array.isArray(data) ? data : data.items;
}

export function awayLabel(member: StaffMember, now: number): string | null {
    if (!member.away_until) return null;
    const until = new Date(member.away_until);
    if (until.getTime() <= now) return null;
    return `Away until ${until.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

export function claimsLabel(claims: number | null | undefined): string {
    if (claims === null || claims === undefined) return "";
    if (claims >= MAX_CLAIMS) return `${claims} of ${MAX_CLAIMS} claims`;
    return claims === 1 ? "1 claim" : `${claims} claims`;
}

const MENTION_NAME = /^[A-Za-z0-9_]{3,16}$/;

export function mentionable(member: StaffMember): boolean {
    return MENTION_NAME.test(member.name);
}
