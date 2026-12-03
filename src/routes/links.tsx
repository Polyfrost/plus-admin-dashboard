import { ChartMarkersFor } from "@/components/analytics/notes";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChartLine, Check, Copy, ExternalLink, Link2, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, useRequiredMe, useSession } from "@/lib/session";
import type { Paged } from "@/lib/store-api";
import { Perm, has } from "@/lib/permissions";
import { LINK_CLICKS_SINCE, analyticsGet, formatDayLabel, formatMinor, formatNumber, shiftDay, utcToday, type LinksResponse } from "@/lib/analytics";
import { DAY_PERIODS } from "@/lib/analytics-range";
import { ChartCard, ColumnChart, LineChart, SERIES_COLORS, StatTile } from "@/components/viz";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FilterSelect } from "@/components/store/kit";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DeleteButton, ErrorBanner, Field, IconAction, Pager, Table, inputClass } from "@/components/store/shared";
import { ConfirmDialog } from "@/components/confirm-dialog";

export const Route = createFileRoute("/links")({
    component: Links,
});

interface TrackedLink {
    slug: string;
    target_url: string;
    clicks: number;
    created_at: string;
    referral: string | null;
}


function api(env: string, path: string, init: RequestInit = {}): Promise<Response> {
    return apiFetch({ env }, path, {
        ...init,
        headers: { "Content-Type": "application/json", ...init.headers },
    });
}

/**
 * The branded share link a visitor should be given for a slug. Always the
 * production website origin: that is what forwards to the backend redirector,
 * regardless of which backend environment is selected for management here.
 */
function shareUrl(slug: string): string {
    return `https://polyfrost.org/go/${encodeURIComponent(slug)}`;
}

function CopyButton({ value }: { value: string }) {
    const [copied, setCopied] = useState(false);
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                        void navigator.clipboard?.writeText(value);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1200);
                    }}
                    aria-label={`Copy ${value}`}
                >
                    {copied ? <Check /> : <Copy />}
                    {copied ? "Copied" : "Copy"}
                </Button>
            </TooltipTrigger>
            <TooltipContent>{value}</TooltipContent>
        </Tooltip>
    );
}

