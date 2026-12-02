import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { analyticsGet, type QueryParams } from "@/lib/analytics";

export interface QueryOptions {
    env: string;
    enabled: boolean;
    /** Bumped by the Load button so a refetch happens even on an identical range. */
    nonce: number;
    params?: QueryParams;
    refetchInterval?: number;
}

const queryKey = (path: string, env: string, params: QueryParams, nonce: number) =>
    ["analytics", path, env, params, nonce] as const;

export function useAnalyticsQuery<T>(path: string, options: QueryOptions) {
    const params = options.params ?? {};
    return useQuery<T>({
        queryKey: queryKey(path, options.env, params, options.nonce),
        queryFn: () =>
            analyticsGet<T>(options.env, path, params),
        enabled: options.enabled,
        refetchInterval: options.refetchInterval,
        // Hold the previous render while a new range loads — no skeleton flash.
        placeholderData: keepPreviousData,
    });
}

