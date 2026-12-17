import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { Ban, ChevronDown, CircleCheck, FileUp, FileX, Inbox, Package, Rocket, Upload } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { SupportError, query, supportKey, supportRequest, useInvalidateSupport, useSupportMutation } from "@/lib/support/api";
import { describeError } from "@/lib/support/copy";
import { bytes } from "@/lib/support/format";
import type { Page as ListPage, Project, TestBuild, TicketSummary } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { FormField, ModField, ProjectSelect } from "@/components/support/ticket/sidebar/fields";
import { FileCard } from "@/components/support/ticket/sidebar/ui";
import { isBundles, shortDay, ticketLabel } from "@/components/support/test-builds/model";
import { useDebounced } from "@/components/gift-codes/api";

const MAX_BYTES = 150 * 1024 * 1024;
const OPEN_STATUSES = "open,pending,on_hold,resolved";

interface BuildChange {
    id: string;
    body: { bad?: boolean; bad_reason?: string | null; target_version?: string | null; mod_id?: string | null };
}

function useBuildChange() {
    const invalidate = useInvalidateSupport();
    const mutation = useSupportMutation(
        (session, input: BuildChange) =>
            supportRequest<TestBuild>(session, "PUT", `/admin/support/test-builds/${input.id}`, input.body),
        [["test-builds"]],
    );
    return { mutation, invalidate };
}

export function FixVersionDialog({
    build,
    project,
    onClose,
}: {
    build: TestBuild | null;
    project: Project | undefined;
    onClose: () => void;
}) {
    const [version, setVersion] = useState("");
    const [mod, setMod] = useState("");
    const { mutation, invalidate } = useBuildChange();

    useEffect(() => {
        setVersion(build?.target_version ?? "");
        setMod(build?.mod_id ?? "");
        mutation.reset();
    }, [build?.id]);

    const bundles = isBundles(project) || !!build?.mod_id;
    const changing = !!build?.target_version;
    const released = !!build?.released_at;
    const valid = !!version.trim() && (!bundles || !!mod.trim());
    const unchanged = version.trim() === (build?.target_version ?? "") && mod.trim() === (build?.mod_id ?? "");
    const batchSize = build?.batch_tickets ?? 0;
    const watched = !build ? "the ticket" : batchSize > 1 ? `each of its ${batchSize} tickets` : ticketLabel(build);

    const submit = () => {
        if (!build || !valid) return;
        mutation.mutate(
            { id: build.id, body: { target_version: version.trim(), mod_id: bundles ? mod.trim() : undefined } },
            {
                onSuccess: () => {
                    toast(
                        changing
                            ? "Fix version changed. The release watch now waits for it."
                            : `Fix version set. A release watch was added to ${batchSize > 1 ? "each ticket" : "the ticket"}.`,
                    );
                    void invalidate("ticket", build.ticket_id);
                    onClose();
                },
            },
        );
    };

    return (
        <InsetDialog
            open={build !== null}
            onOpenChange={(open) => !open && onClose()}
            width={420}
            title={changing ? "Change fix version" : "Set fix version"}
            description={`The release with the fix for ${build?.label ?? "this build"}. Setting it adds a release watch to ${watched}. OneClient reverts nothing until it's set.`}
            footer={
                <>
                    <Button size="sm" variant="outline" onClick={onClose}>
                        {released ? "Close" : "Cancel"}
                    </Button>
                    {!released && (
                        <Button size="sm" onClick={submit} disabled={!valid || unchanged || mutation.isPending}>
                            {mutation.isPending ? <Spinner /> : <Rocket />}
                            {changing ? "Change" : "Set fix version"}
                        </Button>
                    )}
                </>
            }
        >
            {released ? (
                <p className="text-sm text-muted-foreground">
                    {describeError(409, "released", {})} It went out on {shortDay(build?.released_at)}.
                </p>
            ) : (
                <form
                    className="flex flex-col gap-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        submit();
                    }}
                >
                    <FormField label="Fix version" htmlFor="fix-version">
                        <Input id="fix-version" value={version} placeholder="1.4.32" autoComplete="off" onChange={(event) => setVersion(event.target.value)} />
                    </FormField>
                    {bundles && <ModField id="fix-mod" project={project} value={mod} onChange={setMod} />}
                </form>
            )}
            <ErrorNote error={mutation.error} />
        </InsetDialog>
    );
}

