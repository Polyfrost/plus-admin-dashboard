import { useMe } from "@/lib/session";
import { Perm, has, hasAny } from "@/lib/permissions";
import { useSupportQuery } from "@/lib/support/api";
import type { StaffStatus } from "@/lib/support/types";

export interface SupportAccess {
    userId: number | null;
    username: string | null;
    view: boolean;
    manage: boolean;
    rules: boolean;
    assign: boolean;
    dev: boolean;
    devOnly: boolean;
    issues: boolean;
    feed: boolean;
    admin: boolean;
    reports: boolean;
    orders: boolean;
}

export function supportAccess(
    permissions: bigint,
    userId: number | null = null,
    username: string | null = null,
): SupportAccess {
    const view = hasAny(permissions, Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT);
    const dev = has(permissions, Perm.SUPPORT_DEV);
    const issues = has(permissions, Perm.MANAGE_ISSUES);
    return {
        userId,
        username,
        view,
        manage: has(permissions, Perm.MANAGE_SUPPORT),
        rules: has(permissions, Perm.MANAGE_SUPPORT_RULES),
        assign: has(permissions, Perm.ASSIGN_SUPPORT),
        dev,
        devOnly: dev && !view,
        issues,
        feed: view || dev || issues,
        admin: has(permissions, Perm.ADMINISTRATOR),
        reports: has(permissions, Perm.VIEW_REPORTS),
        orders: has(permissions, Perm.VIEW_ORDERS),
    };
}

export function useMyStatus(enabled = true) {
    return useSupportQuery<StaffStatus>(["me", "status"], enabled ? "/admin/support/me/status" : null, {
        staleTime: 60_000,
    });
}

export function useSupportAccess(): SupportAccess {
    const me = useMe().data;
    const permissions = me?.permissions ?? 0n;
    const status = useMyStatus(hasAny(permissions, Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT | Perm.SUPPORT_DEV | Perm.MANAGE_ISSUES)).data;
    return supportAccess(permissions, status?.user_id ?? null, me?.username ?? null);
}

export function isMe(access: SupportAccess, id: number | null | undefined, name?: string | null): boolean {
    if (id !== null && id !== undefined && access.userId !== null) return id === access.userId;
    return !!name && !!access.username && name.toLowerCase() === access.username.toLowerCase();
}
