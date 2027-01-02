import { useMemo } from "react";
import { Image, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { categoryLabel } from "@/lib/support/copy";
import { since, DAY } from "@/lib/support/format";
import type { Macro } from "@/lib/support/types";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TkBadge } from "../ui";
import { macroActionParts, useMacros } from "./api";
import { ResolvesChip, macroResolvesAs } from "./Resolves";

export const MENU =
    "rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent),0_10px_30px_-10px_rgb(0_0_0/22%)] dark:shadow-[0_0_0_1px_color-mix(in_oklab,var(--foreground)_10%,transparent),0_10px_30px_-8px_rgb(0_0_0/60%)]";

function staleLine(macro: Macro): string {
    const days = Math.floor(since(macro.reviewed_at ?? macro.updated_at) / DAY);
    return days > 0 ? `Not reviewed in ${days} days` : "Needs a review";
}

function macroScore(macro: Macro, search: string): number {
    const needle = search.trim().toLowerCase();
    if (!needle) return 1;
    const name = macro.name.toLowerCase();
    if (name.startsWith(needle)) return 1;
    if (name.includes(needle)) return 0.8;
    if (categoryLabel(macro.category).toLowerCase().includes(needle)) return 0.5;
    if (macro.body.toLowerCase().includes(needle)) return 0.3;
    return 0;
}

function sortByCategory(list: Macro[], category: string | null): Macro[] {
    const sorted = [...list];
    if (!category) return sorted;
    return sorted.sort((a, b) => Number(b.category === category) - Number(a.category === category));
}

function MacroRow({ macro }: { macro: Macro }) {
    const parts = macroActionParts(macro.actions, macro.triage);
    const sub = macro.stale ? staleLine(macro) : parts.join(" · ");
    const resolves = macroResolvesAs(macro);
    const images = macro.images?.length ?? 0;
    return (
        <>
            <Zap className="mt-px size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{macro.name}</span>
                {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
            </span>
            {(macro.triage || macro.stale || resolves || images > 0) && (
                <span className="ml-auto flex shrink-0 gap-1.5 pl-4">
                    {images > 0 && (
                        <TkBadge icon={<Image aria-hidden />}>{images === 1 ? "1 image" : `${images} images`}</TkBadge>
                    )}
                    {resolves && <ResolvesChip as={resolves} />}
                    {macro.triage && <TkBadge tone="gray">Triage</TkBadge>}
                    {macro.stale && <TkBadge tone="amber">Stale</TkBadge>}
                </span>
            )}
        </>
    );
}

export function useSlashMacros(query: string | null, category: string | null) {
    const macros = useMacros(query !== null);
    const items = useMemo(() => {
        if (query === null) return [];
        return sortByCategory(macros.data ?? [], category)
            .map((macro) => ({ macro, score: macroScore(macro, query) }))
            .filter((entry) => entry.score > 0)
            .sort((a, b) => Number(!!a.macro.stale) - Number(!!b.macro.stale) || b.score - a.score)
            .map((entry) => entry.macro);
    }, [macros.data, query, category]);
    return { items, pending: macros.isPending, error: macros.error };
}

export function SlashMacroMenu({
    id,
    query,
    items,
    active,
    pending,
    error,
    onActive,
    onPick,
}: {
    id: string;
    query: string;
    items: Macro[];
    active: number;
    pending: boolean;
    error: unknown;
    onActive: (index: number) => void;
    onPick: (macro: Macro) => void;
}) {
    return (
        <div className={cn("absolute bottom-full left-0 z-30 mb-2.5 w-[min(470px,100%)]", MENU)}>
            <div className="px-1.5 py-1 text-xs font-medium text-muted-foreground">
                {query ? `Macros matching "${query}"` : "Macros"}
            </div>
            {pending ? (
                <div className="flex justify-center py-4" role="status" aria-label="Loading">
                    <Spinner />
                </div>
            ) : error ? (
                <ErrorNote error={error} className="m-1" />
            ) : items.length === 0 ? (
                <div className="px-1.5 py-2 text-muted-foreground">No macros match.</div>
            ) : (
                <div id={id} role="listbox" aria-label="Macros" className="flex max-h-72 flex-col overflow-y-auto">
                    {items.map((macro, index) => (
                        <div
                            key={macro.id}
                            id={`${id}-${index}`}
                            role="option"
                            aria-selected={index === active}
                            onMouseEnter={() => onActive(index)}
                            onMouseDown={(event) => {
                                event.preventDefault();
                                onPick(macro);
                            }}
                            className={cn(
                                "flex cursor-default items-start gap-1.5 rounded-md p-1.5 whitespace-nowrap",
                                index === active && "bg-accent",
                            )}
                        >
                            <MacroRow macro={macro} />
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

export function MacroPicker({
    open,
    onOpenChange,
    onPick,
    category,
    disabled,
    onClosed,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onPick: (macro: Macro) => void;
    category: string | null;
    disabled?: boolean;
    onClosed: () => void;
}) {
    const macros = useMacros(open);
    const byId = useMemo(() => new Map((macros.data ?? []).map((macro) => [macro.id, macro])), [macros.data]);
    const sorted = useMemo(() => sortByCategory(macros.data ?? [], category), [macros.data, category]);

    const filter = (value: string, search: string) => {
        const macro = byId.get(value);
        if (!macro) return 0;
        const score = macroScore(macro, search);
        return macro.stale ? score / 10 : score;
    };

    return (
        <Popover open={open} onOpenChange={onOpenChange}>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    aria-label="Macros"
                    title="Macros (type / in an empty box)"
                >
                    <Zap />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="start"
                side="top"
                className="w-[min(470px,calc(100vw-2rem))] p-0"
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    onClosed();
                }}
            >
                <Command filter={filter} loop>
                    <CommandInput placeholder="Search macros" />
                    <CommandList>
                        {macros.isPending ? (
                            <div className="flex justify-center py-6" role="status" aria-label="Loading">
                                <Spinner />
                            </div>
                        ) : macros.error ? (
                            <ErrorNote error={macros.error} className="m-2" />
                        ) : (
                            <>
                                <CommandEmpty>No macros match.</CommandEmpty>
                                <CommandGroup>
                                    {sorted.map((macro) => (
                                        <CommandItem
                                            key={macro.id}
                                            value={macro.id}
                                            onSelect={() => onPick(macro)}
                                            className="items-start gap-1.5 p-1.5"
                                        >
                                            <MacroRow macro={macro} />
                                        </CommandItem>
                                    ))}
                                </CommandGroup>
                            </>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
