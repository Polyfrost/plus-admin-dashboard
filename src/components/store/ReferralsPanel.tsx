import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { formatMinor, useAdminMutation, useAdminQuery, usePagedQuery, type Paged } from "@/lib/store-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge, ErrorBanner, Field, Pager, Table, Toggle } from "./shared";
import {
    ConfirmDelete,
    EmptyList,
    FilterSelect,
    FormDialog,
    ListSkeleton,
    SearchBox,
    Toolbar,
    errorMessage,
    useStoreSearch,
} from "./kit";
import { plural } from "@/components/impact";

interface Referral {
    code: string;
    name: string;
    discount_id: number | null;
    enabled: boolean;
    created_at: string;
    orders: number;
    /** Null without View revenue. */
    revenue_minor: number | null;
    clicks: number;
}

interface Coupon {
    id: number;
    name: string;
    code: string | null;
}

const STATUSES = [
    { value: "active", label: "Active" },
    { value: "disabled", label: "Disabled" },
] as const;

export function ReferralsPanel() {
    // ponytail: the backend has no search, so filters apply to the loaded page of 100.
    const referrals = usePagedQuery<Referral>("/v1/admin/referrals", 100);
    // ponytail: only the newest 100 coupons of each source are offered and named here; add a coupon search if that runs out.
    // Event rewards make a coupon per claim, so they are left out.
    const manual = useAdminQuery<Paged<Coupon>>("/v1/admin/discounts?kind=coupon&source=manual&nb=100");
    const linked = useAdminQuery<Paged<Coupon>>("/v1/admin/discounts?kind=coupon&source=referral&nb=100");
    const coupons = [...(linked.data?.items ?? []), ...(manual.data?.items ?? [])];
    const [search, set] = useStoreSearch();
    // A code to edit, or `null` for a new one.
    const [editing, setEditing] = useState<Referral | null | undefined>();

    const remove = useAdminMutation<string>((code) => ({
        method: "DELETE",
        path: `/v1/admin/referrals/${encodeURIComponent(code)}`,
    }));

    const couponName = (id: number | null) => {
        if (id === null) return "—";
        const coupon = coupons.find((c) => c.id === id);
        return coupon ? `${coupon.name} (${coupon.code})` : `#${id}`;
    };

    const q = (search.q ?? "").trim().toLowerCase();
    const status = STATUSES.find((s) => s.value === search.status)?.value;
    const shown = (referrals.data?.items ?? []).filter(
        (referral) =>
            (!status || referral.enabled === (status === "active")) &&
            (!q || `${referral.code} ${referral.name}`.toLowerCase().includes(q)),
    );

    return (
        <div className="flex flex-col gap-4">
            <Toolbar>
                <SearchBox value={search.q ?? ""} onChange={(next) => set({ q: next || undefined })} placeholder="Search codes or owners" />
                <FilterSelect label="Status" value={status} onChange={(next) => set({ status: next })} options={STATUSES} all="Any status" />
                <Button className="ml-auto" onClick={() => setEditing(null)}>
                    <Plus />
                    New creator code
                </Button>
            </Toolbar>
            <p className="text-sm text-muted-foreground">
                Creator codes buyers pass to checkout. A linked coupon applies by itself whenever the code is used. Point a
                tracked link (Share links page) at a code to count its clicks here.
            </p>
            <ErrorBanner error={referrals.error} />
            {referrals.isPending ? (
                <ListSkeleton />
            ) : !shown.length ? (
                <EmptyList filtered={Boolean(q || status)} noun="creator codes" onReset={() => set({ q: undefined, status: undefined })} />
            ) : (
                <Table headers={["Code", "Owner", "Coupon", "Orders", "Revenue", "Clicks", "Status", ""]} empty={false}>
                    {shown.map((referral) => (
                        <tr key={referral.code}>
                            <td className="font-mono font-medium">{referral.code}</td>
                            <td>{referral.name}</td>
                            <td className="text-muted-foreground">{couponName(referral.discount_id)}</td>
                            <td className="tabular-nums">{referral.orders}</td>
                            <td className="tabular-nums">
                                {referral.revenue_minor === null ? "—" : formatMinor(referral.revenue_minor, "USD")}
                            </td>
                            <td className="tabular-nums">{referral.clicks}</td>
                            <td>
                                <Badge tone={referral.enabled ? "green" : "amber"}>{referral.enabled ? "Active" : "Disabled"}</Badge>
                            </td>
                            <td>
                                <div className="flex items-center justify-end gap-1">
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                variant="ghost"
                                                size="icon-sm"
                                                onClick={() => setEditing(referral)}
                                                aria-label={`Edit ${referral.code}`}
                                            >
                                                <Pencil />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent>Edit</TooltipContent>
                                    </Tooltip>
                                    <ConfirmDelete
                                        title={`Delete the code ${referral.code}?`}
                                        description="Its orders keep the code, but tracked links pointing at it are unlinked. Disabling it is usually better."
                                        pending={remove.isPending}
                                        impact={{
                                            operation: "deleteReferral",
                                            key: referral.code,
                                            input: () => ({ code: referral.code }),
                                            counting: "Counting its orders.",
                                            describe: (impact) => {
                                                const orders = impact.number("orders");
                                                if (orders === undefined) return undefined;
                                                return `It's on ${plural(orders, "order", "orders")}. ${orders === 1 ? "That order keeps" : "Those orders keep"} the code, but tracked links pointing at it are unlinked. Disabling it is usually better.`;
                                            },
                                        }}
                                        onConfirm={() =>
                                            remove.mutate(referral.code, {
                                                onSuccess: () => toast.success(`Deleted ${referral.code}`),
                                                onError: (error) => toast.error(errorMessage(error)),
                                            })
                                        }
                                    />
                                </div>
                            </td>
                        </tr>
                    ))}
                </Table>
            )}
            <Pager
                page={referrals.page}
                totalPages={referrals.data?.total_pages ?? 1}
                totalItems={referrals.data?.total_items}
                onChange={referrals.setPage}
            />
            {editing !== undefined && (
                <ReferralForm
                    initial={editing ?? undefined}
                    coupons={coupons}
                    onClose={() => setEditing(undefined)}
                />
            )}
        </div>
    );
}