export function MarkBadDialog({ build, onClose }: { build: TestBuild | null; onClose: () => void }) {
    const [reason, setReason] = useState("");
    const { mutation, invalidate } = useBuildChange();

    useEffect(() => {
        setReason("");
        mutation.reset();
    }, [build?.id]);

    const tickets = build?.ticket_numbers?.length ? build.ticket_numbers : build?.ticket_number != null ? [build.ticket_number] : [];
    const batchSize = build?.batch_tickets ?? 0;
    const listed = tickets.length >= batchSize ? `: ${tickets.map((number) => `#${number}`).join(", ")}` : ".";

    const submit = () => {
        if (!build || !reason.trim()) return;
        mutation.mutate(
            { id: build.id, body: { bad: true, bad_reason: reason.trim() } },
            {
                onSuccess: () => {
                    toast(`${build.label} is marked bad. Its tickets got a note.`);
                    void invalidate("ticket", build.ticket_id);
                    onClose();
                },
            },
        );
    };

    return (
        <InsetDialog
            open={build !== null}
            onOpenChange={(open) => !open && onClose()}
            width={420}
            title={`Mark ${build?.label ?? "this build"} bad?`}
            description="Adds a note to every ticket that got it and notifies their owners."
            footer={
                <>
                    <Button size="sm" variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button size="sm" variant="destructive" onClick={submit} disabled={!reason.trim() || mutation.isPending}>
                        {mutation.isPending ? <Spinner /> : <Ban />}
                        Mark bad
                    </Button>
                </>
            }
        >
            <FormField label="Reason" htmlFor="bad-reason">
                <Textarea
                    id="bad-reason"
                    value={reason}
                    placeholder="Crashes on launch with Sodium 0.7. Use test2 instead."
                    maxLength={1000}
                    className="min-h-0 resize-none"
                    onChange={(event) => setReason(event.target.value)}
                />
            </FormField>
            {batchSize > 1 ? (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Inbox className="size-3 shrink-0" />
                    {`It went to ${batchSize} tickets in one send. All of them get the note${listed}`}
                </p>
            ) : (
                tickets.length > 0 && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Inbox className="size-3 shrink-0" />
                        {tickets.length === 1 ? "1 ticket got this build" : `${tickets.length} tickets got this build`}:{" "}
                        {tickets.map((number) => `#${number}`).join(", ")}
                    </p>
                )
            )}
            <ErrorNote error={mutation.error} />
        </InsetDialog>
    );
}

interface UploadTicket {
    id: string;
    upload_url: string;
    headers?: Record<string, string> | null;
}

async function sha256(file: File): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

type TicketPage = TicketSummary[] | ListPage<TicketSummary>;

function ticketsOf(data: TicketPage | undefined): TicketSummary[] {
    if (!data) return [];
    return Array.isArray(data) ? data : data.items ?? [];
}

function pickerLabel(ticket: TicketSummary): string {
    return `#${ticket.number}${ticket.contact_name ? ` · ${ticket.contact_name}` : ""}`;
}

