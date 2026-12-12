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

export interface OauthDecision {
    redirect_to: string;
}

export interface OauthGrant {
    id: string;
    client: OauthClient;
    scope: string;
    created_at: string;
    last_used_at: string;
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
    return useSupportMutation<{ id: string; allow: boolean }, OauthDecision>(
        (session, { id, allow }) =>
            supportRequest<OauthDecision>(
                session,
                "POST",
                `/oauth/requests/${encodeURIComponent(id)}/${allow ? "approve" : "deny"}`,
            ),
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
