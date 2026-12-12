import { useState } from "react";
import { Rocket } from "lucide-react";
import { toast } from "sonner";
import { supportRequest, useSupportMutation } from "@/lib/support/api";
import type { SupportAccess } from "@/lib/support/access";
import type { Project } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { FormField } from "@/components/support/incidents/fields";

export function canShip(project: Project, access: SupportAccess): boolean {
    return (
        project.release_source === "none" &&
        !project.archived &&
        (access.manage || (access.dev && access.userId !== null && project.maintainer_ids.includes(access.userId)))
    );
}

export function ShippedDialog({ project, onClose }: { project: Project | null; onClose: () => void }) {
    const [version, setVersion] = useState("");
    const shipped = useSupportMutation(
        (session, input: { id: string; version: string }) =>
            supportRequest(session, "POST", `/admin/support/projects/${input.id}/shipped`, { version: input.version }),
        [["projects"], ["incidents"], ["incident"], ["tickets"], ["feed"], ["needs-you"]],
    );

    const close = () => {
        setVersion("");
        shipped.reset();
        onClose();
    };

    const submit = () => {
        if (!project || !version.trim()) return;
        shipped.mutate(
            { id: project.id, version: version.trim() },
            {
                onSuccess: () => {
                    toast.success(`Marked ${project.name} ${version.trim()} as shipped.`);
                    close();
                },
            },
        );
    };

    return (
        <Dialog open={project !== null} onOpenChange={(open) => !open && close()}>
            <DialogContent className="sm:max-w-sm">
                {project && (
                    <>
                        <DialogHeader>
                            <DialogTitle>Shipped now</DialogTitle>
                            <DialogDescription>
                                {project.name} has no release check. Tell support which version is out, and every release watch, release snooze and
                                incident fix waiting on it goes out.
                            </DialogDescription>
                        </DialogHeader>
                        <FormField label="Version" htmlFor="shipped-version">
                            <Input
                                id="shipped-version"
                                value={version}
                                autoFocus
                                onChange={(event) => setVersion(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter") submit();
                                }}
                            />
                        </FormField>
                        <p className="text-xs text-muted-foreground">Players waiting on it get: "It's fixed. Reply here if you still see it."</p>
                        <ErrorNote error={shipped.error} />
                        <DialogFooter>
                            <Button variant="outline" onClick={close}>
                                Cancel
                            </Button>
                            <Button onClick={submit} disabled={!version.trim() || shipped.isPending}>
                                {shipped.isPending ? <Spinner /> : <Rocket />}
                                Shipped now
                            </Button>
                        </DialogFooter>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