function TicketPicker({
    id,
    projectId,
    value,
    label,
    onChange,
}: {
    id: string;
    projectId: string;
    value: string;
    label?: string;
    onChange: (ticket: TicketSummary) => void;
}) {
    const session = useSession();
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const [picked, setPicked] = useState<TicketSummary | null>(null);
    const q = useDebounced(typed, 300).trim();
    const found = useInfiniteQuery<TicketPage, Error, InfiniteData<TicketPage>, QueryKey, string | null>({
        queryKey: supportKey(session.env, "tickets", { build_project: projectId, status: OPEN_STATUSES, q, for: "test-build" }),
        queryFn: ({ pageParam }) =>
            supportRequest<TicketPage>(
                session,
                "GET",
                `/admin/support/tickets${query({ build_project: projectId, status: OPEN_STATUSES, q: q || undefined, cursor: pageParam ?? undefined })}`,
            ),
        initialPageParam: null,
        getNextPageParam: (last) => (Array.isArray(last) ? null : (last.next ?? null)),
        enabled: !!projectId,
        retry: (count, error) => !(error instanceof SupportError && error.status < 500) && count < 2,
    });
    const tickets = (found.data?.pages ?? []).flatMap(ticketsOf);

    useEffect(() => {
        if (!value && !q && tickets.length > 0) onChange(tickets[0]);
    }, [tickets.length, value, q]);

    const selected = picked?.id === value ? picked : tickets.find((ticket) => ticket.id === value);
    const shown = selected ? pickerLabel(selected) : value ? label : undefined;
    const choose = (ticket: TicketSummary) => {
        setPicked(ticket);
        onChange(ticket);
        setOpen(false);
        setTyped("");
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    id={id}
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    disabled={!projectId}
                    className="w-full justify-between px-2.5 font-normal"
                >
                    <span className={cn("truncate", !shown && "text-muted-foreground")}>
                        {shown ?? (found.isPending ? "Loading tickets…" : "Choose a ticket")}
                    </span>
                    <ChevronDown className="text-muted-foreground" />
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 max-w-[calc(100vw-2rem)] p-0">
                <Command shouldFilter={false}>
                    <CommandInput value={typed} onValueChange={setTyped} placeholder="Search by number or player" />
                    <CommandList>
                        <CommandGroup>
                            {tickets.map((ticket) => (
                                <CommandItem key={ticket.id} value={ticket.id} data-checked={ticket.id === value} onSelect={() => choose(ticket)}>
                                    <span className="truncate">{pickerLabel(ticket)}</span>
                                </CommandItem>
                            ))}
                            {found.hasNextPage && (
                                <CommandItem
                                    value="more"
                                    disabled={found.isFetchingNextPage}
                                    onSelect={() => void found.fetchNextPage()}
                                    className="justify-center text-muted-foreground"
                                >
                                    {found.isFetchingNextPage ? "Loading more…" : "Show more tickets"}
                                </CommandItem>
                            )}
                        </CommandGroup>
                        {found.isPending ? (
                            <div className="py-6 text-center text-sm text-muted-foreground">Loading tickets…</div>
                        ) : (
                            !tickets.length && <CommandEmpty>{q ? "No tickets match." : "No tickets for this project."}</CommandEmpty>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}

export interface UploadStart {
    ticketId?: string;
    ticketLabel?: string;
    projectId?: string;
}

export function UploadDialog({
    start,
    onClose,
    options,
    projects,
}: {
    start: UploadStart | null;
    onClose: () => void;
    options: { id: string; name: string }[];
    projects: Project[] | undefined;
}) {
    if (!start) return null;
    return <UploadForm start={start} onClose={onClose} options={options} projects={projects} />;
}

function UploadForm({
    start,
    onClose,
    options,
    projects,
}: {
    start: UploadStart;
    onClose: () => void;
    options: { id: string; name: string }[];
    projects: Project[] | undefined;
}) {
    const session = useSession();
    const invalidate = useInvalidateSupport();
    const [projectId, setProjectId] = useState(start.projectId ?? options[0]?.id ?? "");
    const [ticketId, setTicketId] = useState(start.ticketId ?? "");
    const [label, setLabel] = useState("");
    const [target, setTarget] = useState("");
    const [mod, setMod] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [hash, setHash] = useState<string | null>(null);
    const [hashing, setHashing] = useState(false);
    const picks = useRef(0);
    const [stage, setStage] = useState<"idle" | "creating" | "uploading">("idle");
    const [error, setError] = useState<unknown>(null);

    const project = projects?.find((candidate) => candidate.id === projectId);
    const bundles = isBundles(project);
    const tooBig = !!file && file.size > MAX_BYTES;
    const ready = !!file && !tooBig;
    const busy = stage !== "idle";
    const valid = !!projectId && !!ticketId && !!label.trim() && !!file && !!hash && !tooBig && (!bundles || !target.trim() || !!mod.trim());

    const pick = async (next: File | null) => {
        const run = ++picks.current;
        setFile(next);
        setHash(null);
        setHashing(false);
        setError(null);
        if (!next) return;
        if (!label.trim()) setLabel(next.name.replace(/\.(jar|zip)$/i, ""));
        if (next.size > MAX_BYTES) return;
        setHashing(true);
        try {
            const value = await sha256(next);
            if (run === picks.current) setHash(value);
        } catch {
            if (run === picks.current) setError(new Error("Couldn't work out the file's SHA-256. Try another browser."));
        } finally {
            if (run === picks.current) setHashing(false);
        }
    };

    const submit = async () => {
        if (!file || !hash) return;
        setError(null);
        try {
            setStage("creating");
            const created = await supportRequest<UploadTicket>(session, "POST", "/admin/support/test-builds", {
                ticket_id: ticketId,
                project_id: projectId,
                label: label.trim(),
                file_name: file.name,
                size_bytes: file.size,
                sha256: hash,
                target_version: target.trim() || undefined,
                mod_id: bundles && mod.trim() ? mod.trim() : undefined,
            });
            setStage("uploading");
            const response = await fetch(created.upload_url, { method: "PUT", headers: created.headers ?? undefined, body: file });
            if (!response.ok) throw new Error("The upload didn't finish. Try again.");
            await Promise.allSettled([invalidate("test-builds"), invalidate("ticket", ticketId)]);
            toast.success("Test build uploaded. The player gets a link to it.");
            onClose();
        } catch (caught) {
            setError(caught);
        } finally {
            setStage("idle");
        }
    };

    const fileId = "page-build-file";

    return (
        <InsetDialog
            open
            onOpenChange={(next) => !next && onClose()}
            width={440}
            title="Upload test build"
            footer={
                <>
                    <Button size="sm" variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button size="sm" onClick={() => void submit()} disabled={!valid || hashing || busy}>
                        {busy ? <Spinner /> : ready && <Upload />}
                        {stage === "uploading" ? "Uploading…" : "Upload and send"}
                    </Button>
                </>
            }
        >
            {ready && (
                <>
                    <div className="flex gap-2.5">
                        <FormField label="Ticket" htmlFor="page-build-ticket" className="flex-1">
                            <TicketPicker
                                id="page-build-ticket"
                                projectId={projectId}
                                value={ticketId}
                                label={start.ticketId === ticketId ? start.ticketLabel : undefined}
                                onChange={(ticket) => setTicketId(ticket.id)}
                            />
                        </FormField>
                        <FormField label="Project" htmlFor="page-build-project" className="flex-1">
                            <ProjectSelect
                                id="page-build-project"
                                value={projectId}
                                onChange={(value) => {
                                    setProjectId(value);
                                    setTicketId("");
                                }}
                                options={options}
                            />
                        </FormField>
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <div className="flex items-start gap-2.5">
                            <FormField label="Label" htmlFor="page-build-label" className="flex-1">
                                <Input id="page-build-label" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="polydium-1.4.31-test2" maxLength={128} />
                            </FormField>
                            <FormField label="Fix version" htmlFor="page-build-target" className="w-[120px] shrink-0">
                                <Input id="page-build-target" value={target} onChange={(event) => setTarget(event.target.value)} placeholder="1.4.32" />
                            </FormField>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Fix version is the release with the fix. You can set it later from Test builds. OneClient reverts nothing until it's set.
                        </p>
                    </div>
                    {target.trim() && <ModField id="page-build-mod" project={project} value={mod} onChange={setMod} />}
                </>
            )}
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
            <ErrorNote error={error} />
        </InsetDialog>
    );
}
