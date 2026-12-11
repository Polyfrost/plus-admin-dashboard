import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Bookmark, BookmarkPlus, Check, ChevronDown, CircleDot, CopyPlus, FileText, Inbox, Info, Link2, ListTodo, Pencil, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useMe } from "@/lib/session";
import { Perm, hasAny } from "@/lib/permissions";
import { updateView, useIssueAccess, useIssueFacets, useViewMutation, type SavedView } from "@/lib/issues-api";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/support/shared";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { IssuesSearch } from "@/components/issues/search";
import {
    BUILT_IN_NAMES,
    BUILT_IN_SLUGS,
    DEFAULT_VIEW,
    canEditView,
    hasOwnFilters,
    isBuiltIn,
    savableFilters,
    useActiveView,
    useMyProjects,
    viewLink,
    type BuiltInSlug,
} from "@/components/issues/views/common";
import { DeleteViewDialog, NameDialog, type NameMode } from "@/components/issues/views/ViewDialogs";

const ICONS: Record<BuiltInSlug, ReactNode> = {
    "needs-you": <Inbox />,
    next: <ListTodo />,
    "all-open": <CircleDot />,
    drafts: <FileText />,
};

function Count({ value }: { value: number }) {
    return (
        <span className="inline-flex h-[18px] shrink-0 items-center rounded-full bg-muted px-1.5 text-xs font-normal text-muted-foreground tabular-nums">
            {value}
        </span>
    );
}

