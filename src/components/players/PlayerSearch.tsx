import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ErrorBanner, inputClass } from "@/components/store/shared";
import { resolvePlayer, usePlayerSend } from "@/lib/players-api";

export function PlayerSearch({ onFound, initial = "" }: { onFound: (uuid: string) => void; initial?: string }) {
    const send = usePlayerSend();
    const [input, setInput] = useState(initial);
    const lookup = useMutation({
        mutationFn: (value: string) => resolvePlayer(send, value),
        onSuccess: onFound,
    });

    return (
        <div className="flex flex-col gap-3">
            <form
                role="search"
                onSubmit={(event) => {
                    event.preventDefault();
                    lookup.mutate(input);
                }}
                className="flex max-w-xl gap-2"
            >
                <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                        value={input}
                        onChange={(event) => setInput(event.target.value)}
                        placeholder="Username or UUID"
                        aria-label="Username or UUID"
                        className={cn(inputClass, "pl-8")}
                    />
                </div>
                <Button type="submit" disabled={!input.trim() || lookup.isPending} className="h-9">
                    {lookup.isPending ? "Looking up…" : "Look up"}
                </Button>
            </form>
            <ErrorBanner error={lookup.error} />
        </div>
    );
}
