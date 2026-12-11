import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface ChipOption {
    value: string;
    label: string;
}

const chipBase =
    "inline-flex h-7 max-w-full shrink-0 items-center gap-1.5 rounded-lg border border-input text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-3.5 [&_svg]:shrink-0";

export function ReviewFilterChip({
    label,
    value,
    options,
    onChange,
    onClear,
    always,
}: {
    label: string;
    value: string | undefined;
    options: ChipOption[];
    onChange: (value: string) => void;
    onClear: () => void;
    always?: boolean;
}) {
    const current = options.find((option) => option.value === value)?.label ?? value;
    const set = always || value !== undefined;
    const menu = (
        <DropdownMenuContent align="start" className="min-w-44">
            {options.length ? (
                <DropdownMenuRadioGroup value={value ?? ""} onValueChange={onChange}>
                    {options.map((option) => (
                        <DropdownMenuRadioItem key={option.value} value={option.value}>
                            {option.label}
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            ) : (
                <p className="px-2 py-1.5 text-sm text-muted-foreground">Nothing to pick in this list.</p>
            )}
        </DropdownMenuContent>
    );
    if (!set) {
        return (
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <button type="button" className={cn(chipBase, "border-dashed px-2.5 text-muted-foreground hover:text-foreground")}>
                        <Plus />
                        {label}
                    </button>
                </DropdownMenuTrigger>
                {menu}
            </DropdownMenu>
        );
    }
    return (
        <DropdownMenu>
            <span className={cn(chipBase, "border-solid text-foreground dark:bg-input/30")}>
                <button
                    type="button"
                    aria-label={`Clear the ${label.toLowerCase()} filter`}
                    className="flex h-full items-center pl-2.5 hover:text-muted-foreground"
                    onClick={onClear}
                >
                    <X />
                </button>
                <DropdownMenuTrigger asChild>
                    <button type="button" className="flex h-full min-w-0 items-center gap-1.5 pr-2.5">
                        <span>{label}</span>
                        <span className="truncate border-l pl-1.5 font-normal">{current}</span>
                    </button>
                </DropdownMenuTrigger>
            </span>
            {menu}
        </DropdownMenu>
    );
}
