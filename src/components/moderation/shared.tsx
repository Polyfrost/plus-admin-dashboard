import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { ApiError } from "@/lib/cosmetics-api";
import type { Session } from "@/lib/session";
import { toUuid } from "@/components/chat/shared";
import { Muted, PlayerLink } from "@/components/store/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function PlayerFilter({
    label,
    value,
    onChange,
}: {
    label: string;
    value: string | undefined;
    onChange: (next: string | undefined) => void;
}) {
    const [text, setText] = useState(value ?? "");
    const [shown, setShown] = useState(value);
    if (shown !== value) {
        setShown(value);
        setText(value ?? "");
    }

    const submit = (event: FormEvent) => {
        event.preventDefault();
        onChange(text.trim() || undefined);
    };

    return (
        <form onSubmit={submit} className="flex min-w-48 flex-1 items-center gap-1 sm:max-w-xs">
            <Input value={text} onChange={(event) => setText(event.target.value)} placeholder={label} aria-label={label} />
            {value ? (
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange(undefined)}>
                    <X />
                </Button>
            ) : (
                <Button type="submit" variant="outline" size="sm">
                    Filter
                </Button>
            )}
        </form>
    );
}

export function useResolvedPlayer(session: Session, input: string | undefined) {
    const query = useQuery({
        queryKey: ["resolve-player", session.env, input],
        queryFn: async () => {
            try {
                return await toUuid(session, input!);
            } catch (error) {
                if (error instanceof ApiError && error.status === 404) {
                    throw new Error(`No player called "${input}" has signed in yet.`);
                }
                throw error;
            }
        },
        enabled: !!input,
        staleTime: Infinity,
        retry: false,
    });
    return {
        uuid: input ? query.data : null,
        ready: !input || query.isSuccess,
        error: query.error,
    };
}

export function NamedPlayer({ uuid, name }: { uuid: string | null; name: (uuid: string) => string }) {
    if (!uuid) return <Muted>Unknown player</Muted>;
    return <PlayerLink player={{ uuid, username: name(uuid) }} />;
}
