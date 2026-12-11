import { Archive } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { useUpdateIncident } from "@/components/support/incidents/parts";
import type { IncidentView } from "@/components/support/incidents/fields";

export function CloseIncidentDialog({
    incident,
    open,
    onOpenChange,
}: {
    incident: IncidentView;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const update = useUpdateIncident();
    const close = (value: boolean) => {
        if (!value) update.reset();
        onOpenChange(value);
    };

    return (
        <InsetDialog
            open={open}
            onOpenChange={close}
            title="Close this incident?"
            description="It moves to Closed. Every attached ticket has to be resolved or detached first."
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={() => close(false)}>
                        Cancel
                    </Button>
                    <Button
                        size="sm"
                        disabled={update.isPending}
                        onClick={() =>
                            update.mutate(
                                { id: incident.id, body: { status: "closed" } },
                                {
                                    onSuccess: () => {
                                        toast.success("Incident closed.");
                                        close(false);
                                    },
                                },
                            )
                        }
                    >
                        {update.isPending ? <Spinner /> : <Archive />}
                        Close incident
                    </Button>
                </>
            }
        >
            {!!incident.unresolved_count && !update.error && (
                <p className="text-sm text-amber-700 dark:text-amber-300">
                    {incident.unresolved_count === 1 ? "1 ticket isn't" : `${incident.unresolved_count} tickets aren't`} resolved yet.
                </p>
            )}
            <ErrorNote error={update.error} />
        </InsetDialog>
    );
}