function Links() {
    const { env } = useSession();
    const canViewAnalytics = has(useRequiredMe().permissions, Perm.VIEW_ANALYTICS);
    const [performanceOf, setPerformanceOf] = useState<string | null>(null);
    const [page, setPage] = useState(1);
    const [creating, setCreating] = useState(false);
    const [deleting, setDeleting] = useState<string | null>(null);

    const { data, isPending, isFetching, error, refetch } = useQuery<Paged<TrackedLink>>({
        queryKey: ["links", env, page],
        queryFn: async () => {
            const res = await api(env, `/links?page=${page}&nb=50`);
            if (!res.ok) {
                const text = await res.text();
                throw new Error(`${res.status} ${text}`.trim());
            }
            return res.json();
        },
        // The app disables queries by default; this list is small.
        enabled: true,
    });

    const deleteMutation = useMutation({
        mutationFn: async (slugToDelete: string) => {
            const res = await api(env, `/links/${encodeURIComponent(slugToDelete)}`, { method: "DELETE" });
            if (!res.ok && res.status !== 404) {
                const text = await res.text();
                throw new Error(`${res.status} ${text}`.trim());
            }
        },
        onSuccess: (_, slug) => {
            toast.success(`Deleted ${slug}`);
            void refetch();
        },
    });

    const links = data?.items ?? [];

    return (
        <Page>
            <PageHeader
                title="Share links"
                description={
                    <>
                        Branded links resolve at <code className="font-mono text-xs">polyfrost.org/go/&lt;slug&gt;</code> and count unique
                        visits.
                    </>
                }
                actions={
                    <>
                        <Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>
                            <RefreshCw className={isFetching ? "animate-spin" : undefined} />
                            Refresh
                        </Button>
                        <Button onClick={() => setCreating(true)}>
                            <Plus />
                            New link
                        </Button>
                    </>
                }
            />

            <ErrorBanner error={error ?? deleteMutation.error} />

            {isPending ? (
                <div className="flex flex-col gap-2" role="status" aria-label="Loading links">
                    {Array.from({ length: 5 }, (_, i) => (
                        <Skeleton key={i} className="h-11" />
                    ))}
                </div>
            ) : !links.length && !error ? (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <Link2 />
                        </EmptyMedia>
                        <EmptyTitle>No share links yet</EmptyTitle>
                        <EmptyDescription>Make one to track visits to a page, optionally for a creator code.</EmptyDescription>
                    </EmptyHeader>
                    <Button onClick={() => setCreating(true)}>
                        <Plus />
                        New link
                    </Button>
                </Empty>
            ) : (
                <Table headers={["Slug", "Share link", "Target", "Creator code", "Unique visits", ""]} empty={false}>
                    {links.map((link) => (
                        <tr key={link.slug}>
                            <td className="font-mono font-medium">{link.slug}</td>
                            <td>
                                <CopyButton value={shareUrl(link.slug)} />
                            </td>
                            <td className="max-w-xs truncate">
                                <a
                                    href={link.target_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
                                >
                                    <ExternalLink className="size-3.5 shrink-0" />
                                    {link.target_url}
                                </a>
                            </td>
                            <td className="font-mono text-muted-foreground">{link.referral ?? "None"}</td>
                            <td className="text-right font-medium tabular-nums">{link.clicks.toLocaleString()}</td>
                            <td className="text-right whitespace-nowrap">
                                {canViewAnalytics && (
                                    <IconAction label={`Performance of ${link.slug}`} onClick={() => setPerformanceOf(link.slug)}>
                                        <ChartLine />
                                    </IconAction>
                                )}
                                <DeleteButton
                                    label={`Delete ${link.slug}`}
                                    pending={deleteMutation.isPending}
                                    onDelete={() => setDeleting(link.slug)}
                                />
                            </td>
                        </tr>
                    ))}
                </Table>
            )}
            <Pager page={page} totalPages={data?.total_pages ?? 1} totalItems={data?.total_items} onChange={setPage} />

            {performanceOf && <LinkPerformanceSheet env={env} slug={performanceOf} onClose={() => setPerformanceOf(null)} />}

            {creating && (
                <CreateLink
                    env={env}
                    onClose={() => setCreating(false)}
                    onCreated={() => {
                        setCreating(false);
                        void refetch();
                    }}
                />
            )}
            <ConfirmDialog
                open={deleting !== null}
                onCancel={() => setDeleting(null)}
                title={`Delete ${deleting}?`}
                description="Its visit history is erased and the share link stops working."
                action="Delete link"
                onConfirm={() => {
                    deleteMutation.mutate(deleting!);
                    setDeleting(null);
                }}
            />
        </Page>
    );
}

function CreateLink({ env, onClose, onCreated }: { env: string; onClose: () => void; onCreated: () => void }) {
    const [slug, setSlug] = useState("");
    const [targetUrl, setTargetUrl] = useState("");
    const [referral, setReferral] = useState("");

    const create = useMutation({
        mutationFn: async () => {
            const res = await api(env, "/links", {
                method: "POST",
                body: JSON.stringify({
                    slug: slug.trim(),
                    target_url: targetUrl.trim(),
                    referral: referral.trim() || null,
                }),
            });
            if (!res.ok) {
                const text = await res.text();
                throw new Error(`${res.status} ${text}`.trim());
            }
            return res.json() as Promise<TrackedLink>;
        },
        onSuccess: (link) => {
            toast.success(`Created ${shareUrl(link.slug)}`);
            onCreated();
        },
    });

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-lg">
                <form
                    className="flex flex-col gap-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        create.mutate();
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>New share link</DialogTitle>
                        <DialogDescription>Visitors to polyfrost.org/go/{slug.trim() || "<slug>"} go to the target.</DialogDescription>
                    </DialogHeader>
                    <Field label="Slug" help="Lowercase letters, digits, - and _.">
                        <input
                            value={slug}
                            onChange={(e) => setSlug(e.target.value)}
                            pattern="[a-z0-9_\-]+"
                            required
                            autoFocus
                            placeholder="oneclient"
                            className={`${inputClass} font-mono`}
                        />
                    </Field>
                    <Field label="Target URL">
                        <input
                            value={targetUrl}
                            onChange={(e) => setTargetUrl(e.target.value)}
                            type="url"
                            required
                            placeholder="https://polyfrost.org/projects/oneclient"
                            className={inputClass}
                        />
                    </Field>
                    <Field label="Creator code" help="Optional. Adds ref=CODE to the target and counts clicks for the code (Store → Referrals).">
                        <input
                            value={referral}
                            onChange={(e) => setReferral(e.target.value.toUpperCase())}
                            className={`${inputClass} font-mono`}
                        />
                    </Field>
                    <ErrorBanner error={create.error} />
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={create.isPending}>
                            {create.isPending ? "Creating…" : "Create link"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function LinkPerformanceSheet({ env, slug, onClose }: { env: string; slug: string; onClose: () => void }) {
    const [period, setPeriod] = useState<(typeof DAY_PERIODS)[number]["value"]>("30");
    const end = utcToday();
    const start = shiftDay(end, 1 - Number(period));
    const { data, error, isPending } = useQuery({
        queryKey: ["analytics", "/links", env, slug, start, end],
        queryFn: () => analyticsGet<LinksResponse>(env, "/links", { start, end, slug }),
        enabled: true,
    });
    const link = data?.links[0];
    const days = link?.days ?? [];
    const labels = days.map((day) => formatDayLabel(day.day));
    const hasCode = link?.code_orders != null;
    const hasRevenue = link?.code_revenue_minor != null;

    return (
        <Sheet open onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-2xl">
                <SheetHeader className="border-b pr-12">
                    <SheetTitle className="font-mono">{slug}</SheetTitle>
                    <SheetDescription>
                        Traffic per UTC day{link?.referral_code ? `, and orders with the code ${link.referral_code}` : ""}.
                    </SheetDescription>
                </SheetHeader>
                <div className="flex flex-col gap-4 p-4">
                    <FilterSelect label="Period" value={period} onChange={(next) => next && setPeriod(next)} options={DAY_PERIODS} />
                    <ErrorBanner error={error} />
                    {isPending ? (
                        <Skeleton className="h-64" />
                    ) : (
                        link && (
                            <ChartMarkersFor start={days[0]?.day} end={days.at(-1)?.day}>
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                    <StatTile label="Clicks" value={formatNumber(link.clicks)} />
                                    <StatTile label="New visitors" value={formatNumber(link.new_visitors)} sub={`${formatNumber(link.unique_visitors)} ever`} />
                                    {hasCode && <StatTile label="Code orders" value={formatNumber(link.code_orders!)} />}
                                    {hasRevenue && <StatTile label="Code revenue" value={formatMinor(link.code_revenue_minor!)} />}
                                </div>
                                <ChartCard
                                    title="Traffic"
                                    subtitle={
                                        start < LINK_CLICKS_SINCE
                                            ? `Clicks are counted per day from ${formatDayLabel(LINK_CLICKS_SINCE)}; earlier days are unknown, so they're left blank.`
                                            : undefined
                                    }
                                    table={{
                                        columns: ["Day", "Clicks", "New visitors", ...(hasCode ? ["Code orders"] : []), ...(hasRevenue ? ["Code revenue"] : [])],
                                        rows: days.map((day) => [
                                            day.day,
                                            day.day < LINK_CLICKS_SINCE ? "—" : formatNumber(day.clicks),
                                            formatNumber(day.new_visitors),
                                            ...(hasCode ? [formatNumber(day.code_orders ?? 0)] : []),
                                            ...(hasRevenue ? [formatMinor(day.code_revenue_minor ?? 0)] : []),
                                        ]),
                                    }}
                                >
                                    <LineChart
                                        labels={labels}
                                        x={days.map((day) => day.day)}
                                        series={[
                                            {
                                                key: "clicks",
                                                name: "Clicks",
                                                color: SERIES_COLORS[0],
                                                values: days.map((day) => (day.day < LINK_CLICKS_SINCE ? null : day.clicks)),
                                            },
                                            {
                                                key: "new",
                                                name: "New visitors",
                                                color: SERIES_COLORS[1],
                                                values: days.map((day) => day.new_visitors),
                                            },
                                        ]}
                                    />
                                </ChartCard>
                                {hasCode && (
                                    <ChartCard
                                        title="Orders with the code"
                                        subtitle="Every order that used the code, wherever the buyer found it, so links sharing a code show the same orders."
                                    >
                                        <ColumnChart
                                            labels={labels}
                                            x={days.map((day) => day.day)}
                                            series={[
                                                {
                                                    key: "orders",
                                                    name: "Orders",
                                                    color: SERIES_COLORS[2],
                                                    values: days.map((day) => day.code_orders ?? 0),
                                                },
                                            ]}
                                        />
                                    </ChartCard>
                                )}
                            </ChartMarkersFor>
                        )
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
