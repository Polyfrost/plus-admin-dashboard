import { supportRequest, SupportError, errorText, useSupportMutation, useSupportQuery } from "@/lib/support/api";

export interface OauthClient {
    id: string;
    name: string;
    uri: string | null;
}

export interface OauthRequest {
    id: string;
    client: OauthClient;
    redirect_uri: string;
    redirect_host: string | null;
    local_app: boolean;
    scope: string;
    expires_at: string;
}

export const CLIENT_AREAS = [
    { id: "support", label: "Support" },
    { id: "issues", label: "Issues" },
    { id: "players", label: "Players" },
    { id: "catalog", label: "Catalog" },
    { id: "store", label: "Store" },
    { id: "events", label: "Events" },
    { id: "links", label: "Share links" },
    { id: "analytics", label: "Analytics" },
    { id: "chat", label: "Chat" },
    { id: "access", label: "Access" },
    { id: "settings", label: "Settings" },
    { id: "audit", label: "Audit" },
] as const;

export type ClientArea = (typeof CLIENT_AREAS)[number]["id"];

export interface ClientLimits {
    read_only: boolean;
    areas: ClientArea[] | null;
}

export interface OauthDecision {
    redirect_to: string;
    limits?: ClientLimits | null;
}

export interface OauthGrant {
    id: string;
    client: OauthClient;
    scope: string;
    limits?: ClientLimits | null;
    created_at: string;
    last_used_at: string;
}

export function normalizeLimits(limits: ClientLimits | null | undefined): ClientLimits | null {
    if (!limits) return null;
    const areas = limits.areas ? CLIENT_AREAS.map((area) => area.id).filter((id) => limits.areas!.includes(id)) : null;
    if (!limits.read_only && !areas) return null;
    return { read_only: limits.read_only, areas };
}

export const limitsValid = (limits: ClientLimits | null) => !limits?.areas || limits.areas.length > 0;

export function limitsText(limits: ClientLimits | null | undefined): string {
    const normalized = normalizeLimits(limits);
    if (!normalized) return "Everything you can do";
    const areas = normalized.areas?.map((id) => CLIENT_AREAS.find((area) => area.id === id)?.label ?? id).join(", ");
    return [normalized.read_only && "Read only", areas].filter(Boolean).join(" · ");
}

export function widens(before: ClientLimits | null, after: ClientLimits | null): boolean {
    if (!before) return false;
    if (!after) return true;
    if (before.read_only && !after.read_only) return true;
    if (before.areas && !after.areas) return true;
    if (before.areas && after.areas) return after.areas.some((area) => !before.areas!.includes(area));
    return false;
}

export const GONE_TEXT = "This sign-in request has expired or was already answered. Start again from your app.";

export const grantsParts = ["oauth", "grants"];

export function useOauthRequest(id: string | null) {
    return useSupportQuery<OauthRequest>(["oauth", "request", id], id ? `/oauth/requests/${encodeURIComponent(id)}` : null, {
        staleTime: 0,
        refetchOnWindowFocus: false,
    });
}

export function useDecideOauthRequest() {
    return useSupportMutation<{ id: string; allow: boolean; limits?: ClientLimits | null }, OauthDecision>(
        (session, { id, allow, limits }) =>
            supportRequest<OauthDecision>(
                session,
                "POST",
                `/oauth/requests/${encodeURIComponent(id)}/${allow ? "approve" : "deny"}`,
                allow && limits ? { limits } : undefined,
            ),
        [grantsParts],
    );
}

export function useUpdateGrantLimits() {
    return useSupportMutation<{ id: string; limits: ClientLimits | null }, OauthGrant>(
        (session, { id, limits }) =>
            supportRequest<OauthGrant>(session, "PATCH", `/oauth/grants/${encodeURIComponent(id)}`, { limits }),
        [grantsParts],
    );
}

export function useOauthGrants() {
    return useSupportQuery<OauthGrant[]>(grantsParts, "/oauth/grants");
}

export function useRevokeOauthGrant() {
    return useSupportMutation<string, void>(async (session, id) => {
        try {
            await supportRequest<void>(session, "DELETE", `/oauth/grants/${encodeURIComponent(id)}`);
        } catch (error) {
            if (error instanceof SupportError && error.status === 404) return;
            throw error;
        }
    }, [grantsParts]);
}

export function requestErrorText(error: unknown): string {
    if (error instanceof SupportError) {
        if (error.status === 410) return GONE_TEXT;
        if (error.notBuilt) return "This server can't connect apps yet.";
        if (error.status === 403) return "Your account has no dashboard permissions, so it can't connect an app.";
        if (error.status === 400) return "The app gave an invalid address to send you back to. Start again from your app, or ask whoever made it.";
    }
    return errorText(error);
}
