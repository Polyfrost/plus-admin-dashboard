import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { adminRequest, useAdminMutation, useAdminQuery, usePagedQuery } from "@/lib/store-api";
import { useSession, type Role } from "@/lib/session";
import { permissionLabels, toHex } from "@/lib/permissions";
import { adaptColor } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { DeleteButton, PermissionPicker, ErrorBanner, Field, Pager, inputClass } from "@/components/store/shared";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CountFailed, Counting, plural, useImpact } from "@/components/impact";
import { Tag } from "@/components/support/shared";

interface Member {
    id: string;
    username: string | null;
}

const BLANK: Role = { id: 0, name: "", color: null, position: 0, permissions: "0" };

function Dot({ color }: { color: number | null }) {
    return (
        <span
            aria-hidden
            className="size-3 shrink-0 rounded-full border"
            style={{ background: color === null ? "transparent" : adaptColor(toHex(color)) }}
        />
    );
}

export function RolesPanel() {
    const roles = useAdminQuery<Role[]>("/v1/roles");
    const [selected, setSelected] = useState<Role>();

    return (
        <div className="grid items-start gap-6 md:grid-cols-[16rem_1fr]">
            <nav aria-label="Roles" className="flex flex-col gap-1">
                <Button variant="outline" className="mb-2" onClick={() => setSelected(BLANK)}>
                    <Plus />
                    New role
                </Button>
                <ErrorBanner error={roles.error} />
                {roles.isPending && Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-9" />)}
                {roles.data?.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">No roles yet.</p>}
                {roles.data?.map((role) => (
                    <button
                        key={role.id}
                        type="button"
                        aria-current={selected?.id === role.id ? "true" : undefined}
                        onClick={() => setSelected(role)}
                        className={cn(
                            "flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                            selected?.id === role.id ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                        )}
                    >
                        <Dot color={role.color} />
                        <span className="flex-1 truncate">{role.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums" title="Position">
                            {role.position}
                        </span>
                    </button>
                ))}
            </nav>

            {selected ? (
                <RoleDetail
                    key={selected.id}
                    role={selected}
                    onSaved={setSelected}
                    onDeleted={() => setSelected(undefined)}
                />
            ) : (
                <Empty className="border border-dashed">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <ShieldCheck />
                        </EmptyMedia>
                        <EmptyTitle>Pick a role</EmptyTitle>
                        <EmptyDescription>
                            Players hold every flag of every role they have. Their highest colored role is their display color, in game too. An API token has at
                            most one role.
                        </EmptyDescription>
                    </EmptyHeader>
                </Empty>
            )}
        </div>
    );
}

interface PermissionLoss {
    permission: string;
    lose: number;
    keep: number;
}

const isPermissionLoss = (value: unknown): value is PermissionLoss =>
    !!value &&
    typeof value === "object" &&
    typeof (value as PermissionLoss).permission === "string" &&
    typeof (value as PermissionLoss).lose === "number" &&
    typeof (value as PermissionLoss).keep === "number";

function RoleDetail({ role, onSaved, onDeleted }: { role: Role; onSaved: (role: Role) => void; onDeleted: () => void }) {
    const [confirmDelete, setConfirmDelete] = useState(false);
    const remove = useAdminMutation(() => ({ method: "DELETE", path: `/v1/roles/${role.id}` }));
    const impact = useImpact("deleteRole", role.id, () => ({ id: role.id }), confirmDelete);
    const members = impact.number("members");
    const tokens = impact.number("tokens") ?? 0;
    const lost = impact.list("lost_permissions") ?? [];
    const perPermission = Array.isArray(impact.counts.per_permission) ? impact.counts.per_permission.filter(isPermissionLoss) : undefined;
    const losses = perPermission?.filter((row) => row.lose > 0);
    const isNew = role.id === 0;
    const labels = permissionLabels(BigInt(role.permissions));

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    {!isNew && <Dot color={role.color} />}
                    {isNew ? "New role" : role.name}
                </CardTitle>
                <CardDescription>
                    {isNew
                        ? "Unless you are an administrator, you can only manage roles below your highest one, and only with flags you hold."
                        : labels.length
                          ? labels.join(", ")
                          : "No permissions"}
                </CardDescription>
                {!isNew && (
                    <CardAction>
                        <DeleteButton label="Delete role" pending={remove.isPending} onDelete={() => setConfirmDelete(true)} />
                    </CardAction>
                )}
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <ErrorBanner error={remove.error} />
                {isNew ? (
                    <RoleEditor role={role} onSaved={onSaved} />
                ) : (
                    <Tabs defaultValue="settings">
                        <TabsList variant="line">
                            <TabsTrigger value="settings">Settings</TabsTrigger>
                            <TabsTrigger value="members">Members</TabsTrigger>
                        </TabsList>
                        <TabsContent value="settings" className="pt-3">
                            <RoleEditor role={role} onSaved={onSaved} />
                        </TabsContent>
                        <TabsContent value="members" className="pt-3">
                            <Members role={role} />
                        </TabsContent>
                    </Tabs>
                )}
            </CardContent>
            <ConfirmDialog
                open={confirmDelete}
                onCancel={() => setConfirmDelete(false)}
                title={`Delete the ${role.name} role?`}
                description={
                    impact.counting
                        ? "Counting who has it."
                        : members === undefined
                          ? "Everyone holding it loses it, along with its permissions."
                          : members === 0
                            ? "Nobody has it."
                            : lost.length
                              ? `${plural(members, "member has", "members have")} it. These are the bits they lose:`
                              : `${plural(members, "member has", "members have")} it. None of them lose a permission.`
                }
                action="Delete role"
                pending={impact.counting || impact.failed}
                onConfirm={() => {
                    setConfirmDelete(false);
                    remove.mutate(undefined, {
                        onSuccess: () => {
                            toast.success(`Deleted ${role.name}`);
                            onDeleted();
                        },
                    });
                }}
            >
                {impact.failed && <CountFailed label="Couldn't count who has it." onRetry={impact.retry} />}
                {!impact.counting && tokens > 0 && (
                    <p className="text-sm text-destructive">
                        {plural(tokens, "API token uses", "API tokens use")} it. Services using {tokens === 1 ? "that token" : "those tokens"} lose
                        access until you give {tokens === 1 ? "it" : "them"} another role.
                    </p>
                )}
                {impact.counting ? (
                    <Counting label="Counting members…" />
                ) : (
                    !!members &&
                    lost.length > 0 && (
                        <div className="flex flex-col divide-y rounded-lg border">
                            {losses
                                ? losses.map((row) => (
                                      <div key={row.permission} className="flex items-center gap-2 px-3 py-[7px] text-sm">
                                          <Tag tone="outline" square>
                                              {row.permission}
                                          </Tag>
                                          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                                              {row.keep > 0
                                                  ? `${plural(row.lose, "loses", "lose")} it, ${plural(row.keep, "keeps", "keep")} it from another role`
                                                  : `${plural(row.lose, "loses", "lose")} it`}
                                          </span>
                                      </div>
                                  ))
                                : lost.map((name) => (
                                      <div key={name} className="flex items-center gap-2 px-3 py-[7px] text-sm">
                                          <Tag tone="outline" square>
                                              {name}
                                          </Tag>
                                      </div>
                                  ))}
                        </div>
                    )
                )}
            </ConfirmDialog>
        </Card>
    );
}

function RoleEditor({ role, onSaved }: { role: Role; onSaved: (role: Role) => void }) {
    const [name, setName] = useState(role.name);
    const [color, setColor] = useState(role.color);
    const [position, setPosition] = useState(role.position);
    const [flags, setFlags] = useState(BigInt(role.permissions));
    const isNew = role.id === 0;

    const save = useAdminMutation(() => ({
        method: isNew ? "POST" : "PUT",
        path: isNew ? "/v1/roles" : `/v1/roles/${role.id}`,
        body: { name, color, position, permissions: flags.toString() },
    }));

    function onSubmit(event: FormEvent) {
        event.preventDefault();
        save.mutate(undefined, {
            onSuccess: (saved) => {
                toast.success(isNew ? `Created ${name}` : `Saved ${name}`);
                onSaved(saved as Role);
            },
        });
    }

    return (
        <form onSubmit={onSubmit} className="flex flex-col gap-5">
            <div className="flex flex-wrap items-start gap-3">
                <Field label="Name">
                    <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={64} className={inputClass} />
                </Field>
                <Field label="Position" help="Higher outranks lower." className="max-w-40">
                    <input type="number" value={position} onChange={(event) => setPosition(Number(event.target.value))} className={inputClass} />
                </Field>
                <div className="flex flex-col gap-1.5 text-sm">
                    <label htmlFor="role-color" className="font-medium">
                        Color
                    </label>
                    <div className="flex h-9 items-center gap-3">
                        <input
                            id="role-color"
                            type="color"
                            value={toHex(color ?? 0x99aab5)}
                            disabled={color === null}
                            onChange={(event) => setColor(parseInt(event.target.value.slice(1), 16))}
                            className="h-9 w-14 cursor-pointer rounded-lg border bg-transparent disabled:cursor-not-allowed disabled:opacity-30"
                        />
                        <label className="flex items-center gap-2 text-sm">
                            <Checkbox checked={color === null} onCheckedChange={(checked) => setColor(checked ? null : 0x99aab5)} />
                            No color
                        </label>
                    </div>
                </div>
            </div>

            <PermissionPicker flags={flags} onChange={setFlags} />

            <ErrorBanner error={save.error} />
            <Button type="submit" disabled={save.isPending || !name.trim()} className="w-fit">
                {save.isPending ? "Saving…" : isNew ? "Create role" : "Save changes"}
            </Button>
        </form>
    );
}

const UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

function Members({ role }: { role: Role }) {
    const session = useSession();
    const members = usePagedQuery<Member>(`/v1/roles/${role.id}/members`);
    const [player, setPlayer] = useState("");
    // A username resolves first; the manager confirms who it is before they get any permissions.
    const [pending, setPending] = useState<{ id: string; username: string } | null>(null);
    const [removing, setRemoving] = useState<Member | null>(null);

    const resolve = useMutation({
        mutationFn: (input: string) =>
            adminRequest(session, "GET", `/players/by-username/${encodeURIComponent(input)}`) as Promise<{ id: string; username: string }>,
        onSuccess: setPending,
    });
    const assign = useAdminMutation((uuid: string) => ({ method: "PUT", path: `/v1/players/${uuid}/roles/${role.id}` }));
    const unassign = useAdminMutation((uuid: string) => ({ method: "DELETE", path: `/v1/players/${uuid}/roles/${role.id}` }));

    const give = (uuid: string, label: string) =>
        assign.mutate(uuid, {
            onSuccess: () => {
                setPlayer("");
                toast.success(`Gave ${role.name} to ${label}`);
            },
        });

    return (
        <div className="flex flex-col gap-4">
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    const input = player.trim();
                    if (UUID.test(input)) give(input, input);
                    else resolve.mutate(input);
                }}
                className="flex flex-wrap items-end gap-2"
            >
                <Field label="Add a member" className="max-w-sm">
                    <input
                        value={player}
                        onChange={(event) => setPlayer(event.target.value)}
                        required
                        placeholder="Username or UUID"
                        className={inputClass}
                    />
                </Field>
                <Button type="submit" disabled={!player.trim() || assign.isPending || resolve.isPending} className="h-9">
                    <UserPlus />
                    Add
                </Button>
            </form>
            <ErrorBanner error={members.error ?? resolve.error ?? assign.error ?? unassign.error} />

            {members.isPending ? (
                <div className="flex flex-col gap-2">
                    {Array.from({ length: 3 }, (_, i) => (
                        <Skeleton key={i} className="h-10" />
                    ))}
                </div>
            ) : (
                <ul className="flex flex-col divide-y rounded-xl border">
                    {members.data?.items.length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">Nobody holds this role yet.</li>}
                    {members.data?.items.map((member) => (
                        <li key={member.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                            <span className="font-medium">{member.username ?? "Unknown"}</span>
                            <span className="flex-1 truncate font-mono text-xs text-muted-foreground">{member.id}</span>
                            <DeleteButton
                                label={`Remove ${member.username ?? member.id}`}
                                pending={unassign.isPending}
                                onDelete={() => setRemoving(member)}
                            />
                        </li>
                    ))}
                </ul>
            )}
            <Pager
                page={members.page}
                totalPages={members.data?.total_pages ?? 1}
                totalItems={members.data?.total_items}
                onChange={members.setPage}
            />

            <ConfirmDialog
                open={pending !== null}
                onCancel={() => setPending(null)}
                title={`Give ${role.name} to ${pending?.username}?`}
                description={<span className="font-mono text-xs">{pending?.id}</span>}
                action="Give role"
                destructive={false}
                onConfirm={() => {
                    const target = pending!;
                    setPending(null);
                    give(target.id, target.username);
                }}
            />
            <ConfirmDialog
                open={removing !== null}
                onCancel={() => setRemoving(null)}
                title={`Remove ${role.name} from ${removing?.username ?? removing?.id}?`}
                description="They lose its permissions straight away."
                action="Remove"
                onConfirm={() => {
                    const target = removing!;
                    setRemoving(null);
                    unassign.mutate(target.id, { onSuccess: () => toast.success(`Removed ${role.name} from ${target.username ?? target.id}`) });
                }}
            />
        </div>
    );
}
