import { useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Search, Trash2 } from "lucide-react";
import { PERMISSIONS, Perm } from "@/lib/permissions";
import { toggleRange } from "@/lib/selection";
import { cn } from "@/lib/utils";
import { buttonVariants, Button } from "@/components/ui/button";
import { Badge as UiBadge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Collapsible } from "radix-ui";
import {
    Table as UiTable,
    TableBody,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * The building blocks the store, events, access and player pages share,
 * styled with shadcn/ui.
 */

export function Panel({
    title,
    description,
    actions,
    children,
}: {
    title: string;
    description?: ReactNode;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
                    {description && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>}
                </div>
                {actions}
            </div>
            {children}
        </section>
    );
}

/** A bordered surface for a form or group of controls. */
export function Surface({ className, children }: { className?: string; children: ReactNode }) {
    return <div className={cn("flex flex-col gap-4 rounded-xl border bg-card p-4", className)}>{children}</div>;
}

export function Field({
    label,
    help,
    children,
    className,
}: {
    label: ReactNode;
    help?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <label className={cn("flex min-w-40 flex-1 flex-col gap-1.5 text-sm", className)}>
            <span className="font-medium">{label}</span>
            {children}
            {help && <span className="text-xs text-muted-foreground">{help}</span>}
        </label>
    );
}

/** For native `<input>`, `<select>` and `<textarea>`; matches shadcn's Input. */
export const inputClass =
    "min-h-9 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive dark:bg-input/30 [&>option]:bg-popover";

export function Toggle({
    label,
    checked,
    onChange,
    description,
}: {
    label: ReactNode;
    checked: boolean;
    onChange: (next: boolean) => void;
    description?: ReactNode;
}) {
    const id = useId();
    return (
        <div className="flex items-start gap-3">
            <Switch id={id} checked={checked} onCheckedChange={onChange} className="mt-0.5" />
            <label htmlFor={id} className="text-sm">
                {label}
                {description && <span className="block text-xs text-muted-foreground">{description}</span>}
            </label>
        </div>
    );
}

/** The exact body a form sends, for fields with non-obvious units. Collapsed by default. */
export function PayloadPreview({ body, target = "the backend" }: { body: unknown; target?: string }) {
    return (
        <Collapsible.Root className="group/payload flex flex-col gap-2">
            <Collapsible.Trigger className="flex w-fit items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                <ChevronDown className="size-3.5 transition-transform group-data-[state=closed]/payload:-rotate-90" />
                Request {target} will receive
            </Collapsible.Trigger>
            <Collapsible.Content>
                <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs text-muted-foreground">
                    {JSON.stringify(body, null, 2)}
                </pre>
            </Collapsible.Content>
        </Collapsible.Root>
    );
}

export function ErrorBanner({ error }: { error: unknown }) {
    if (!error) return null;
    return (
        <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription className="whitespace-pre-wrap">{(error as Error).message}</AlertDescription>
        </Alert>
    );
}

export function DeleteButton({
    onDelete,
    pending,
    label = "Delete",
}: {
    onDelete: () => void;
    pending: boolean;
    label?: string;
}) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={onDelete}
                    disabled={pending}
                    aria-label={label}
                    className="text-muted-foreground hover:text-destructive"
                >
                    <Trash2 />
                </Button>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
        </Tooltip>
    );
}

/** Rows are plain `<tr>`/`<td>`; cells get padding from here. */
export function Table({
    headers,
    children,
    empty,
    emptyText = "Nothing here yet.",
}: {
    headers: string[];
    children: ReactNode;
    empty: boolean;
    emptyText?: string;
}) {
    if (empty) {
        return (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{emptyText}</p>
        );
    }
    return (
        <div className="overflow-hidden rounded-xl border">
            <UiTable className="[&_td]:px-3 [&_td]:py-2.5 [&_td]:align-middle [&_tbody_tr]:border-b [&_tbody_tr:last-child]:border-0 [&_tbody_tr:hover]:bg-muted/40">
                <TableHeader className="bg-muted/40">
                    <TableRow>
                        {headers.map((header, index) => (
                            <TableHead key={index} className="px-3">
                                {header || <span className="sr-only">Actions</span>}
                            </TableHead>
                        ))}
                    </TableRow>
                </TableHeader>
                <TableBody>{children}</TableBody>
            </UiTable>
        </div>
    );
}

export interface CheckItem<K> {
    id: K;
    label: string;
    hint?: string;
}

/**
 * A searchable multi-select list. Shift-click selects a range, like a file
 * manager; the search box appears once the list is long.
 */
