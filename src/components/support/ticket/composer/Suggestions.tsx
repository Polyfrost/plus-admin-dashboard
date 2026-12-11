import { Send, Sparkles } from "lucide-react";
import type { Suggestion } from "@/lib/support/types";
import { Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";

export function Suggestions({
    items,
    onUse,
    onSend,
    sending,
    disabled,
    hint,
}: {
    items: Suggestion[];
    onUse: (suggestion: Suggestion) => void;
    onSend: (suggestion: Suggestion) => void;
    sending: string | null;
    disabled: boolean;
    hint: string | null;
}) {
    if (items.length === 0) return null;
    return (
        <div className="flex max-h-56 flex-col gap-2 overflow-y-auto">
            {items.map((suggestion) => (
                <div
                    key={`${suggestion.rule_id}:${suggestion.macro_id}`}
                    className="flex flex-col gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/5 p-2.5 text-sm"
                >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Sparkles className="size-3.5 shrink-0 text-sky-600 dark:text-sky-300" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">
                            <span className="font-medium">{suggestion.macro_name}</span>
                            <span className="text-muted-foreground"> · suggested by {suggestion.rule_name}</span>
                        </span>
                        <span className="flex gap-1.5">
                            <Button
                                size="xs"
                                variant="outline"
                                disabled={disabled || sending !== null}
                                onClick={() => onUse(suggestion)}
                            >
                                Use
                            </Button>
                            <Button size="xs" disabled={disabled || sending !== null} onClick={() => onSend(suggestion)}>
                                {sending === suggestion.rule_id ? <Spinner className="size-3" /> : <Send />}
                                Send
                            </Button>
                        </span>
                    </div>
                    <p className="line-clamp-1 whitespace-pre-wrap sm:line-clamp-3 break-words text-muted-foreground">{suggestion.content}</p>
                </div>
            ))}
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
    );
}
