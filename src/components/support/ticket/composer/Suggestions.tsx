import { Send, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { errorText } from "@/lib/support/api";
import type { Suggestion } from "@/lib/support/types";
import { Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { useTicket } from "@/components/support/ticket/context";
import { useDismissSuggestion } from "./api";
import { ResolvesChip, suggestionResolvesAs } from "./Resolves";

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
    const { ticket, access } = useTicket();
    const dismiss = useDismissSuggestion(ticket.id);
    if (items.length === 0) return null;
    return (
        <div className="flex max-h-24 flex-col gap-2 overflow-y-auto sm:max-h-[min(14rem,25svh)]">
            {items.map((suggestion) => {
                const resolves = suggestionResolvesAs(suggestion);
                return (
                    <div
                        key={`${suggestion.rule_id}:${suggestion.macro_id}`}
                        className="flex shrink-0 flex-col gap-1 rounded-lg border border-sky-500/30 bg-sky-500/5 px-2.5 py-1.5 text-sm sm:gap-1.5 sm:p-2.5"
                    >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Sparkles className="size-3.5 shrink-0 text-sky-600 dark:text-sky-300" aria-hidden />
                            <span className="min-w-0 flex-1 truncate">
                                <span className="font-medium">{suggestion.macro_name}</span>
                                <span className="text-muted-foreground"> · suggested by {suggestion.rule_name}</span>
                            </span>
                            {resolves && <ResolvesChip as={resolves} />}
                            <span className="flex gap-1.5">
                                <Button
                                    size="xs"
                                    variant="outline"
                                    disabled={disabled || sending !== null}
                                    onClick={() => onUse(suggestion)}
                                >
                                    Use
                                </Button>
                                <Button size="xs" variant="outline" disabled={disabled || sending !== null} onClick={() => onSend(suggestion)}>
                                    {sending === suggestion.rule_id ? <Spinner className="size-3" /> : <Send />}
                                    Send
                                </Button>
                                {access.manage && (
                                    <Button
                                        size="icon-xs"
                                        variant="ghost"
                                        aria-label={`Dismiss ${suggestion.macro_name} for everyone`}
                                        title="Dismiss for everyone"
                                        disabled={dismiss.isPending || sending !== null}
                                        onClick={() => dismiss.mutate(suggestion.rule_id, { onError: (error) => toast.error(errorText(error)) })}
                                    >
                                        <X />
                                    </Button>
                                )}
                            </span>
                        </div>
                        <p className="line-clamp-1 whitespace-pre-wrap sm:line-clamp-3 break-words text-muted-foreground">{suggestion.content}</p>
                    </div>
                );
            })}
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
    );
}
