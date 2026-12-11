import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Package, Plus, Rocket } from "lucide-react";
import { toast } from "sonner";
import type { SupportAccess } from "@/lib/support/access";
import { supportRequest, ticketPath } from "@/lib/support/api";
import type { Project, ReleaseWatch } from "@/lib/support/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { maintains } from "@/components/support/test-builds/model";
import { Block, Hint, isBundles, projectName, useAction, useCanWrite, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField, ModField, ProjectSelect, projectOptions } from "@/components/support/ticket/sidebar/fields";
import { reachText } from "@/components/support/ticket/sidebar/SnoozeDialog";
import { ItemRow, RING, shortDay, useTrackSidebarDialog } from "@/components/support/ticket/sidebar/ui";

const RESTART_LINE = "Restart OneClient too, so the release replaces the test build.";

function gameText(ticketInfo: { mc_version?: string | null; loader?: string | null; instance_type?: string | null } | null): string | null {
    if (!ticketInfo?.mc_version) return null;
    const game = [ticketInfo.mc_version, ticketInfo.loader].filter(Boolean).join(" ");
    return ticketInfo.instance_type?.toLowerCase().includes("bundle") ? `${game} · OneClient bundle` : game;
}

function buildWatch(watch: ReleaseWatch | null): watch is ReleaseWatch & { test_build_id: string } {
    return watch?.source === "test_build" && !!watch.test_build_id;
}

function canChange(watch: ReleaseWatch, projects: Project[] | undefined, access: SupportAccess): boolean {
    if (watch.source === "issue") return false;
    if (!buildWatch(watch)) return true;
    return access.dev && maintains(projects?.find((project) => project.id === watch.project_id), access);
}

