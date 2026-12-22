import { useState } from "react";
import { Check, Copy, KeyRound, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAdminMutation, useAdminQuery, usePagedQuery } from "@/lib/store-api";
import { useRequiredMe, type Role } from "@/lib/session";
import { canGiveTokenRole } from "@/lib/players-api";
import { KEY_FORBIDDEN, PERMISSIONS, Perm, permissionLabels } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge, DeleteButton, ErrorBanner, Field, IconAction, OptionSelect, Pager, Table, inputClass } from "@/components/store/shared";
import { EmptyList, FilterSelect, FormDialog, ListSkeleton, SearchBox, Toolbar } from "@/components/store/kit";
import { useDebounced } from "@/components/gift-codes/api";
import { ConfirmDialog } from "@/components/confirm-dialog";

interface TokenInfo {
    id: number;
    label: string;
    exempt_prefixes: string[];
    role: Role | null;
    /** The u64 flags it can use from its role, as a decimal string. */
    permissions: string;
    created_at: string;
    revoked_at: string | null;
}

const STATUSES = [
    { value: "active", label: "Active" },
    { value: "revoked", label: "Revoked" },
] as const;

const PERMISSION_OPTIONS = PERMISSIONS.filter(({ key }) => (Perm[key] & KEY_FORBIDDEN) === 0n).map(({ key, label }) => ({
    value: Perm[key].toString(),
    label,
}));

interface TokenFilters {
    search?: string;
    status?: (typeof STATUSES)[number]["value"];
    permissions?: string;
}

function tokensPath({ search, status, permissions }: TokenFilters): string {
    const params = new URLSearchParams();
    if (search?.trim()) params.set("search", search.trim());
    if (status) params.set("status", status);
    if (permissions) params.set("permissions", permissions);
    return params.size ? `/v1/tokens?${params}` : "/v1/tokens";
}

export function TokensPanel() {
    const [filters, setFilters] = useState<TokenFilters>({});
    const search = useDebounced(filters.search, 300);
    const tokens = usePagedQuery<TokenInfo>(tokensPath({ ...filters, search }));
    const [creating, setCreating] = useState(false);
    const [revoking, setRevoking] = useState<TokenInfo | null>(null);
    const [changing, setChanging] = useState<TokenInfo | null>(null);
    const revoke = useAdminMutation<number>((id) => ({ method: "DELETE", path: `/v1/tokens/${id}` }));

    return (
        <section className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <p className="max-w-3xl text-sm text-muted-foreground">
                    Keys for external services, sent in the <code className="font-mono text-xs">X-Api-Token</code> header. They never act as a
                    player and can't manage roles or keys. A token gets its permissions and rank from its role. Changes reach every replica
                    within a minute.
                </p>
                <Button onClick={() => setCreating(true)}>
                    <Plus />
                    New token
                </Button>
            </div>

            <Toolbar>
                <SearchBox
                    value={filters.search ?? ""}
                    onChange={(next) => setFilters({ ...filters, search: next || undefined })}
                    placeholder="Search labels"
                />
                <FilterSelect
                    label="Status"
                    value={filters.status}
                    onChange={(status) => setFilters({ ...filters, status })}
                    options={STATUSES}
                    all="Any status"
                />
                <FilterSelect
                    label="Permission"
                    value={filters.permissions}
                    onChange={(permissions) => setFilters({ ...filters, permissions })}
                    options={PERMISSION_OPTIONS}
                    all="Any permission"
                />
            </Toolbar>

            <ErrorBanner error={tokens.error ?? revoke.error} />
            {tokens.isPending ? (
                <ListSkeleton />
            ) : !tokens.data?.items.length && !tokens.error ? (
                <EmptyList filtered={Object.values(filters).some(Boolean)} noun="API tokens" onReset={() => setFilters({})} />
            ) : (
                <Table headers={["Label", "Role", "Permissions", "Exempt prefixes", "Created", "Status", ""]} empty={false}>
                    {tokens.data?.items.map((token) => (
                        <tr key={token.id}>
                            <td className="font-medium">{token.label}</td>
                            <td>{token.role?.name ?? <span className="text-muted-foreground">None</span>}</td>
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
                            <td className="text-right whitespace-nowrap">
                                {!token.revoked_at && (
                                    <>
                                        <IconAction label={`Change role of ${token.label}`} onClick={() => setChanging(token)}>
                                            <Pencil />
                                        </IconAction>
                                        <DeleteButton label={`Revoke ${token.label}`} pending={revoke.isPending} onDelete={() => setRevoking(token)} />
                                    </>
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
            {changing && <ChangeRole token={changing} onClose={() => setChanging(null)} />}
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

/** Picks a role the token may have; "" is none. */
function RoleField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
    const me = useRequiredMe();
    const roles = useAdminQuery<Role[]>("/v1/roles");
    const options = (roles.data ?? []).filter((role) => canGiveTokenRole(me, role));
    const picked = options.find((role) => String(role.id) === value);
    return (
        <>
            <Field
                label="Role"
                help={
                    picked
                        ? permissionLabels(BigInt(picked.permissions)).join(", ") || "No permissions."
                        : "Only roles below yours, without Administrator, Manage roles or Manage API tokens."
                }
            >
                <OptionSelect
                    aria-label="Role"
                    value={value}
                    onChange={onChange}
                    options={[{ value: "", label: "No role" }, ...options.map((role) => ({ value: String(role.id), label: role.name }))]}
                />
            </Field>
            <ErrorBanner error={roles.error} />
        </>
    );
}

function ChangeRole({ token, onClose }: { token: TokenInfo; onClose: () => void }) {
    const [role, setRole] = useState(String(token.role?.id ?? ""));
    const save = useAdminMutation<void>(() => ({
        method: "PUT",
        path: `/v1/tokens/${token.id}/role`,
        body: { role_id: role ? Number(role) : null },
    }));
    return (
        <FormDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={`Change the role of ${token.label}`}
            description="The secret stays the same. Without a role, the token has no permissions."
            submitLabel="Save"
            pending={save.isPending}
            disabled={role === String(token.role?.id ?? "")}
            error={save.error}
            onSubmit={() =>
                save.mutate(undefined, {
                    onSuccess: () => {
                        toast.success(`Changed the role of ${token.label}`);
                        onClose();
                    },
                })
            }
        >
            <RoleField value={role} onChange={setRole} />
        </FormDialog>
    );
}

function CreateToken({ onClose }: { onClose: () => void }) {
    const [label, setLabel] = useState("");
    const [prefixes, setPrefixes] = useState("");
    const [role, setRole] = useState("");
    const [secret, setSecret] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    const exempt = prefixes
        .split(",")
        .map((prefix) => prefix.trim())
        .filter(Boolean);
    const create = useAdminMutation<void>(() => ({
        method: "POST",
        path: "/v1/tokens",
        body: { label: label.trim(), exempt_prefixes: exempt, role_id: role ? Number(role) : null },
    }));
    const badPrefix = !exempt.every((prefix) => prefix.startsWith("/"));
    const problem = !label.trim()
        ? "Give it a label."
        : badPrefix
          ? "Every prefix starts with /."
          : !exempt.length && !role
            ? "Pick a role or an exempt prefix."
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
                            <RoleField value={role} onChange={setRole} />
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