const NONE = "none";

/** Creates a code, or edits `initial`. The code itself can't change. */
function ReferralForm({ initial, coupons, onClose }: { initial?: Referral; coupons: Coupon[]; onClose: () => void }) {
    const [code, setCode] = useState(initial?.code ?? "");
    const [name, setName] = useState(initial?.name ?? "");
    const [discount, setDiscount] = useState(initial?.discount_id == null ? "" : String(initial.discount_id));
    const [enabled, setEnabled] = useState(initial?.enabled ?? true);

    const save = useAdminMutation<void>(() => {
        const body = { name, discount_id: discount ? Number(discount) : null, enabled };
        return initial
            ? { method: "POST", path: `/v1/admin/referrals/${encodeURIComponent(initial.code)}`, body }
            : { method: "POST", path: "/v1/admin/referrals", body: { ...body, code } };
    });

    return (
        <FormDialog
            open
            onOpenChange={(next) => !next && onClose()}
            title={initial ? `Edit ${initial.code}` : "New creator code"}
            submitLabel={initial ? "Save code" : "Create code"}
            pending={save.isPending}
            disabled={!name.trim() || (!initial && !code.trim())}
            error={save.error}
            onSubmit={() =>
                save.mutate(undefined, {
                    onSuccess: () => {
                        toast.success(initial ? "Saved" : `Created ${code}`);
                        onClose();
                    },
                })
            }
        >
            {!initial && (
                <Field label="Code" help="A–Z, 0–9, - and _; stored upper case">
                    <Input
                        value={code}
                        onChange={(event) => setCode(event.target.value.toUpperCase())}
                        required
                        placeholder="LYNITH"
                        className="font-mono"
                    />
                </Field>
            )}
            <Field label="Owner">
                <Input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Creator name" />
            </Field>
            <Field label="Coupon" help="Applied automatically with the code">
                <Select value={discount || NONE} onValueChange={(next) => setDiscount(next === NONE ? "" : next)}>
                    <SelectTrigger className="w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={NONE}>None</SelectItem>
                        {coupons.map((coupon) => (
                            <SelectItem key={coupon.id} value={String(coupon.id)}>
                                {coupon.name} ({coupon.code})
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            <Toggle label="Active" checked={enabled} onChange={setEnabled} />
        </FormDialog>
    );
}
