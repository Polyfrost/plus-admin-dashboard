import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import {
    SUBSCRIPTION_STATUSES,
    planInterval,
    subscriptionState,
    subscriptionsPath,
    useAdminMutation,
    useAdminQuery,
    bundlePlans,
    useCatalog,
    type Subscription,
    type SubscriptionsResponse,
} from "@/lib/store-api";
import { adminPlayerPath, usePlayerResource } from "@/lib/players-api";
import { useRequiredMe } from "@/lib/session";
import { Perm, has, hasAny } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CountFailed, Counting, useImpact } from "@/components/impact";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge, ErrorBanner, Field, OptionSelect, Pager, PlayerLink, Table, fromLocalInput, inputClass, toLocalInput } from "./shared";
import {
    EmptyList,
    FilterSelect,
    FormDialog,
    ListSkeleton,
    SearchBox,
    Toolbar,
    errorMessage,
    friendlyError,
    useStoreSearch,
} from "./kit";

const PAGE_SIZE = 50;

const formatDay = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";

function SubscriptionBadge({ subscription }: { subscription: Subscription }) {
    const state = subscriptionState(subscription);
    return <Badge tone={state.tone}>{state.label}</Badge>;
}

/** Renews on, or ends on, whichever applies. */
function NextDate({ subscription }: { subscription: Subscription }) {
    if (subscription.renews_at) return <>Renews {formatDay(subscription.renews_at)}</>;
    if (subscription.ends_at) return <>Ends {formatDay(subscription.ends_at)}</>;
    return <span className="text-muted-foreground">—</span>;
}

function Period({ subscription }: { subscription: Subscription }) {
    if (!subscription.current_period_start && !subscription.current_period_end) {
        return <span className="text-muted-foreground">—</span>;
    }
    return (
        <>
            {formatDay(subscription.current_period_start)} – {formatDay(subscription.current_period_end)}
            <div className="text-xs text-muted-foreground">Cycle {subscription.billing_cycle_sequence}</div>
        </>
    );
}

function Canceled({ subscription }: { subscription: Subscription }) {
    if (!subscription.canceled_at && !subscription.cancel_reason) return <span className="text-muted-foreground">—</span>;
    return (
        <>
            {formatDay(subscription.canceled_at)}
            {subscription.cancel_reason && (
                <div className="max-w-48 truncate text-xs text-muted-foreground" title={subscription.cancel_reason}>
                    {subscription.cancel_reason}
                </div>
            )}
        </>
    );
}

/** PayNow's id, or that staff granted it. */
function ProviderId({ subscription }: { subscription: Subscription }) {
    return (
        <div className="font-mono text-xs text-muted-foreground" title="PayNow subscription id">
            {subscription.provider_subscription_id ?? <span className="font-sans">Granted by staff</span>}
        </div>
    );
}

const canCancelSubscriptions = (permissions: bigint) => hasAny(permissions, Perm.MANAGE_STORE | Perm.MANAGE_PLAYERS);

type When = "end" | "now";

