import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import { analyticsGet, type EventDetail } from "@/lib/analytics";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ErrorBanner } from "@/components/store/shared";
import { EventDetailView } from "@/components/analytics/events-section";
import { ChartMarkersFor } from "@/components/analytics/notes";
import type { EventView } from "./types";

/** One event's participation, claims, grants and retention. Needs View analytics. */
export function EventAnalyticsSheet({ event, onClose }: { event: EventView; onClose: () => void }) {
    const { env } = useSession();
    const { data, error, isPending } = useQuery({
        queryKey: ["analytics", "/reward-events", env, event.id],
        queryFn: () => analyticsGet<EventDetail>(env, `/reward-events/${event.id}`),
        enabled: true,
    });

    return (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-2xl">
                <SheetHeader className="border-b pr-12">
                    <SheetTitle>{event.name}</SheetTitle>
                    <SheetDescription>
                        Active means playtime on a UTC day the event touches. The full breakdown is on the Analytics page.
                    </SheetDescription>
                </SheetHeader>
                <div className="flex flex-col gap-4 p-4">
                    <ErrorBanner error={error} />
                    {isPending ? (
                        <Skeleton className="h-64" />
                    ) : (
                        data && (
                            <ChartMarkersFor start={data.first_day} end={data.last_day}>
                                <EventDetailView event={data} dimmed={false} />
                            </ChartMarkersFor>
                        )
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