export function ViewsMenu({ search }: { search: IssuesSearch }) {
    const access = useIssueAccess();
    const permissions = useMe().data?.permissions ?? 0n;
    const seesDrafts = hasAny(permissions, Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT | Perm.SUPPORT_DEV);
    const { items, slug: activeSlug, view: current } = useActiveView(search, !access.asksOnly);
    const facets = useIssueFacets(undefined, !access.asksOnly);
    const navigate = useNavigate();
    const [naming, setNaming] = useState<NameMode | null>(null);
    const [deleting, setDeleting] = useState<SavedView | null>(null);
    const mine = useMyProjects(facets.data);
    const myProjects = mine.map((project) => project.slug);
    const saveChanges = useViewMutation<SavedView>((session, view) => {
        const next = savableFilters(view, search, myProjects);
        return updateView(session, view.slug, { name: view.name, ...next });
    });

    const explicit = hasOwnFilters(search);
    const saved = items.filter((view) => !view.built_in);
    const builtIns = BUILT_IN_SLUGS.filter(
        (slug) => (!access.asksOnly || slug === "needs-you" || slug === "drafts") && (slug !== "drafts" || seesDrafts || activeSlug === "drafts"),
    );
    const needsYou = items.find((view) => view.slug === "needs-you")?.needs_you_count;
    const editable = canEditView(current, access);
    const savedCurrent = !!current && !current.built_in;
    const label = current?.name ?? (isBuiltIn(activeSlug) ? BUILT_IN_NAMES[activeSlug] : activeSlug ? "Saved view" : "Custom filters");
    const projectName = (slug: string) =>
        facets.data?.projects.find((project) => project.slug === slug)?.name ?? mine.find((project) => project.slug === slug)?.name ?? slug;
    const nextFilters = items.find((view) => view.slug === "next")?.filters;
    const nextProjects = nextFilters?.project?.length ? nextFilters.project : nextFilters?.my_projects ? myProjects : [];
    const { filters, sort } = savableFilters(current, search, myProjects);

    const open = (slug: string) => navigate({ to: "/issues", search: { view: slug } });
    const copyLink = () => {
        const target = activeSlug ? viewLink(activeSlug) : window.location.href;
        navigator.clipboard.writeText(target).then(
            () => toast.success("Link copied."),
            () => toast.error("Couldn't copy the link."),
        );
    };

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-7 max-w-full min-w-0 gap-1.5 text-[13px]" aria-label={`View: ${label}`}>
                        {isBuiltIn(activeSlug) ? ICONS[activeSlug] : <Bookmark />}
                        <span className="truncate">{label}</span>
                        {explicit && search.view && <span aria-label="Changed" className="size-1.5 shrink-0 rounded-full bg-primary" />}
                        {activeSlug === "needs-you" && !!needsYou && <Count value={needsYou} />}
                        {saveChanges.isPending ? <Spinner className="size-3.5" /> : <ChevronDown className="text-muted-foreground" />}
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-[288px] max-w-[calc(100vw-2rem)]">
                    <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Views</DropdownMenuLabel>
                    {builtIns.map((slug) => {
                        const name = items.find((view) => view.slug === slug)?.name ?? BUILT_IN_NAMES[slug];
                        const hint = slug === "next" && nextProjects.length > 0 ? `Your projects: ${nextProjects.map(projectName).join(", ")}` : null;
                        return (
                            <DropdownMenuItem key={slug} onSelect={() => open(slug)} className={cn(hint && "items-start")}>
                                <span className={cn("flex", hint && "pt-0.5")}>{ICONS[slug]}</span>
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate">{name}</span>
                                    {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
                                </span>
                                {slug === "needs-you" && !!needsYou && <Count value={needsYou} />}
                                <Check className={cn("size-3.5", activeSlug !== slug && "invisible")} />
                            </DropdownMenuItem>
                        );
                    })}
                    {(saved.length > 0 || access.canSave) && (
                        <>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Your views</DropdownMenuLabel>
                            {saved.map((view) => (
                                <DropdownMenuItem key={view.slug} onSelect={() => open(view.slug)}>
                                    <Bookmark />
                                    <span className="flex-1 truncate">{view.name}</span>
                                    <Check className={cn("size-3.5", activeSlug !== view.slug && "invisible")} />
                                </DropdownMenuItem>
                            ))}
                            {saved.length === 0 && <p className="px-1.5 py-1 text-sm text-muted-foreground">Views you save show up here.</p>}
                        </>
                    )}
                    <DropdownMenuSeparator />
                    {access.canSave && activeSlug !== "drafts" && (
                        <>
                            {savedCurrent && editable && explicit && (
                                <DropdownMenuItem
                                    disabled={saveChanges.isPending}
                                    onSelect={() =>
                                        current &&
                                        saveChanges.mutate(current, {
                                            onSuccess: () => {
                                                toast.success(`Saved changes to ${current.name}.`);
                                                open(current.slug);
                                            },
                                            onError: (error) => toast.error(error.message),
                                        })
                                    }
                                >
                                    <Save />
                                    Save changes
                                </DropdownMenuItem>
                            )}
                            {savedCurrent && !editable ? (
                                <DropdownMenuItem onSelect={() => setNaming("copy")}>
                                    <CopyPlus />
                                    Save a copy…
                                </DropdownMenuItem>
                            ) : (
                                <DropdownMenuItem onSelect={() => setNaming("save")}>
                                    <BookmarkPlus />
                                    {savedCurrent ? "Save as a new view…" : "Save view…"}
                                </DropdownMenuItem>
                            )}
                            {savedCurrent && editable && (
                                <>
                                    <DropdownMenuItem onSelect={() => setNaming("rename")}>
                                        <Pencil />
                                        Rename…
                                    </DropdownMenuItem>
                                    <DropdownMenuItem variant="destructive" onSelect={() => current && setDeleting(current)}>
                                        <Trash2 />
                                        Delete…
                                    </DropdownMenuItem>
                                </>
                            )}
                        </>
                    )}
                    <DropdownMenuItem onSelect={copyLink}>
                        <Link2 />
                        Copy link
                    </DropdownMenuItem>
                    {access.readOnly && (
                        <>
                            <DropdownMenuSeparator />
                            <p className="flex items-start gap-1.5 px-1.5 py-1 text-xs text-muted-foreground">
                                <Info className="mt-px size-3.5 shrink-0" />
                                You can open any view. Saving views needs View issues.
                            </p>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
            {naming && (
                <NameDialog
                    mode={naming}
                    view={current}
                    filters={filters}
                    sort={sort}
                    onClose={() => setNaming(null)}
                    onSaved={(view) => {
                        setNaming(null);
                        if (view?.slug) open(view.slug);
                    }}
                />
            )}
            {deleting && (
                <DeleteViewDialog
                    view={deleting}
                    onClose={() => setDeleting(null)}
                    onDeleted={() => {
                        setDeleting(null);
                        if (activeSlug === deleting.slug) open(DEFAULT_VIEW);
                    }}
                />
            )}
        </>
    );
}
