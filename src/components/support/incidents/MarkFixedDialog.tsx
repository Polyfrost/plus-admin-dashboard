import { useState } from "react";
import { Check, Info, Package } from "lucide-react";
import { toast } from "sonner";
import { query, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import type { Project } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useIsMobile } from "@/hooks/use-mobile";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { PhoneSheet } from "@/components/support/tools/mobile";
import {
    FormField,
    findProject,
    isBundles,
    issueLabel,
    useProjectList,
    type FixPreview,
    type IncidentFix,
    type IncidentView,
} from "@/components/support/incidents/fields";

function defaultMessage(name: string | null, version: string): string {
    if (!version) return "It's fixed. Reply here if you still see it.";
    return `Fixed in ${name ? `${name} ` : ""}${version}. Update and it should be gone. Reply here if it isn't.`;
}

function issueNumber(url: string | null | undefined): string | null {
    const label = issueLabel(url);
    const match = label ? /#\d+$/.exec(label) : null;
    return match ? match[0] : label;
}

export function MarkFixedDialog({
    open,
    onOpenChange,
    incident,
    project,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    incident: IncidentView;
    project: Project | undefined;
}) {
    return open ? <Body incident={incident} project={project} onDone={() => onOpenChange(false)} /> : null;
}

function Body({ incident, project, onDone }: { incident: IncidentView; project: Project | undefined; onDone: () => void }) {
    const { projects } = useProjectList();
    const [projectId, setProjectId] = useState(project?.id ?? incident.project_id ?? "");
    const picked = findProject(projects, projectId) ?? project;
    const bundles = isBundles(picked);
    const [version, setVersion] = useState(incident.suggested_version ?? "");
    const [modId, setModId] = useState(incident.fixed_mod_id ?? "");
    const [message, setMessage] = useState(defaultMessage(picked?.name ?? null, (incident.suggested_version ?? "").trim()));
    const [edited, setEdited] = useState(false);

    const subjectFor = (target: Project | undefined, mod: string) => (isBundles(target) ? mod || null : target?.name ?? null);

    const refresh = (nextVersion: string, nextMod: string, target: Project | undefined = picked) => {
        if (edited) return;
        setMessage(defaultMessage(subjectFor(target, nextMod), nextVersion.trim()));
    };

    const fix = useSupportMutation(
        async (session, { project_id, ...body }: IncidentFix & { project_id?: string }) => {
            if (project_id) await supportRequest(session, "PUT", `/admin/support/incidents/${incident.id}`, { project_id });
            return supportRequest(session, "POST", `/admin/support/incidents/${incident.id}/fix`, body);
        },
        [["incidents"], ["incident", incident.id], ["tickets"], ["feed"]],
    );

    const trimmed = version.trim();
    const needsMod = bundles && !!trimmed && !modId.trim();
    const valid = !!message.trim() && !needsMod;

    const preview = useSupportQuery<FixPreview>(
        ["incident", incident.id, "fix-preview", trimmed, projectId, modId],
        trimmed && !needsMod
            ? `/admin/support/incidents/${incident.id}/fix-preview${query({ version: trimmed, project_id: projectId || null, mod_id: bundles ? modId.trim() : null })}`
            : null,
        { staleTime: 30_000 },
    );

    const submit = () => {
        const body: IncidentFix & { project_id?: string } = { fix_message: message.trim() };
        if (trimmed) body.version = trimmed;
        if (bundles && modId.trim()) body.mod_id = modId.trim();
        if (projectId && projectId !== incident.project_id) body.project_id = projectId;
        fix.mutate(body, {
            onSuccess: () => {
                toast.success(trimmed ? "Marked fixed. Tickets get the message as the version reaches each player." : "Marked fixed. Every ticket gets the message now.");
                onDone();
            },
        });
    };

    const mobile = useIsMobile();
    const issue = issueNumber(incident.github_issue_url);
    const mods = picked?.mod_ids ?? [];
    const subject = subjectFor(picked, modId);

    const reach = (() => {
        if (!trimmed) {
            return {
                title: "Everyone gets it now",
                detail: "With no version, every linked ticket gets the fix message now. Use this for outages and fixes on our side.",
            };
        }
        if (preview.data) {
            const { now, later } = preview.data;
            const title =
                later === 0
                    ? `${now === 1 ? "1 player gets" : `${now} players get`} it now`
                    : now === 0
                      ? `${later === 1 ? "1 player gets" : `${later} players get`} it later`
                      : `${now === 1 ? "1 player gets" : `${now} players get`} it now, ${later} later`;
            return { title, detail: preview.data.detail ?? null };
        }
        return {
            title: `Each player gets it once ${subject ? `${subject} ` : ""}${trimmed} reaches them`,
            detail: "The release check runs every 30 minutes.",
        };
    })();

    const phoneReach = (() => {
        if (!trimmed) return "Every linked ticket gets the fix message now.";
        if (preview.data) {
            const { now, later } = preview.data;
            const first = now === 0 ? null : `${now} ${now === 1 ? "player gets" : "players get"} it now.`;
            const second = later === 0 ? null : `${later} ${later === 1 ? "gets" : "get"} it when ${trimmed} reaches them.`;
            return [first, second].filter(Boolean).join(" ");
        }
        return `Each player gets it once ${trimmed} reaches them.`;
    })();
    const count = incident.ticket_count;

    const footer = (
        <>
            <Button variant="outline" onClick={onDone}>
                Cancel
            </Button>
            <Button onClick={submit} disabled={!valid || fix.isPending}>
                {fix.isPending ? <Spinner /> : <Check />}
                Mark fixed
            </Button>
        </>
    );

    const content = (
        <>
            <div className="flex min-w-0 flex-col gap-3 md:gap-4">
                <div className="flex gap-2 md:gap-2.5">
                    <FormField label="Version" htmlFor="fix-version" className="w-[110px] shrink-0 md:w-[140px]">
                        <Input
                            id="fix-version"
                            value={version}
                            placeholder="Optional"
                            autoFocus
                            onChange={(event) => {
                                setVersion(event.target.value);
                                refresh(event.target.value, modId);
                            }}
                        />
                    </FormField>
                    <FormField label="Project" htmlFor="fix-project" className="flex-1">
                        <Select
                            value={projectId || undefined}
                            onValueChange={(value) => {
                                setProjectId(value);
                                const next = findProject(projects, value);
                                setModId("");
                                refresh(version, "", next);
                            }}
                        >
                            <SelectTrigger id="fix-project" className="w-full">
                                <SelectValue placeholder="No project" />
                            </SelectTrigger>
                            <SelectContent>
                                {projects
                                    .filter((item) => !item.archived || item.id === projectId)
                                    .map((item) => (
                                        <SelectItem key={item.id} value={item.id}>
                                            {item.name}
                                        </SelectItem>
                                    ))}
                            </SelectContent>
                        </Select>
                    </FormField>
                </div>
                {bundles && (
                    <FormField label="Mod" htmlFor="fix-mod" error={needsMod ? "Pick the bundled mod the fix is in." : undefined}>
                        {mods.length > 0 ? (
                            <Select
                                value={modId || undefined}
                                onValueChange={(value) => {
                                    setModId(value);
                                    refresh(version, value);
                                }}
                            >
                                <SelectTrigger id="fix-mod" className="w-full">
                                    <SelectValue placeholder="Pick a mod" />
                                </SelectTrigger>
                                <SelectContent>
                                    {mods.map((mod) => (
                                        <SelectItem key={mod} value={mod}>
                                            {mod}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : (
                            <Input
                                id="fix-mod"
                                value={modId}
                                placeholder="Mod ID, like sodium"
                                onChange={(event) => {
                                    setModId(event.target.value);
                                    refresh(version, event.target.value);
                                }}
                            />
                        )}
                    </FormField>
                )}
                <FormField label="Fix message" htmlFor="fix-message">
                    <Textarea
                        id="fix-message"
                        value={message}
                        maxLength={4000}
                        className="min-h-0 max-md:text-[13px]"
                        onChange={(event) => {
                            setMessage(event.target.value);
                            setEdited(true);
                        }}
                    />
                </FormField>
                {mobile ? (
                    <p className="text-xs leading-4 text-muted-foreground">{phoneReach}</p>
                ) : (
                    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 rounded-lg border bg-card px-2.5 py-2 text-sm">
                        <Package className="mt-0.5 size-4 text-primary" aria-hidden />
                        <p className="font-medium">{reach.title}</p>
                        {reach.detail && <p className="col-start-2 text-[13px] text-muted-foreground">{reach.detail}</p>}
                    </div>
                )}
                {issue && !mobile && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Info className="size-3 shrink-0" aria-hidden />
                        These tickets skip {issue}'s release watch, so nobody hears twice.
                    </p>
                )}
            </div>
            <ErrorNote error={fix.error} />
            </>
    );

    const title = "Mark fixed";
    const description = "Each linked ticket gets the fix message when the version reaches that player, then moves to Resolved as known issue.";

    if (mobile) {
        return (
            <PhoneSheet
                open
                onOpenChange={(value) => !value && onDone()}
                title={title}
                description={`Each of the ${typeof count === "number" ? `${count} ` : ""}tickets gets the fix message when the version reaches that player, then moves to Resolved as known issue.`}
                footer={footer}
            >
                {content}
            </PhoneSheet>
        );
    }

    return (
        <InsetDialog open onOpenChange={(value) => !value && onDone()} width={480} align="end" offset={80} title={title} description={description} footer={footer}>
            {content}
        </InsetDialog>
    );
}
