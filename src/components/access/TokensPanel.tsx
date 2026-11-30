import { useState } from "react";
import { Check, Copy, KeyRound, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAdminMutation, usePagedQuery } from "@/lib/store-api";
import { useRequiredMe } from "@/lib/session";
import { KEY_FORBIDDEN, PERMISSIONS, Perm, has, permissionLabels } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Badge, DeleteButton, PermissionPicker, ErrorBanner, Field, Pager, Table, inputClass } from "@/components/store/shared";
import { ConfirmDialog } from "@/components/confirm-dialog";

interface TokenInfo {
    id: number;
    label: string;
    exempt_prefixes: string[];
    /** u64 flags as a decimal string. */
    permissions: string;
    created_at: string;
    revoked_at: string | null;
}

export function TokensPanel() {
    const tokens = usePagedQuery<TokenInfo>("/v1/tokens");
    const [creating, setCreating] = useState(false);
    const [revoking, setRevoking] = useState<TokenInfo | null>(null);
    const revoke = useAdminMutation<number>((id) => ({ method: "DELETE", path: `/v1/tokens/${id}` }));

    return (
        <section className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <p className="max-w-3xl text-sm text-muted-foreground">
                    Keys for external services, sent in the <code className="font-mono text-xs">X-Api-Token</code> header. They never act as a
                    player and can't manage roles or keys. To change one, revoke it and make another; revoking reaches every replica within a
                    minute.
                </p>
                <Button onClick={() => setCreating(true)}>
                    <Plus />
                    New token
                </Button>
            </div>

            <ErrorBanner error={tokens.error ?? revoke.error} />
            {tokens.isPending ? (
                <div className="flex flex-col gap-2">
                    {Array.from({ length: 4 }, (_, i) => (
                        <Skeleton key={i} className="h-11" />
                    ))}
                </div>
            ) : !tokens.data?.items.length && !tokens.error ? (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <KeyRound />
                        </EmptyMedia>
                        <EmptyTitle>No API tokens</EmptyTitle>
                        <EmptyDescription>Create one for a service that calls the API as itself.</EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <Table headers={["Label", "Permissions", "Exempt prefixes", "Created", "Status", ""]} empty={false}>
                    {tokens.data?.items.map((token) => (
                        <tr key={token.id}>
                            <td className="font-medium">{token.label}</td>
                            <td className="max-w-xs text-xs text-muted-foreground">
                                {permissionLabels(BigInt(token.permissions)).join(", ") || "None"}
                            </td>
                            <td className="font-mono text-xs text-muted-foreground">{token.exempt_prefixes.join(", ") || "None"}</td>
                            <td className="text-xs whitespace-nowrap text-muted-foreground">{new Date(token.created_at).toLocaleString()}</td>
                            <td>
                                {token.revoked_at ? (
                                    <Badge>Revoked {new Date(token.revoked_at).toLocaleDateString()}</Badge>
                                ) : (
                                    <Badge tone="green">Active</Badge>
                                )}
                            </td>
                            <td className="text-right">
                                {!token.revoked_at && (
                                    <DeleteButton label={`Revoke ${token.label}`} pending={revoke.isPending} onDelete={() => setRevoking(token)} />
                                )}
                            </td>
                        </tr>
                    ))}
                </Table>
            )}
            <Pager
                page={tokens.page}
                totalPages={tokens.data?.total_pages ?? 1}
                totalItems={tokens.data?.total_items}
                onChange={tokens.setPage}
            />

            {creating && <CreateToken onClose={() => setCreating(false)} />}
            <ConfirmDialog
                open={revoking !== null}
                onCancel={() => setRevoking(null)}
                title={`Revoke ${revoking?.label}?`}
                description="Services using it stop working within a minute. This can't be undone."
                action="Revoke"
                onConfirm={() => {
                    const target = revoking!;
                    setRevoking(null);
                    revoke.mutate(target.id, { onSuccess: () => toast.success(`Revoked ${target.label}`) });
                }}
            />
        </section>
    );
}

