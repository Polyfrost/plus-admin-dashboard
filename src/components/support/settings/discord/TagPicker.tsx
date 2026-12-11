import { useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";
import { DISCORD_ID } from "@/components/support/settings/discord/data";

export interface TagOption {
    value: string;
    label: string;
    hint?: string;
    icon?: ReactNode;
    group?: string;
}

export function TagPicker({
    label,
    values,
    onChange,
    options,
    chipLabel,
    chipIcon,
    placeholder = "Add…",
    searchLabel = "Search",
    idValue,
    disabled,
    invalid,
    compact,
}: {
    label: string;
    values: string[];
    onChange: (next: string[]) => void;
    options: TagOption[];
    chipLabel: (value: string) => string;
    chipIcon?: (value: string) => ReactNode;
    placeholder?: string;
    searchLabel?: string;
    idValue?: (id: string) => string;
    disabled?: boolean;
    invalid?: boolean;
    compact?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const free = options.filter((option) => !values.includes(option.value));
    const groups = [...new Set(free.map((option) => option.group ?? ""))];
    const trimmed = typed.trim();
    const typedId = idValue && DISCORD_ID.test(trimmed) ? idValue(trimmed) : null;
    const showTypedId = typedId !== null && !values.includes(typedId) && !free.some((option) => option.value === typedId);

    const add = (value: string) => {
        onChange([...values, value]);
        setTyped("");
    };

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (!next) setTyped("");
            }}
        >
            <div
                className={cn(
                    "flex flex-wrap items-center gap-1.5 rounded-lg border border-input px-2 dark:bg-input/30",
                    compact ? "min-h-7 py-[3px]" : "min-h-8 py-1.5",
                    invalid && "border-destructive",
                    disabled && "border-dashed bg-transparent dark:bg-transparent",
                )}
            >
                {values.map((value) => (
                    <span
                        key={value}
                        className="inline-flex h-[22px] max-w-full items-center gap-1 rounded-md bg-muted pr-1.5 pl-2 text-xs whitespace-nowrap [&>svg]:size-3 [&>svg]:shrink-0"
                    >
                        {chipIcon?.(value)}
                        <span className="truncate">{chipLabel(value)}</span>
                        {!disabled && (
                            <button
                                type="button"
                                aria-label={`Remove ${chipLabel(value)}`}
                                className="rounded-sm text-muted-foreground hover:text-foreground"
                                onClick={() => onChange(values.filter((item) => item !== value))}
                            >
                                <X className="size-3" />
                            </button>
                        )}
                    </span>
                ))}
                {!values.length && disabled && <span className="text-xs text-muted-foreground">None</span>}
                {!disabled && (
                    <PopoverTrigger asChild>
                        <button
                            type="button"
                            aria-label={`Add to ${label}`}
                            className="flex-1 rounded-sm text-left text-xs whitespace-nowrap text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                        >
                            {placeholder}
                        </button>
                    </PopoverTrigger>
                )}
            </div>
            <PopoverContent align="start" className="w-72 max-w-[calc(100vw-2rem)] p-0">
                <Command>
                    <CommandInput value={typed} onValueChange={setTyped} placeholder={searchLabel} />
                    <CommandList>
                        {showTypedId && typedId && (
                            <CommandGroup>
                                <CommandItem value={trimmed} onSelect={() => add(typedId)}>
                                    <Plus />
                                    <span className="truncate">Add ID {trimmed}</span>
                                </CommandItem>
                            </CommandGroup>
                        )}
                        {groups.map((group) => (
                            <CommandGroup key={group || "all"} heading={group || undefined}>
                                {free
                                    .filter((option) => (option.group ?? "") === group)
                                    .map((option) => (
                                        <CommandItem key={option.value} value={`${option.label} ${option.value}`} onSelect={() => add(option.value)}>
                                            {option.icon}
                                            <span className="truncate">{option.label}</span>
                                            {option.hint && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{option.hint}</span>}
                                        </CommandItem>
                                    ))}
                            </CommandGroup>
                        ))}
                        <CommandEmpty>{idValue ? "Nothing matches. Paste an ID to add it." : "Nothing matches."}</CommandEmpty>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
