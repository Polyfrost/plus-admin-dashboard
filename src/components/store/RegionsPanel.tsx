import { useState } from "react";
import { Info, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { formatMinor, useAdminMutation, useAdminQuery } from "@/lib/store-api";
import { bpToPercent, formatMultiplier, percentToBp, type PricingRegion } from "@/lib/pricing";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ErrorBanner, Table } from "./shared";
import { EmptyList, ListSkeleton, Toolbar, errorMessage, formatDate, friendlyError } from "./kit";

const REGIONS_PATH = "/v1/admin/pricing/regions";

export function RegionsPanel() {
    const regions = useAdminQuery<PricingRegion[]>(REGIONS_PATH);
    const sync = useAdminMutation<void>(() => ({ method: "POST", path: `${REGIONS_PATH}/sync` }));

    const runSync = () =>
        sync.mutate(undefined, {
            onSuccess: (data) => toast.success(`Synced ${(data as PricingRegion[]).length} regions from PayNow`),
            onError: (error) => toast.error(`Couldn't sync from PayNow: ${errorMessage(error)}`),
        });
    const syncButton = (
        <Button variant="outline" onClick={runSync} disabled={sync.isPending}>
            <RefreshCw className={sync.isPending ? "animate-spin" : undefined} />
            {sync.isPending ? "Syncing…" : "Sync from PayNow"}
        </Button>
    );

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <p className="mr-auto max-w-3xl text-sm text-muted-foreground">
                    Buyers in an enabled region pay the base USD price times its multiplier, unless a product sets its own price
                    there. PayNow decides which countries are in each region; sync to pull its latest list.
                </p>
                {syncButton}
            </Toolbar>
            <Alert>
                <Info />
                <AlertDescription>
                    New regions arrive disabled at 1×. Changing a multiplier or switching a region applies to the store at once,
                    then re-pushes every product's price to PayNow in the background, which can take a minute.
                </AlertDescription>
            </Alert>

            <ErrorBanner error={friendlyError(regions.error, "pricing regions")} />
            {regions.isPending ? (
                <ListSkeleton rows={6} />
            ) : regions.error ? null : !regions.data?.length ? (
                <EmptyList filtered={false} noun="pricing regions" action={syncButton} />
            ) : (
                <Table headers={["Region", "Countries", "Multiplier", "Enabled", "$9.99 becomes", "Updated"]} empty={false}>
                    {regions.data.map((region) => (
                        <RegionRow key={region.id} region={region} />
                    ))}
                </Table>
            )}
        </div>
    );
}

function RegionRow({ region }: { region: PricingRegion }) {
    const update = useAdminMutation<{ multiplier_bp?: number; enabled?: boolean }>((body) => ({
        method: "PATCH",
        path: `${REGIONS_PATH}/${encodeURIComponent(region.id)}`,
        body,
    }));
    const save = (body: { multiplier_bp?: number; enabled?: boolean }, done: string) =>
        update.mutate(body, {
            onSuccess: () => toast.success(done),
            onError: (error) => toast.error(`Couldn't update ${region.name}: ${errorMessage(error)}`),
        });

    return (
        <tr>
            <td>
                <span className="font-medium">{region.name}</span>
                <div className="font-mono text-xs text-muted-foreground">{region.id}</div>
            </td>
            <td>
                <Countries countries={region.countries} />
            </td>
            <td>
                <MultiplierForm
                    // Remount on refetch so the box shows what was saved.
                    key={region.multiplier_bp}
                    bp={region.multiplier_bp}
                    pending={update.isPending}
                    onSave={(bp) => save({ multiplier_bp: bp }, `${region.name} is now ${formatMultiplier(bp)}`)}
                />
            </td>
            <td>
                <Switch
                    checked={region.enabled}
                    disabled={update.isPending}
                    onCheckedChange={(enabled) => save({ enabled }, `${region.name} ${enabled ? "enabled" : "disabled"}`)}
                    aria-label={`Use ${region.name}'s prices`}
                />
            </td>
            <td className="tabular-nums">
                <span className={cn(!region.enabled && "text-muted-foreground")}>
                    {formatMinor(region.example_price_minor, "USD")}
                </span>
                {!region.enabled && <div className="text-xs text-muted-foreground">$9.99 while off</div>}
            </td>
            <td className="text-muted-foreground">{formatDate(region.updated_at)}</td>
        </tr>
    );
}

function Countries({ countries }: { countries: string[] }) {
    if (!countries.length) return <span className="text-muted-foreground">None</span>;
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="-ml-2">
                    {countries.length} {countries.length === 1 ? "country" : "countries"}
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72">
                <p className="mb-2 text-xs text-muted-foreground">Set on PayNow; sync to refresh.</p>
                <p className="flex flex-wrap gap-1 font-mono text-xs">
                    {[...countries].sort().map((code) => (
                        <span key={code} className="rounded bg-muted px-1.5 py-0.5">
                            {code}
                        </span>
                    ))}
                </p>
            </PopoverContent>
        </Popover>
    );
}

/** A percentage of the base price; Enter saves, Escape puts it back. */
function MultiplierForm({ bp, pending, onSave }: { bp: number; pending: boolean; onSave: (bp: number) => void }) {
    const [text, setText] = useState(bpToPercent(bp));
    const parsed = percentToBp(text);
    const error = "error" in parsed ? parsed.error : undefined;
    const dirty = "value" in parsed ? parsed.value !== bp : text !== bpToPercent(bp);

    return (
        <form
            className="flex flex-col gap-1"
            onSubmit={(event) => {
                event.preventDefault();
                if ("value" in parsed && dirty) onSave(parsed.value);
            }}
        >
            <div className="flex items-center gap-2">
                <div className="relative w-28">
                    <Input
                        type="number"
                        inputMode="decimal"
                        min={0.01}
                        max={1000}
                        step="any"
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Escape") setText(bpToPercent(bp));
                        }}
                        aria-label="Multiplier, percent of the base price"
                        aria-invalid={!!error}
                        className="pr-7 tabular-nums"
                    />
                    <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground">
                        %
                    </span>
                </div>
                {dirty && (
                    <Button type="submit" size="sm" disabled={!!error || pending}>
                        {pending ? "Saving…" : "Save"}
                    </Button>
                )}
            </div>
            <span className={cn("text-xs tabular-nums", error ? "text-destructive" : "text-muted-foreground")}>
                {error ?? formatMultiplier("value" in parsed ? parsed.value : bp)}
            </span>
        </form>
    );
}