function CreateToken({ onClose }: { onClose: () => void }) {
    const me = useRequiredMe();
    const [label, setLabel] = useState("");
    const [prefixes, setPrefixes] = useState("");
    const [flags, setFlags] = useState(0n);
    const [secret, setSecret] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    const exempt = prefixes
        .split(",")
        .map((prefix) => prefix.trim())
        .filter(Boolean);
    // Only what a key may hold and you hold yourself; the backend checks both too.
    const grantable = PERMISSIONS.filter(
        (permission) =>
            (Perm[permission.key] & KEY_FORBIDDEN) === 0n &&
            permission.key !== "EQUIP_ANY_COSMETIC" &&
            has(me.permissions, Perm[permission.key]),
    );
    const create = useAdminMutation<void>(() => ({
        method: "POST",
        path: "/v1/tokens",
        body: { label: label.trim(), exempt_prefixes: exempt, permissions: flags.toString() },
    }));
    const badPrefix = !exempt.every((prefix) => prefix.startsWith("/"));
    const problem = !label.trim()
        ? "Give it a label."
        : badPrefix
          ? "Every prefix starts with /."
          : !exempt.length && flags === 0n
            ? "Pick a permission or an exempt prefix."
            : null;

    return (
        // Once the secret is showing, only the explicit button closes, so it isn't lost by a stray click.
        <Dialog open onOpenChange={(open) => !open && !secret && onClose()}>
            <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-2xl" showCloseButton={!secret}>
                {secret ? (
                    <>
                        <DialogHeader className="border-b p-4">
                            <DialogTitle>Token created</DialogTitle>
                            <DialogDescription>Copy it now. It won't be shown again.</DialogDescription>
                        </DialogHeader>
                        <div className="flex flex-col gap-3 p-4">
                            <Alert>
                                <KeyRound />
                                <AlertTitle>{label}</AlertTitle>
                                <AlertDescription>
                                    <code className="block font-mono text-xs break-all text-foreground select-all">{secret}</code>
                                </AlertDescription>
                            </Alert>
                        </div>
                        <DialogFooter className="border-t p-4">
                            <Button
                                variant="outline"
                                onClick={() => {
                                    void navigator.clipboard?.writeText(secret).then(() => {
                                        setCopied(true);
                                        toast.success("Copied the token");
                                    });
                                }}
                            >
                                {copied ? <Check /> : <Copy />}
                                {copied ? "Copied" : "Copy token"}
                            </Button>
                            <Button onClick={onClose}>Done</Button>
                        </DialogFooter>
                    </>
                ) : (
                    <form
                        className="flex min-h-0 flex-1 flex-col"
                        onSubmit={(event) => {
                            event.preventDefault();
                            create.mutate(undefined, { onSuccess: (created) => setSecret((created as { token: string }).token) });
                        }}
                    >
                        <DialogHeader className="border-b p-4">
                            <DialogTitle>New API token</DialogTitle>
                            <DialogDescription>The secret is shown once, after you create it.</DialogDescription>
                        </DialogHeader>
                        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
                            <Field label="Label" help="What it's for, so a stale one is recognisable.">
                                <input
                                    value={label}
                                    onChange={(event) => setLabel(event.target.value)}
                                    required
                                    autoFocus
                                    placeholder="render-service"
                                    className={inputClass}
                                />
                            </Field>
                            <Field
                                label="Rate-limit exempt prefixes"
                                help="Optional. Comma separated, each starting with /. A lone / exempts everything."
                            >
                                <input
                                    value={prefixes}
                                    onChange={(event) => setPrefixes(event.target.value)}
                                    placeholder="/v1/analytics/"
                                    aria-invalid={badPrefix || undefined}
                                    className={`${inputClass} font-mono`}
                                />
                            </Field>
                            <PermissionPicker flags={flags} onChange={setFlags} options={grantable} />
                            <ErrorBanner error={create.error} />
                        </div>
                        <DialogFooter className="items-center border-t p-4 sm:justify-between">
                            <p className="text-sm text-muted-foreground">{problem}</p>
                            <div className="flex gap-2">
                                <Button type="button" variant="outline" onClick={onClose}>
                                    Cancel
                                </Button>
                                <Button type="submit" disabled={!!problem || create.isPending}>
                                    {create.isPending ? "Creating…" : "Create token"}
                                </Button>
                            </div>
                        </DialogFooter>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}
