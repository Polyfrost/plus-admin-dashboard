import { useRef, useState } from "react";
import { CircleCheck, FileUp, FileX, FlaskConical, Package, Upload } from "lucide-react";
import { toast } from "sonner";
import { isMe, type SupportAccess } from "@/lib/support/access";
import { supportRequest, useInvalidateSupport } from "@/lib/support/api";
import { useStreamEvent } from "@/lib/support/events";
import { bytes } from "@/lib/support/format";
import type { Project } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { useTicket } from "@/components/support/ticket/context";
import { Block, Hint, isBundles, shortId, useAction, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField, ModField, ProjectSelect } from "@/components/support/ticket/sidebar/fields";
import { FileCard, ItemRow, RING, shortDay, useTrackSidebarDialog } from "@/components/support/ticket/sidebar/ui";

const MAX_BYTES = 150 * 1024 * 1024;

function maintains(project: Project, access: SupportAccess): boolean {
    if (access.userId !== null && project.maintainer_ids.includes(access.userId)) return true;
    const names = project.maintainer_names ?? [];
    return names.some((name) => isMe(access, null, name));
}

interface UploadTicket {
    id: string;
    upload_url: string;
    headers?: Record<string, string> | null;
}

export function TestBuilds() {
    const { ticket, access, removed } = useTicket();
    const projects = useProjects();
    const [uploading, setUploading] = useState(false);
    useTrackSidebarDialog(uploading);
    const invalidate = useInvalidateSupport();
    useStreamEvent((event, data) => {
        if (event === "test_build_updated" && data.ticket_id === ticket.id) void invalidate("ticket", ticket.id);
    });
    const builds = ticket.test_builds ?? [];

    const uploadOptions = (() => {
        if (!access.dev || removed) return [];
        const ids = [
            ...new Set([
                ...ticket.project_ids,
                ...(ticket.issues ?? []).map((issue) => issue.project_id).filter((id): id is string => !!id),
            ]),
        ];
        if (!projects.data) return ids.map((id) => ({ id, name: shortId(id) }));
        return ids
            .map((id) => projects.data?.find((project) => project.id === id))
            .filter((project): project is Project => !!project && maintains(project, access))
            .map((project) => ({ id: project.id, name: project.name }));
    })();
    const canUpload = uploadOptions.length > 0;

    if (builds.length === 0 && !canUpload) return null;
    const onlyProject = uploadOptions.length === 1 ? uploadOptions[0].name : null;

    return (
        <Block title="Test builds">
            {builds.length === 0 ? (
                <span className="text-[13px] text-muted-foreground">None sent on this ticket yet.</span>
            ) : (
                builds.map((build) => (
                    <ItemRow
                        key={build.id}
                        icon={<FlaskConical />}
                        title={build.sent_at ? `Test build sent: ${build.label}` : `Test build not sent yet: ${build.label}`}
                        sub={[
                            build.target_version
                                ? `Fix version ${build.mod_id ? `${build.mod_id} ` : ""}${build.target_version}`
                                : "No fix version yet",
                            build.released_at ? `released ${shortDay(build.released_at)}` : `link expires ${shortDay(build.expires_at)}`,
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                    >
                        {build.bad && (
                            <span className="text-xs break-words text-destructive">Marked bad{build.bad_reason ? `: ${build.bad_reason}` : ""}</span>
                        )}
                    </ItemRow>
                ))
            )}
            {canUpload && (
                <>
                    <Button size="sm" variant="outline" className={cn("self-start", uploading && RING)} onClick={() => setUploading(true)}>
                        <Upload />
                        Upload test build
                    </Button>
                    <Hint>
                        {onlyProject ? `${onlyProject} only, up` : "Up"} to 150 MB. Set the fix version at upload or later. The link expires
                        after 30 days.
                    </Hint>
                    <UploadDialog open={uploading} onOpenChange={setUploading} options={uploadOptions} projects={projects.data} />
                </>
            )}
        </Block>
    );
}

async function sha256(file: File): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

function UploadDialog({
    open,
    onOpenChange,
    options,
    projects,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    options: { id: string; name: string }[];
    projects: Project[] | undefined;
}) {
    const { ticket } = useTicket();
    const action = useAction();
    const [projectId, setProjectId] = useState(options[0]?.id ?? "");
    const [label, setLabel] = useState("");
    const [target, setTarget] = useState("");
    const [mod, setMod] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [hash, setHash] = useState<string | null>(null);
    const [hashing, setHashing] = useState(false);
    const picks = useRef(0);
    const [stage, setStage] = useState<"idle" | "creating" | "uploading">("idle");

    const project = projects?.find((candidate) => candidate.id === projectId);
    const bundles = isBundles(project);
    const tooBig = !!file && file.size > MAX_BYTES;
    const valid = !!projectId && !!label.trim() && !!file && !!hash && !tooBig && (!bundles || !target.trim() || !!mod.trim());

    const pick = async (next: File | null) => {
        const run = ++picks.current;
        setFile(next);
        setHash(null);
        setHashing(false);
        if (!next) return;
        if (!label.trim()) setLabel(next.name.replace(/\.(jar|zip)$/i, ""));
        if (next.size > MAX_BYTES) return;
        setHashing(true);
        try {
            const value = await sha256(next);
            if (run === picks.current) setHash(value);
        } catch {
            if (run === picks.current) action.setError(new Error("Couldn't work out the file's SHA-256. Try another browser."));
        } finally {
            if (run === picks.current) setHashing(false);
        }
    };

    const submit = async () => {
        if (!file || !hash) return;
        const result = await action.run(
            "upload",
            async (session) => {
                setStage("creating");
                const created = await supportRequest<UploadTicket>(session, "POST", "/admin/support/test-builds", {
                    ticket_id: ticket.id,
                    project_id: projectId,
                    label: label.trim(),
                    file_name: file.name,
                    size_bytes: file.size,
                    sha256: hash,
                    target_version: target.trim() || undefined,
                    mod_id: bundles && mod.trim() ? mod.trim() : undefined,
                });
                setStage("uploading");
                const response = await fetch(created.upload_url, {
                    method: "PUT",
                    headers: created.headers ?? undefined,
                    body: file,
                });
                if (!response.ok) throw new Error("The upload didn't finish. Try again.");
                return created;
            },
            [["test-builds"]],
        );
        setStage("idle");
        if (result.ok) {
            toast.success("Test build uploaded. The player gets a link to it.");
            setFile(null);
            setHash(null);
            setLabel("");
            setTarget("");
            setMod("");
            onOpenChange(false);
        }
    };

    const player = ticket.contact?.display_name ?? ticket.contact_name;
    const fileId = "build-file";

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={440}
            title="Upload test build"
            footer={
                <>
                    <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button size="sm" onClick={() => void submit()} disabled={!valid || hashing || action.busy !== null}>
                        {action.busy ? <Spinner /> : <Upload />}
                        {stage === "uploading" ? "Uploading…" : "Upload and send"}
                    </Button>
                </>
            }
        >
            <div className="flex gap-2.5">
                <FormField label="Ticket" htmlFor="build-ticket" className="flex-1">
                    <Select value={ticket.id} disabled>
                        <SelectTrigger id="build-ticket" className="w-full disabled:opacity-100">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ticket.id}>
                                #{ticket.number}
                                {player ? ` · ${player}` : ""}
                            </SelectItem>
                        </SelectContent>
                    </Select>
                </FormField>
                <FormField label="Project" htmlFor="build-project" className="flex-1">
                    <ProjectSelect id="build-project" value={projectId} onChange={setProjectId} options={options} />
                </FormField>
            </div>
            <div className="flex flex-col gap-1.5">
                <div className="flex items-start gap-2.5">
                    <FormField label="Label" htmlFor="build-label" className="flex-1">
                        <Input
                            id="build-label"
                            value={label}
                            onChange={(event) => setLabel(event.target.value)}
                            placeholder="polydium-1.4.31-test2"
                            maxLength={128}
                        />
                    </FormField>
                    <FormField label="Fix version" htmlFor="build-target" className="w-[120px] shrink-0">
                        <Input id="build-target" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="1.4.32" />
                    </FormField>
                </div>
                <Hint>Fix version is the release with the fix. You can set it later from Test builds. OneClient reverts nothing until it's set.</Hint>
            </div>
            {target.trim() && <ModField id="build-mod" project={project} value={mod} onChange={setMod} />}
            <FormField
                label="File"
                htmlFor={fileId}
                error={tooBig && file ? `This file is ${bytes(file.size)}. Test builds can be up to 150 MB.` : undefined}
                help="Up to 150 MB."
            >
                <label htmlFor={fileId} className="block cursor-pointer rounded-[10px] focus-within:ring-3 focus-within:ring-ring/50">
                    {file ? (
                        <FileCard
                            tone={tooBig ? "error" : undefined}
                            icon={tooBig ? <FileX /> : <Package />}
                            name={file.name}
                            meta={
                                tooBig ? (
                                    bytes(file.size)
                                ) : hashing ? (
                                    "Working out the SHA-256…"
                                ) : hash ? (
                                    <span className="font-mono">
                                        {bytes(file.size)} · sha256 {hash.slice(0, 4)}…{hash.slice(-4)}
                                    </span>
                                ) : (
                                    bytes(file.size)
                                )
                            }
                            end={hash && !tooBig ? <CircleCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> : undefined}
                        />
                    ) : (
                        <FileCard className="border-dashed bg-transparent" icon={<FileUp />} name="Choose a .jar or .zip" meta="The player gets a link with its hash and your name." />
                    )}
                    <input
                        id={fileId}
                        type="file"
                        accept=".jar,.zip"
                        className="sr-only"
                        onChange={(event) => void pick(event.target.files?.[0] ?? null)}
                        aria-invalid={tooBig}
                    />
                </label>
            </FormField>
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
