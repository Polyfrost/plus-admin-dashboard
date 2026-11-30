import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Check, Copy, ExternalLink, Link2, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, useSession } from "@/lib/session";
import type { Paged } from "@/lib/store-api";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DeleteButton, ErrorBanner, Field, Pager, Table, inputClass } from "@/components/store/shared";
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
                            <td className="text-right">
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