/** Cancels at PayNow after asking when. Never takes back what was paid for; a staff grant ended now is taken back. */
function CancelSubscription({ subscription, label }: { subscription: Subscription; label: string }) {
    const queryClient = useQueryClient();
    const [open, setOpen] = useState(false);
    const [when, setWhen] = useState<When>("end");
    const cancel = useAdminMutation<When>((at) => ({
        method: "POST",
        path: `/v1/admin/subscriptions/${subscription.id}/cancel`,
        body: { at_period_end: at === "end" },
    }));
    const impact = useImpact(
        "adminCancelSubscription",
        [subscription.id, when],
        () => ({ id: subscription.id, body: { at_period_end: when === "end" } }),
        open,
    );
    const plan = impact.text("plan");
    const renews = impact.text("renews_at");
    if (subscription.status === "canceled") return null;

    const ending = subscription.cancel_at_period_end || !subscription.renews;
    const staff = subscription.provider_subscription_id === null;
    return (
        <>
            <Button
                variant="outline"
                size="sm"
                disabled={cancel.isPending}
                onClick={() => {
                    setWhen(ending ? "now" : "end");
                    setOpen(true);
                }}
            >
                {cancel.isPending ? "Canceling…" : "Cancel…"}
            </Button>
            <ConfirmDialog
                open={open}
                onCancel={() => setOpen(false)}
                title={`Cancel ${label}?`}
                description={when === "end" ? "It won't renew." : "It ends now."}
                cancelLabel="Keep it"
                pending={impact.counting || impact.failed}
                action={when === "end" ? "Cancel at period end" : "Cancel now"}
                onConfirm={() => {
                    setOpen(false);
                    cancel.mutate(when, {
                        onSuccess: () => toast.success(when === "end" ? "Won't renew" : "Canceled"),
                        onError: (error) => toast.error(`Couldn't cancel: ${errorMessage(error)}`),
                        onSettled: () => void queryClient.invalidateQueries({ queryKey: ["players"] }),
                    });
                }}
            >
                {impact.failed && <CountFailed label="Couldn't check the plan." onRetry={impact.retry} />}
                {impact.counting ? (
                    <Counting label="Checking the plan…" />
                ) : (
                    plan && (
                        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">
                            <dt className="text-muted-foreground">Plan</dt>
                            <dd className="break-words">{plan}</dd>
                            {renews && (
                                <>
                                    <dt className="text-muted-foreground">Renews</dt>
                                    <dd>{new Date(renews).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</dd>
                                </>
                            )}
                        </dl>
                    )
                )}
                <p className="text-xs text-muted-foreground">
                    {staff
                        ? "Staff granted this, so canceling now takes back the plan's cosmetics it gave."
                        : "Either way the player keeps what they already paid for: access lapses on its own when the paid period ends. Refund the order to take it back sooner."}
                </p>
                <OptionSelect<When>
                    aria-label="When to cancel"
                    value={when}
                    onChange={setWhen}
                    options={[
                        {
                            value: "end",
                            label: "At period end: no more renewals",
                            disabled: ending,
                        },
                        { value: "now", label: staff ? "Now: ends it and takes its cosmetics back" : "Now: ends the subscription at PayNow" },
                    ]}
                />
            </ConfirmDialog>
        </>
    );
}

type Filters = Partial<Record<"player" | "status" | "plan", string>>;

export function SubscriptionsPanel() {
    const [search, set] = useStoreSearch();
    const filters: Filters = search;
    const [page, setPage] = useState(1);
    const [player, setPlayer] = useState(filters.player ?? "");
    const { permissions } = useRequiredMe();
    const canCancel = canCancelSubscriptions(permissions);

    const apply = (patch: Filters) => {
        setPage(1);
        set(patch);
    };
    const subscriptions = useAdminQuery<SubscriptionsResponse>(subscriptionsPath(filters, page, PAGE_SIZE), true, true);
    const filtered = Boolean(filters.player || filters.status || filters.plan);

    const catalog = useCatalog();
    const bundles = catalog.data?.bundles ?? [];
    const plans = bundlePlans(bundles);
    const planOptions = new Map<string, string>();
    for (const bundle of bundles) {
        const months = plans.get(bundle.id);
        if (plans.size && !months) continue;
        planOptions.set(String(bundle.id), months ? `${bundle.name} · ${planInterval(months).toLowerCase()}` : bundle.name);
    }
    for (const sub of subscriptions.data?.subscriptions ?? []) {
        if (sub.bundle_id != null && !planOptions.has(String(sub.bundle_id))) {
            planOptions.set(String(sub.bundle_id), sub.bundle_name ?? `Bundle #${sub.bundle_id}`);
        }
    }
    if (filters.plan && !planOptions.has(filters.plan)) planOptions.set(filters.plan, `Bundle #${filters.plan}`);

    const error = subscriptions.error;

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <form
                    className="contents"
                    onSubmit={(event) => {
                        event.preventDefault();
                        apply({ player: player.trim() || undefined });
                    }}
                >
                    <SearchBox
                        value={player}
                        onChange={(next) => {
                            setPlayer(next);
                            if (!next && filters.player) apply({ player: undefined });
                        }}
                        placeholder="Player UUID or name, then Enter"
                    />
                </form>
                <FilterSelect
                    label="Status"
                    value={filters.status}
                    onChange={(next) => apply({ status: next })}
                    options={SUBSCRIPTION_STATUSES}
                    all="Any status"
                />
                <FilterSelect
                    label="Plan"
                    value={filters.plan}
                    onChange={(next) => apply({ plan: next })}
                    options={[...planOptions].map(([value, label]) => ({ value, label }))}
                    all="Any plan"
                />
            </Toolbar>
            <p className="text-sm text-muted-foreground">
                Subscriptions as PayNow last reported them. Each paid cycle grants the plan's cosmetics until that period ends, so
                canceling never removes access early.
            </p>

            <ErrorBanner error={friendlyError(error, "subscriptions")} />
            {subscriptions.isPending ? (
                <ListSkeleton rows={8} />
            ) : error ? null : !subscriptions.data?.subscriptions.length ? (
                <EmptyList
                    filtered={filtered}
                    noun="subscriptions"
                    onReset={() => {
                        setPlayer("");
                        apply({ player: undefined, status: undefined, plan: undefined });
                    }}
                />
            ) : (
                <Table
                    headers={["Player", "Plan", "Status", "Current period", "Next", "Canceled", ...(canCancel ? [""] : [])]}
                    empty={false}
                >
                    {subscriptions.data.subscriptions.map((sub) => (
                        <tr key={sub.id}>
                            <td>
                                <PlayerLink player={sub.player} />
                                <div className="text-xs text-muted-foreground">#{sub.id}</div>
                            </td>
                            <td>
                                {sub.bundle_name ?? <span className="text-muted-foreground">Deleted plan</span>}
                                <ProviderId subscription={sub} />
                            </td>
                            <td>
                                <SubscriptionBadge subscription={sub} />
                            </td>
                            <td className="tabular-nums">
                                <Period subscription={sub} />
                            </td>
                            <td>
                                <NextDate subscription={sub} />
                            </td>
                            <td>
                                <Canceled subscription={sub} />
                            </td>
                            {canCancel && (
                                <td className="text-right">
                                    <CancelSubscription
                                        subscription={sub}
                                        label={`${sub.player?.username ?? "this player"}'s ${sub.bundle_name ?? "subscription"}`}
                                    />
                                </td>
                            )}
                        </tr>
                    ))}
                </Table>
            )}

            <Pager
                page={page}
                totalPages={subscriptions.data?.total_pages ?? 1}
                totalItems={subscriptions.data?.total_items}
                onChange={setPage}
            />
        </div>
    );
}