export function ReleaseWatches() {
    const { ticket, access } = useTicket();
    const canWrite = useCanWrite();
    const projects = useProjects();
    const [editing, setEditing] = useState<ReleaseWatch | "new" | null>(null);
    useTrackSidebarDialog(editing !== null);
    const watches = ticket.release_watches ?? [];
    const persona = ticket.persona ?? "Frost";

    if (watches.length === 0) return null;

    const open = watches.filter((watch) => !watch.fired_at);
    const changeable = (watch: ReleaseWatch) => canChange(watch, projects.data, access);
    const lockedBuild = open.some((watch) => buildWatch(watch) && !changeable(watch));
    const fromIssue = open.some((watch) => watch.source === "issue");
    const game = ticket.view === "full" ? gameText(ticket.client_info) : null;
    const origin = (watch: ReleaseWatch) => {
        if (watch.source === "test_build") return "From the test build's fix version";
        if (watch.source === "issue") return "From the linked issue's fix version";
        if (watch.source === "agent") return `Added by ${persona}`;
        return "Added by staff";
    };

    return (
        <Block title="Release watches">
            {watches.map((watch) => (
                <ItemRow
                    key={watch.id}
                    icon={<Rocket className="text-primary" />}
                    title={`${projectName(projects.data, watch.project_id)}${watch.mod_id ? ` ${watch.mod_id}` : ""} ${watch.version}`}
                    sub={[origin(watch), watch.fired_at ? `sent ${shortDay(watch.fired_at)}` : game].filter(Boolean).join(" · ")}
                >
                    {canWrite && open.length > 1 && !watch.fired_at && changeable(watch) && (
                        <Button size="xs" variant="outline" className="mt-1.5 self-start" onClick={() => setEditing(watch)}>
                            Change
                        </Button>
                    )}
                </ItemRow>
            ))}
            {canWrite && (
                <div className="flex items-center gap-1.5">
                    {open.length === 1 && changeable(open[0]) && (
                        <Button
                            size="xs"
                            variant="outline"
                            className={cn(editing !== null && editing !== "new" && RING)}
                            onClick={() => setEditing(open[0])}
                        >
                            Change
                        </Button>
                    )}
                    <Button size="xs" variant="ghost" onClick={() => setEditing("new")}>
                        <Plus />
                        Add watch
                    </Button>
                </div>
            )}
            {canWrite && lockedBuild && <Hint>A test build's watch follows its fix version. Its maintainer changes it on the Test builds page.</Hint>}
            {canWrite && fromIssue && (
                <Hint>
                    A linked issue's watch follows the issue's fix version. Change it in{" "}
                    <Link to="/support/issues" search={{ tab: "needs-you" }} className="text-primary hover:underline">
                        Needs you
                    </Link>{" "}
                    on the Issues page.
                </Hint>
            )}
            {canWrite && (
                <WatchDialog
                    key={editing === null ? "closed" : editing === "new" ? "new" : editing.id}
                    watch={editing === "new" ? null : editing}
                    open={editing !== null}
                    onOpenChange={(value) => !value && setEditing(null)}
                />
            )}
        </Block>
    );
}

export function WatchDialog({ watch, open, onOpenChange }: { watch: ReleaseWatch | null; open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket } = useTicket();
    const action = useAction();
    const projects = useProjects();
    const fromBuild = buildWatch(watch);
    const allOptions = projectOptions(projects.data, ticket.project_ids);
    const options = fromBuild ? allOptions.filter((option) => option.id === watch.project_id) : allOptions;
    const [projectId, setProjectId] = useState(watch?.project_id ?? ticket.project_ids[0] ?? "");
    const [version, setVersion] = useState(watch?.version ?? "");
    const [mod, setMod] = useState(watch?.mod_id ?? "");
    const [message, setMessage] = useState(watch?.message ?? "");

    const project = projects.data?.find((candidate) => candidate.id === projectId);
    const bundles = isBundles(project);
    const valid = !!projectId && !!version.trim() && (!bundles || !!mod.trim());
    const player = ticket.contact?.display_name ?? ticket.contact_name ?? "The player";
    const reach = ticket.view === "full" ? reachText(ticket.client_info) : null;
    const restart = (ticket.test_builds ?? []).length > 0;

    const submit = async () => {
        const body = {
            project_id: projectId,
            mod_id: bundles ? mod.trim() : undefined,
            version: version.trim(),
            message: message.trim() || undefined,
        };
        if (fromBuild) {
            const result = await action.run(
                "save",
                (session) =>
                    supportRequest(session, "PUT", `/admin/support/test-builds/${watch.test_build_id}`, {
                        target_version: body.version,
                        mod_id: body.mod_id,
                    }),
                [["test-builds"]],
            );
            if (result.ok) {
                toast.success("Fix version changed.");
                onOpenChange(false);
            }
            return;
        }
        const result = await action.run("save", async (session) => {
            const created = await supportRequest(session, "POST", ticketPath(ticket.id, "/release-watches"), body);
            if (watch) await supportRequest(session, "DELETE", ticketPath(ticket.id, `/release-watches/${watch.id}`));
            return created;
        });
        if (result.ok) {
            toast.success(watch ? "Watch saved." : "Watch added.");
            onOpenChange(false);
        }
    };

    const remove = async () => {
        if (!watch) return;
        const result = await action.run(
            "remove",
            (session) =>
                fromBuild
                    ? supportRequest(session, "PUT", `/admin/support/test-builds/${watch.test_build_id}`, { target_version: "" })
                    : supportRequest(session, "DELETE", ticketPath(ticket.id, `/release-watches/${watch.id}`)),
            fromBuild ? [["test-builds"]] : [],
        );
        if (result.ok) {
            toast.success("Watch removed.");
            onOpenChange(false);
        }
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={420}
            scrim="none"
            align="start"
            offset={28}
            top={150}
            title={`Release watch on #${ticket.number}`}
            description={
                fromBuild
                    ? "This watch follows the test build's fix version. Changing it here changes the build too."
                    : `${player} gets this message when the version reaches them.`
            }
            footer={
                <>
                    {watch && (
                        <Button variant="ghost" className="mr-auto" onClick={() => void remove()} disabled={action.busy !== null}>
                            {action.busy === "remove" && <Spinner />}
                            Remove watch
                        </Button>
                    )}
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={() => void submit()} disabled={!valid || action.busy !== null}>
                        {action.busy === "save" && <Spinner />}
                        {watch ? "Save" : "Add watch"}
                    </Button>
                </>
            }
        >
            <div className="flex gap-2.5">
                <FormField label="Project" htmlFor="watch-project" className="flex-1">
                    <ProjectSelect id="watch-project" value={projectId} onChange={setProjectId} options={options} />
                </FormField>
                <FormField label="Version" htmlFor="watch-version" className="w-[120px] shrink-0">
                    <Input id="watch-version" value={version} onChange={(event) => setVersion(event.target.value)} placeholder="1.4.32" autoFocus />
                </FormField>
            </div>
            <ModField id="watch-mod" project={project} value={mod} onChange={setMod} />
            {!fromBuild && (
                <FormField label="Message" htmlFor="watch-message" help="Works on any status. A resolved ticket gets the message without reopening.">
                    <div className="flex flex-col rounded-lg border border-input px-2.5 py-2 text-[13px] leading-[19px] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30">
                        <textarea
                            id="watch-message"
                            value={message}
                            onChange={(event) => setMessage(event.target.value)}
                            placeholder="Leave it empty for the project's release message."
                            rows={Math.max(1, message.split("\n").length)}
                            maxLength={4000}
                            className="field-sizing-content resize-none bg-transparent outline-none placeholder:text-muted-foreground"
                        />
                        {restart && <span className="text-muted-foreground">{RESTART_LINE}</span>}
                    </div>
                </FormField>
            )}
            <div className="flex items-start gap-1.5 text-xs text-muted-foreground [&>svg]:mt-0.5 [&>svg]:size-3 [&>svg]:shrink-0">
                <Package />
                <span>
                    {reach
                        ? `Out for ${player} when ${reach} has ${version.trim() || "that version"}.`
                        : `Out for ${player} with the first matching release.`}
                </span>
            </div>
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
