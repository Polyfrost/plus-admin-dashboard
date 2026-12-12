import { useMemo, useState } from "react";
import { CircleHelp, Clock } from "lucide-react";
import { toast } from "sonner";
import { supportRequest, ticketPath } from "@/lib/support/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { useStaff } from "@/components/support/queue/data";
import { useTicket } from "@/components/support/ticket/context";
import { StaffAvatar, TkBadge } from "@/components/support/ticket/ui";
import { useAction, useNow, useProjects } from "@/components/support/ticket/sidebar/common";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { shortDay } from "@/components/support/ticket/sidebar/ui";

interface Maintainer {
    id: number;
    name: string;
    away: boolean;
    awayUntil: string | null;
    awayNote: string | null;
}

export function EscalateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const { ticket } = useTicket();
    const action = useAction();
    const projects = useProjects();
    const staff = useStaff(open);
    const now = useNow();
    const [note, setNote] = useState("");

    const project = projects.data?.find((item) => item.id === ticket.project_ids[0]);
    const maintainers = useMemo<Maintainer[]>(() => {
        if (!project) return [];
        const members = staff.data?.items ?? [];
        return project.maintainer_ids.map((id, index) => {
            const member = members.find((item) => item.id === id);
            const awayUntil = member?.away_until && new Date(member.away_until).getTime() > now ? member.away_until : null;
            return {
                id,
                name: member?.name ?? project.maintainer_names?.[index] ?? `#${id}`,
                away: !!member?.away || !!awayUntil,
                awayUntil,
                awayNote: member?.away_note ?? null,
            };
        });
    }, [project, staff.data, now]);
    const notified = maintainers.find((item) => !item.away)?.id;

    const submit = async () => {
        const body = note.trim() ? { note: note.trim() } : {};
        const result = await action.run("escalate", (session) => supportRequest(session, "POST", ticketPath(ticket.id, "/escalate"), body));
        if (result.ok) {
            toast.success(project ? `Sent to the ${project.name} maintainers.` : "Sent to the project's maintainers.");
            setNote("");
            onOpenChange(false);
        }
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={onOpenChange}
            width={480}
            title="Needs dev"
            description="For one question only a developer can answer. Confirmed bugs go to a GitHub issue instead."
            footer={
                <>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button onClick={() => void submit()} disabled={action.busy !== null}>
                        {action.busy ? <Spinner /> : <CircleHelp />}
                        Escalate
                    </Button>
                </>
            }
        >
            <FormField label="Question" htmlFor="escalate-note" help="Saved as an internal note on the ticket.">
                <Textarea
                    id="escalate-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Is the HUD offset at GUI scale 3 intended? Screenshot and config attached."
                    maxLength={4000}
                    className="min-h-[72px]"
                    autoFocus
                />
            </FormField>
            {project && maintainers.length > 0 && (
                <div className="flex flex-col gap-1.5">
                    <span className="text-sm leading-5 font-medium">{project.name} maintainers, in order</span>
                    {maintainers.map((item) => (
                        <div key={item.id} className="flex items-center gap-2 text-[13px] leading-5">
                            <span className="relative inline-flex">
                                <StaffAvatar name={item.name} size={20} />
                                <span
                                    aria-hidden
                                    className={cn(
                                        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-popover",
                                        item.away ? "bg-amber-500" : "bg-emerald-500",
                                    )}
                                />
                            </span>
                            <span>{item.name}</span>
                            {item.away ? (
                                <span className="text-xs text-muted-foreground" title={item.awayNote ?? undefined}>
                                    {item.awayUntil ? `Away until ${shortDay(item.awayUntil)}, skipped` : "Away, skipped"}
                                </span>
                            ) : item.id === notified ? (
                                <TkBadge tone="blue">Notified</TkBadge>
                            ) : null}
                        </div>
                    ))}
                </div>
            )}
            {project && maintainers.length === 0 && (
                <span className="text-xs text-muted-foreground">{project.name} has no maintainers yet, so nobody gets notified.</span>
            )}
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="size-3" />
                Your auto-release clock pauses while this is escalated.
            </span>
            <ErrorNote error={action.error} />
        </InsetDialog>
    );
}
