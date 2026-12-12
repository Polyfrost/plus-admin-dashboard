import {
    useMutation,
    useQueries,
    useQuery,
    useQueryClient,
    type QueryKey,
    type UseQueryOptions,
} from "@tanstack/react-query";
import { apiFetch, useSession, type Session } from "@/lib/session";
import { describeError } from "@/lib/support/copy";
import type { Project } from "@/lib/support/types";

export class SupportError extends Error {
    readonly status: number;
    readonly code: string | null;
    readonly body: Record<string, unknown>;

    constructor(status: number, body: Record<string, unknown>) {
        const code = typeof body.error === "string" ? body.error : null;
        super(describeError(status, code, body));
        this.status = status;
        this.code = code;
        this.body = body;
    }

    get notBuilt(): boolean {
        return (this.status === 404 || this.status === 405) && this.code === null;
    }

    get retryAfter(): number | null {
        return typeof this.body.retry_after === "number" ? this.body.retry_after : null;
    }
}

export function isSupportError(error: unknown, code?: string): error is SupportError {
    return error instanceof SupportError && (code === undefined || error.code === code);
}

export function errorText(error: unknown): string {
    if (error instanceof Error) return error.message;
    return "Something went wrong. Try again.";
}

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export async function supportRequest<T>(
    session: Session,
    method: Method,
    path: string,
    body?: unknown,
): Promise<T> {
    const response = await apiFetch(session, `/v1${path}`, {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    let parsed: unknown = undefined;
    if (text) {
        try {
            parsed = JSON.parse(text);
        } catch {
            parsed = text;
        }
    }
    if (!response.ok) {
        const errorBody =
            parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
        throw new SupportError(response.status, errorBody);
    }
    return parsed as T;
}

export async function supportText(session: Session, path: string): Promise<string> {
    const response = await apiFetch(session, `/v1${path}`);
    if (!response.ok) {
        let body: Record<string, unknown> = {};
        try {
            body = await response.json();
        } catch {
            body = {};
        }
        throw new SupportError(response.status, body);
    }
    return response.text();
}

export function query(params: Record<string, string | number | boolean | null | undefined>): string {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null || value === "") continue;
        search.set(key, String(value));
    }
    const text = search.toString();
    return text ? `?${text}` : "";
}

export const supportKey = (env: string, ...parts: unknown[]): QueryKey => ["support", env, ...parts];

const supportRetry = (count: number, error: Error) => !(error instanceof SupportError && error.status < 500) && count < 2;

export function useSupportQuery<T>(
    parts: unknown[],
    path: string | null,
    options: Omit<UseQueryOptions<T, Error, T, QueryKey>, "queryKey" | "queryFn"> = {},
) {
    const session = useSession();
    return useQuery<T, Error, T, QueryKey>({
        queryKey: supportKey(session.env, ...parts),
        queryFn: () => supportRequest<T>(session, "GET", path!),
        enabled: path !== null && (options.enabled ?? true),
        retry: supportRetry,
        ...options,
    });
}

export function useSupportQueries<T>(requests: { parts: unknown[]; path: string }[], staleTime?: number) {
    const session = useSession();
    return useQueries({
        queries: requests.map((request) => ({
            queryKey: supportKey(session.env, ...request.parts),
            queryFn: () => supportRequest<T>(session, "GET", request.path),
            enabled: true,
            retry: supportRetry,
            staleTime,
        })),
    });
}

export function useSupportMutation<V, T = unknown>(
    run: (session: Session, input: V) => Promise<T>,
    invalidate: unknown[][] = [],
) {
    const session = useSession();
    const client = useQueryClient();
    return useMutation<T, Error, V>({
        mutationFn: (input) => run(session, input),
        onSettled: async () => {
            await Promise.all(
                invalidate.map((parts) =>
                    client.invalidateQueries({ queryKey: supportKey(session.env, ...parts) }),
                ),
            );
        },
    });
}

export function useInvalidateSupport() {
    const session = useSession();
    const client = useQueryClient();
    return (...parts: unknown[]) =>
        client.invalidateQueries({ queryKey: supportKey(session.env, ...parts) });
}

export const ticketPath = (id: string, part = "") => `/admin/support/tickets/${id}${part}`;

export function projectsOf(data: Project[]): Project[] {
    if (Array.isArray(data)) return data;
    const items = (data as { items?: unknown } | null)?.items;
    return Array.isArray(items) ? (items as Project[]) : [];
}