export function PlayerSubscriptionsTab({ uuid }: { uuid: string }) {
    const subscriptions = usePlayerResource<Subscription[]>(uuid, "subscriptions");
    const { permissions } = useRequiredMe();
    const canCancel = canCancelSubscriptions(permissions);
    const canGive = has(permissions, Perm.MANAGE_PLAYERS);
    const [giving, setGiving] = useState(false);

    if (subscriptions.isPending) return <Skeleton className="h-40" />;
    if (!subscriptions.data) return <ErrorBanner error={friendlyError(subscriptions.error, "subscriptions")} />;

    return (
        <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
                As PayNow last reported them. Each paid cycle grants the plan until its period ends; canceling never removes access
                early. One staff granted runs a single period, never bills, and loses its access if canceled now.
            </p>
            {canGive && (
                <div>
                    <Button size="sm" variant="outline" onClick={() => setGiving(true)}>
                        <Plus />
                        Give subscription
                    </Button>
                </div>
            )}
            {giving && <GiveSubscription uuid={uuid} onClose={() => setGiving(false)} />}
            <Table
                headers={["Plan", "Status", "Current period", "Next", "Canceled", ...(canCancel ? [""] : [])]}
                empty={subscriptions.data.length === 0}
                emptyText="No subscriptions."
            >
                {subscriptions.data.map((sub) => (
                    <tr key={sub.id}>
                        <td>
                            {sub.bundle_name ?? <span className="text-muted-foreground">Deleted plan</span>}
                            <ProviderId subscription={sub} />
                        </td>
                        <td>
                            <SubscriptionBadge subscription={sub} />
                        </td>
                        <td className="tabular-nums">
                            <Period subscription={sub} />
                        </td>
                        <td>
                            <NextDate subscription={sub} />
                        </td>
                        <td>
                            <Canceled subscription={sub} />
                        </td>
                        {canCancel && (
                            <td className="text-right">
                                <CancelSubscription subscription={sub} label={sub.bundle_name ?? "this subscription"} />
                            </td>
                        )}
                    </tr>
                ))}
            </Table>
        </div>
    );
}

/** Grants one period of a plan without PayNow. */
function GiveSubscription({ uuid, onClose }: { uuid: string; onClose: () => void }) {
    const catalog = useCatalog();
    const bundles = catalog.data?.bundles ?? [];
    const plans = bundlePlans(bundles);
    const [plan, setPlan] = useState("");
    const [start, setStart] = useState(() => toLocalInput(new Date().toISOString()));
    const give = useAdminMutation<void>(
        () => ({
            method: "POST",
            path: adminPlayerPath(uuid, "subscriptions"),
            body: { bundle_id: Number(plan), starts_at: fromLocalInput(start) },
        }),
        ["players"],
    );
    const options = bundles.flatMap((bundle) => {
        const months = plans.get(bundle.id);
        return months ? [{ value: String(bundle.id), label: `${bundle.name} · ${planInterval(months).toLowerCase()}` }] : [];
    });

    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title="Give a subscription"
            description="One period of the plan from the start, granting its cosmetics until it ends. Not billed or sent to PayNow, and it never renews."
            submitLabel="Give"
            pending={give.isPending}
            disabled={!plan}
            error={give.error ?? catalog.error}
            onSubmit={() =>
                give.mutate(undefined, {
                    onSuccess: () => {
                        toast.success("Subscription given");
                        onClose();
                    },
                })
            }
        >
            <Field label="Plan">
                <OptionSelect aria-label="Plan" value={plan} onChange={setPlan} options={options} placeholder="Choose a plan" />
            </Field>
            <Field label="Starts" help="Now or earlier; the period must not be over yet.">
                <input type="datetime-local" value={start} onChange={(event) => setStart(event.target.value)} className={inputClass} />
            </Field>
        </FormDialog>
    );
}
