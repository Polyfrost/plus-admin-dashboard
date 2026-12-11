import { useQuery } from "@tanstack/react-query";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { useSession } from "@/lib/session";
import { adminRequest } from "@/lib/store-api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export interface Impact {
    operation_id: string;
    prompt: string | null;
    counts: Record<string, unknown>;
}

export function useImpact(
    operationId: string,
    key: unknown,
    input: () => Promise<Record<string, unknown>> | Record<string, unknown>,
    enabled: boolean,
) {
    const session = useSession();
    const query = useQuery({
        queryKey: ["impact", session.env, operationId, key],
        queryFn: async () =>
            (await adminRequest(session, "POST", "/v1/admin/impact", { operation_id: operationId, input: await input() })) as Impact,
        enabled,
        staleTime: 0,
        gcTime: 0,
        retry: false,
        refetchOnWindowFocus: false,
    });
    const counts = query.data?.counts ?? {};
    return {
        counting: enabled && (query.isPending || query.isFetching),
        failed: enabled && query.isError && !query.isFetching,
        retry: () => void query.refetch(),
        counts,
        number: (name: string) => (typeof counts[name] === "number" ? (counts[name] as number) : undefined),
        text: (name: string) => (typeof counts[name] === "string" ? (counts[name] as string) : undefined),
        list: (name: string) => (Array.isArray(counts[name]) ? (counts[name] as unknown[]).filter((item): item is string => typeof item === "string") : undefined),
    };
}

export type ImpactResult = ReturnType<typeof useImpact>;

export function Counting({ label }: { label: string }) {
    return (
        <div className="flex flex-col gap-2.5" role="status">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle className="size-3.5 animate-spin" />
                {label}
            </div>
            <Skeleton className="h-3 w-[70%]" />
            <Skeleton className="h-3 w-[45%]" />
        </div>
    );
}

export function CountFailed({ label, onRetry }: { label: string; onRetry: () => void }) {
    return (
        <div className="flex items-center gap-2 text-sm text-destructive" role="alert">
            <span className="min-w-0 flex-1">{label}</span>
            <Button type="button" size="xs" variant="outline" className="shrink-0" onClick={onRetry}>
                <RefreshCw />
                Retry
            </Button>
        </div>
    );
}

export const formatCount = (value: number) => value.toLocaleString();

export const plural = (value: number, one: string, many: string) => `${formatCount(value)} ${value === 1 ? one : many}`;
