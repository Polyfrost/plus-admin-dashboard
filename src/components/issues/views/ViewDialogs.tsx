import { useState } from "react";
import { BookmarkPlus, Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteView, saveView, updateView, useIssueFacets, useViewMutation, type IssueFilters, type IssueSort, type SavedView } from "@/lib/issues-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { FormField } from "@/components/support/ticket/sidebar/fields";
import { Token } from "@/components/support/issues/parts";
import { AdaptiveDialog } from "@/components/support/tools/mobile";
import { BAND_LABELS, SEVERITY_LABELS, SORT_LABELS } from "@/components/issues/parts";

export type NameMode = "save" | "copy" | "rename";

const TITLES: Record<NameMode, string> = {
    save: "Save view",
    copy: "Save a copy",
    rename: "Rename view",
};

const SOURCE_LABELS = { support: "From support", external: "Not from support" } as const;

export function describeFilters(filters: IssueFilters, sort: IssueSort, projectName: (slug: string) => string = (slug) => slug): string[] {
    const parts: string[] = [];
    parts.push(filters.state === "all" ? "Open and closed" : filters.state === "closed" ? "Closed" : "Open");
    if (filters.project?.length) parts.push(`${filters.project.length === 1 ? "Project" : "Projects"}: ${filters.project.map(projectName).join(", ")}`);
    if (filters.repo?.length) parts.push(`Repos: ${filters.repo.join(", ")}`);
    if (filters.band?.length) parts.push(filters.band.map((band) => BAND_LABELS[band]).join(", "));
    if (filters.severity?.length) parts.push(filters.severity.map((severity) => SEVERITY_LABELS[severity]).join(", "));
    if (filters.data_loss) parts.push("Data loss");
    if (filters.assignee?.length) parts.push(`Assignee: ${filters.assignee.map((login) => (login === "me" ? "you" : login === "none" ? "nobody" : login)).join(", ")}`);
    if (filters.source?.length) parts.push(filters.source.map((source) => SOURCE_LABELS[source]).join(", "));
    if (filters.q) parts.push(`Search: ${filters.q}`);
    parts.push(`Sort: ${SORT_LABELS[sort]}`);
    return parts;
}

export function NameDialog({
    mode,
    view,
    filters,
    sort,
    onClose,
    onSaved,
}: {
    mode: NameMode;
    view: SavedView | undefined;
    filters: IssueFilters;
    sort: IssueSort;
    onClose: () => void;
    onSaved: (saved: SavedView | undefined, name: string) => void;
}) {
    const [name, setName] = useState(mode === "rename" ? (view?.name ?? "") : mode === "copy" && view ? `${view.name} (copy)` : "");
    const save = useViewMutation<{ name: string }, SavedView | undefined>((session, input) => {
        if (mode === "rename" && view) return updateView(session, view.slug, { name: input.name, filters: view.filters, sort: view.sort });
        return saveView(session, { name: input.name, filters, sort });
    });
    const facets = useIssueFacets();
    const projectName = (slug: string) => facets.data?.projects.find((project) => project.slug === slug)?.name ?? slug;
    const trimmed = name.trim();
    const shown = mode === "rename" && view ? describeFilters(view.filters, view.sort, projectName) : describeFilters(filters, sort, projectName);
    const submit = () => {
        if (!trimmed || save.isPending) return;
        save.mutate(
            { name: trimmed },
            {
                onSuccess: (saved) => {
                    toast.success(mode === "rename" ? `Renamed to ${trimmed}.` : `Saved ${trimmed}.`);
                    onSaved(saved, trimmed);
                },
            },
        );
    };

    return (
        <AdaptiveDialog
            open
            onOpenChange={(open) => !open && !save.isPending && onClose()}
            width={420}
            title={TITLES[mode]}
            description={
                mode === "rename"
                    ? "Anyone with the link keeps it. Only the name changes."
                    : mode === "copy"
                      ? "Saves these filters as your own view, so you can change them."
                      : "Saves the filters and sort you have now. Anyone who opens the link sees issues they're allowed to see."
            }
            footer={
                <>
                    <Button variant="outline" disabled={save.isPending} onClick={onClose}>
                        Cancel
                    </Button>
                    <Button disabled={!trimmed || save.isPending} onClick={submit}>
                        {save.isPending ? <Spinner /> : mode === "rename" ? <Check /> : <BookmarkPlus />}
                        {mode === "rename" ? "Rename" : "Save"}
                    </Button>
                </>
            }
        >
            <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <FormField label="Name" htmlFor="view-name">
                    <Input id="view-name" value={name} maxLength={80} placeholder="My P0 crashes" onChange={(event) => setName(event.target.value)} />
                </FormField>
                <FormField label="Filters">
                    <div className="flex flex-wrap gap-1.5">
                        {shown.map((part) => (
                            <Token key={part}>{part}</Token>
                        ))}
                    </div>
                </FormField>
                <ErrorNote error={save.error} />
            </form>
        </AdaptiveDialog>
    );
}

export function DeleteViewDialog({ view, onClose, onDeleted }: { view: SavedView; onClose: () => void; onDeleted: () => void }) {
    const remove = useViewMutation<string>((session, slug) => deleteView(session, slug));
    return (
        <InsetDialog
            open
            onOpenChange={(open) => !open && !remove.isPending && onClose()}
            width={420}
            autoFocus={false}
            title="Delete this view?"
            description={`${view.name} goes away for everyone, and its link stops working.`}
            footer={
                <>
                    <Button variant="outline" disabled={remove.isPending} onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        variant="destructive"
                        disabled={remove.isPending}
                        onClick={() =>
                            remove.mutate(view.slug, {
                                onSuccess: () => {
                                    toast.success("View deleted.");
                                    onDeleted();
                                },
                            })
                        }
                    >
                        {remove.isPending ? <Spinner /> : <Trash2 />}
                        Delete
                    </Button>
                </>
            }
        >
            {remove.error && <ErrorNote error={remove.error} />}
        </InsetDialog>
    );
}