export function CheckList<K extends string | number>({
    items,
    selected,
    onChange,
    empty = "Nothing to pick from.",
}: {
    items: CheckItem<K>[];
    selected: K[];
    onChange: (next: K[]) => void;
    empty?: string;
}) {
    const [search, setSearch] = useState("");
    const anchor = useRef<K | null>(null);
    const needle = search.trim().toLowerCase();
    const shown = needle
        ? items.filter((item) => `${item.label} ${item.hint ?? ""} ${item.id}`.toLowerCase().includes(needle))
        : items;
    const order = shown.map((item) => item.id);
    const allShown = shown.length > 0 && shown.every((item) => selected.includes(item.id));

    if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>;

    return (
        <div className="flex flex-col gap-2">
            {items.length > 8 && (
                <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                        type="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder={`Search ${items.length}…`}
                        aria-label="Filter the list"
                        className={cn(inputClass, "pl-8")}
                    />
                </div>
            )}
            <div
                role="group"
                className="flex max-h-64 flex-col overflow-y-auto rounded-lg border bg-background/40 p-1"
            >
                {shown.map((item) => (
                    <label
                        key={item.id}
                        // On the label, not the box: a click anywhere on the row (or Space on
                        // the box, which bubbles here) toggles once and keeps the shift key.
                        onClick={(event) => {
                            event.preventDefault();
                            onChange(toggleRange(order, selected, item.id, event.shiftKey, anchor.current));
                            anchor.current = item.id;
                        }}
                        className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm select-none hover:bg-accent has-[[data-state=checked]]:bg-primary/10"
                    >
                        <Checkbox checked={selected.includes(item.id)} />
                        <span className="truncate">{item.label}</span>
                        {item.hint && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{item.hint}</span>}
                    </label>
                ))}
                {!shown.length && <p className="px-2 py-1.5 text-sm text-muted-foreground">No matches.</p>}
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span aria-live="polite">{selected.length} selected</span>
                <span className="hidden sm:inline">Shift-click to select a range</span>
                <button
                    type="button"
                    className="ml-auto text-primary hover:underline disabled:opacity-50"
                    disabled={!shown.length}
                    onClick={() =>
                        onChange(
                            allShown
                                ? selected.filter((id) => !order.includes(id))
                                : [...new Set([...selected, ...order])],
                        )
                    }
                >
                    {allShown ? "Clear" : "Select"} {needle ? "matches" : "all"}
                </button>
            </div>
        </div>
    );
}

/**
 * A small cover image. Hovering or focusing swaps in the animated preview;
 * the cover is hidden meanwhile because the preview is transparent.
 */
export function Thumb({
    cover,
    preview,
    className,
}: {
    cover: string | null | undefined;
    preview?: string | null;
    className?: string;
}) {
    return (
        <div className={cn("group/thumb relative size-12 shrink-0 overflow-hidden rounded-md bg-muted", className)}>
            {cover && (
                <img
                    src={cover}
                    alt=""
                    loading="lazy"
                    className={cn(
                        "size-full object-contain",
                        preview && "group-hover/thumb:invisible group-focus-visible/tile:invisible group-hover/tile:invisible",
                    )}
                />
            )}
            {preview && (
                <img
                    src={preview}
                    alt=""
                    loading="lazy"
                    className="invisible absolute inset-0 size-full object-contain group-hover/thumb:visible group-hover/tile:visible group-focus-visible/tile:visible"
                />
            )}
        </div>
    );
}

const TONES = {
    gray: "bg-muted text-muted-foreground",
    green: "bg-emerald-500/15 text-emerald-400",
    amber: "bg-amber-500/15 text-amber-400",
    red: "bg-destructive/15 text-destructive",
    blue: "bg-primary/15 text-primary",
} as const;

export function Badge({ tone = "gray", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
    return <UiBadge className={cn("border-transparent", TONES[tone])}>{children}</UiBadge>;
}

/** Previous / next for a 1-indexed page; hidden when everything fits on one. */
export function Pager({
    page,
    totalPages,
    totalItems,
    onChange,
}: {
    page: number;
    totalPages: number;
    totalItems?: number;
    onChange: (page: number) => void;
}) {
    if (totalPages <= 1) return null;
    return (
        <nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
            <span>
                Page {page} of {totalPages}
                {totalItems !== undefined && ` · ${totalItems} total`}
            </span>
            <Button variant="outline" size="icon-sm" onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="Previous page">
                <ChevronLeft />
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => onChange(page + 1)} disabled={page >= totalPages} aria-label="Next page">
                <ChevronRight />
            </Button>
        </nav>
    );
}

export const primaryButton = cn(buttonVariants(), "w-fit");
export const secondaryButton = cn(buttonVariants({ variant: "outline" }), "w-fit");

/** `<input type="datetime-local">` speaks local time without a zone. */
export function toLocalInput(iso: string | null | undefined): string {
    if (!iso) return "";
    const date = new Date(iso);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
}

export function fromLocalInput(value: string): string | null {
    return value ? new Date(value).toISOString() : null;
}

/** Empty input means "not set"; anything else is a number. */
export function optionalNumber(value: string): number | null {
    return value.trim() === "" ? null : Number(value);
}

/** Checkboxes for permission flags. Administrator implies the rest, except Equip any cosmetic, so they show ticked. */
export function PermissionPicker({
    flags,
    onChange,
    options = PERMISSIONS,
}: {
    flags: bigint;
    onChange: (flags: bigint) => void;
    options?: readonly (typeof PERMISSIONS)[number][];
}) {
    const administrator = (flags & Perm.ADMINISTRATOR) !== 0n;
    return (
        <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Permissions</legend>
            <div className="grid gap-2 sm:grid-cols-2">
                {options.map((permission) => {
                    const bit = Perm[permission.key];
                    const implied = administrator && bit !== Perm.ADMINISTRATOR && bit !== Perm.EQUIP_ANY_COSMETIC;
                    return (
                        <label
                            key={permission.key}
                            className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-[[data-state=checked]]:border-primary/50 has-[[data-state=checked]]:bg-primary/5 has-disabled:cursor-default"
                        >
                            <Checkbox
                                className="mt-0.5"
                                checked={(flags & bit) !== 0n || implied}
                                disabled={implied}
                                onCheckedChange={(checked) => onChange(checked ? flags | bit : flags & ~bit)}
                            />
                            <span>
                                <span className="font-medium">{permission.label}</span>
                                <span className="block text-xs text-muted-foreground">{permission.description}</span>
                            </span>
                        </label>
                    );
                })}
            </div>
        </fieldset>
    );
}
