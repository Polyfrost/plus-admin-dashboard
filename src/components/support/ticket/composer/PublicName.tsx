import { useId, useState } from "react";
import { UserPen } from "lucide-react";
import { toast } from "sonner";
import { supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import type { PublicName } from "@/lib/support/types";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

const PATH = "/admin/support/me/public-name";
const MAX_LENGTH = 32;
const BANNED = /[@<>*~`|\\[\]#]/u;
const INVISIBLE = /[\p{Cc}\p{Cf}\u2028\u2029]/u;

export function publicNameProblem(raw: string): string | null {
    const name = raw.trim();
    if (!name) return "Type a name, or use your account name instead.";
    if (Array.from(name).length > MAX_LENGTH) return `Keep it to ${MAX_LENGTH} characters or fewer.`;
    const banned = BANNED.exec(name);
    if (banned) return `Names can't use ${banned[0]}. Leave out these characters: @ < > * ~ \` | \\ [ ] #`;
    if (INVISIBLE.test(name)) return "It can't contain line breaks or hidden characters.";
    return null;
}

export function usePublicName(enabled: boolean) {
    return useSupportQuery<PublicName>(["me", "public-name"], PATH, { enabled, staleTime: 5 * 60_000, retry: false });
}

export function PublicNameItem() {
    const name = usePublicName(true);
    const [open, setOpen] = useState(false);
    if (!name.data) return null;
    const data = name.data;
    const label = `Shown to players as ${data.shown_name}`;
    return (
        <SidebarMenuItem>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <SidebarMenuButton size="sm" tooltip={label} aria-label={`${label}. Edit`} className="text-muted-foreground">
                        <UserPen className="hidden group-data-[collapsible=icon]:block" />
                        <span className="min-w-0 truncate" title={data.shown_name}>
                            Shown to players as <b className="font-medium text-foreground">{data.shown_name}</b>
                        </span>
                        <span className="ml-auto shrink-0 text-primary">Edit</span>
                    </SidebarMenuButton>
                </PopoverTrigger>
                <PopoverContent align="start" side="top" className="w-80 max-w-[calc(100vw-1rem)]">
                    {open && <PublicNameForm data={data} onDone={() => setOpen(false)} />}
                </PopoverContent>
            </Popover>
        </SidebarMenuItem>
    );
}

function PublicNameForm({ data, onDone }: { data: PublicName; onDone: () => void }) {
    const inputId = useId();
    const hintId = useId();
    const errorId = useId();
    const [value, setValue] = useState(data.public_name ?? data.account_name);
    const [touched, setTouched] = useState(false);
    const save = useSupportMutation<string | null, PublicName>(
        (session, public_name) => supportRequest<PublicName>(session, "PUT", PATH, { public_name }),
        [["me", "public-name"]],
    );
    const problem = publicNameProblem(value);
    const shown = touched ? problem : null;
    const trimmed = value.trim();
    const unchanged = trimmed === (data.public_name ?? data.account_name);

    const send = (next: string | null) => {
        save.mutate(next, {
            onSuccess: (result) => {
                toast.success(result.public_name ? `Players now see you as ${result.shown_name}.` : "Players now see your account name.");
                onDone();
            },
        });
    };

    return (
        <form
            className="flex flex-col gap-2.5"
            noValidate
            onSubmit={(event) => {
                event.preventDefault();
                setTouched(true);
                if (problem) return;
                if (unchanged) return onDone();
                send(trimmed === data.account_name ? null : trimmed);
            }}
        >
            <label htmlFor={inputId} className="font-medium">
                Name players see
            </label>
            <Input
                id={inputId}
                value={value}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                placeholder={data.account_name}
                aria-invalid={!!shown || undefined}
                aria-describedby={shown ? `${errorId} ${hintId}` : hintId}
                onChange={(event) => {
                    setValue(event.target.value);
                    if (save.error) save.reset();
                }}
                onBlur={() => setTouched(true)}
            />
            {shown && (
                <p id={errorId} className="text-xs text-destructive" role="alert">
                    {shown}
                </p>
            )}
            <ErrorNote error={save.error} className="text-xs" />
            <p id={hintId} className="text-xs text-muted-foreground">
                Players see this on your replies in Discord and in game. Staff still see your account name, {data.account_name}.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
                {data.public_name && (
                    <Button type="button" size="sm" variant="ghost" className="mr-auto" disabled={save.isPending} onClick={() => send(null)}>
                        Use account name
                    </Button>
                )}
                <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={onDone}>
                    Cancel
                </Button>
                <Button type="submit" size="sm" disabled={save.isPending}>
                    {save.isPending && <Spinner className="size-3.5" />}
                    Save
                </Button>
            </div>
        </form>
    );
}
