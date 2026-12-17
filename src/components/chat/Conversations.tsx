import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { useInfiniteQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import {
    ArrowLeft,
    Check,
    EllipsisVertical,
    EyeOff,
    LogOut,
    MessagesSquare,
    Pencil,
    Plus,
    Search,
    Send,
    Trash2,
    UserMinus,
    UserPlus,
    Users,
    X,
} from "lucide-react";
import { adminRequest } from "@/lib/store-api";
import type { Session } from "@/lib/session";
import { cn } from "@/lib/utils";
import { Badge, ErrorBanner, Field, IconAction } from "@/components/store/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from "@/components/ui/sheet";
import {
    Confirm,
    MoreButton,
    formatTime,
    toUuid,
    useChatMutation,
    useCursorList,
    useNames,
    type ChatContext,
    type Group,
    type Message,
} from "@/components/chat/shared";
import { PlayerAvatar } from "@/components/support/shared";

const FILTERS = {
    all: { label: "All chats", query: "" },
    special: { label: "Special Chat", query: "" },
    awaiting: { label: "Awaiting a reply", query: "?awaiting_reply=true" },
    answered: { label: "Answered", query: "?awaiting_reply=false" },
} as const;
type Filter = keyof typeof FILTERS;

function groupTitle(group: Group, viewer: string, name: (uuid: string) => string) {
    return group.name ?? (group.members.filter((member) => member !== viewer).map(name).join(", ") || "Just you");
}

/** Conversation list on the left, the open thread on the right. */
export function Chats({ player, identity, base }: ChatContext) {
    const [filter, setFilter] = useState<Filter>(identity.kind === "target" ? "awaiting" : "all");
    const [search, setSearch] = useState("");
    const groups = useCursorList<Group>(player, [...base, "groups"], `/v1/groups${FILTERS[filter].query}`);
    const all = groups.data?.pages.flatMap((page) => page.items) ?? [];
    // `special` has no server-side filter; the awaiting ones already are special.
    const listed = filter === "special" ? all.filter((group) => group.special) : all;
    const name = useNames(player, base, listed.flatMap((group) => group.members));
    const needle = search.trim().toLowerCase();
    const shown = needle
        ? listed.filter((group) =>
              `${groupTitle(group, identity.uuid, name)} ${group.last_message?.content ?? ""}`
                  .toLowerCase()
                  .includes(needle),
          )
        : listed;
    const [open, setOpen] = useState<number>();
    // Narrow screens show one pane at a time; this says which.
    const [threadOnMobile, setThreadOnMobile] = useState(false);
    const current = listed.find((group) => group.id === open) ?? shown[0];
    const self = identity.kind !== "target";
    const searchId = useId();

    const pick = (id: number) => {
        setOpen(id);
        setThreadOnMobile(true);
    };

    // Arrow keys walk the list, like a mail client.
    const onListKey = (event: KeyboardEvent<HTMLUListElement>) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-chat-item]")];
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = items[Math.min(items.length - 1, Math.max(0, index + (event.key === "ArrowDown" ? 1 : -1)))];
        if (!next) return;
        event.preventDefault();
        next.focus();
        next.click();
    };

    return (
        <div className="grid h-[calc(100svh-16rem)] min-h-[30rem] overflow-hidden rounded-xl border bg-card md:grid-cols-[20rem_1fr]">
            <aside
                aria-label="Conversations"
                className={cn("min-h-0 flex-col border-r", threadOnMobile ? "hidden md:flex" : "flex")}
            >
                <div className="flex flex-col gap-2 border-b p-3">
                    <div className="flex items-center gap-2">
                        <Select value={filter} onValueChange={(value) => setFilter(value as Filter)}>
                            <SelectTrigger size="sm" aria-label="Show" className="flex-1">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {Object.entries(FILTERS).map(([key, f]) => (
                                    <SelectItem key={key} value={key}>
                                        {f.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {self && <NewChat player={player} base={base} onCreated={pick} />}
                    </div>
                    <label htmlFor={searchId} className="sr-only">
                        Search conversations
                    </label>
                    <InputGroup>
                        <InputGroupAddon>
                            <Search />
                        </InputGroupAddon>
                        <InputGroupInput
                            id={searchId}
                            type="search"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search loaded chats"
                        />
                    </InputGroup>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
                    <ErrorBanner error={groups.error} />
                    {groups.isPending && (
                        <div role="status" className="flex flex-col gap-1.5 p-1.5">
                            <span className="sr-only">Loading chats…</span>
                            {[0, 1, 2, 3, 4].map((index) => (
                                <Skeleton key={index} className="h-14" />
                            ))}
                        </div>
                    )}
                    {!groups.isPending && !shown.length && (
                        <p className="p-4 text-center text-sm text-muted-foreground">
                            {needle ? "No loaded chat matches." : "No chats here."}
                        </p>
                    )}
                    <ul className="flex flex-col gap-0.5" onKeyDown={onListKey}>
                        {shown.map((group) => {
                            const active = group.id === current?.id;
                            return (
                                <li key={group.id}>
                                    <button
                                        type="button"
                                        data-chat-item
                                        onClick={() => pick(group.id)}
                                        aria-current={active ? "true" : undefined}
                                        className={cn(
                                            "flex w-full flex-col gap-1 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring",
                                            active && "bg-muted",
                                        )}
                                    >
                                        <span className="flex items-center gap-2">
                                            <span className={cn("flex-1 truncate", group.unread ? "font-semibold" : "font-medium")}>
                                                {groupTitle(group, identity.uuid, name)}
                                            </span>
                                            {group.last_message && (
                                                <time
                                                    dateTime={group.last_message.sent_at}
                                                    className="shrink-0 text-xs text-muted-foreground"
                                                >
                                                    {formatTime(group.last_message.sent_at)}
                                                </time>
                                            )}
                                        </span>
                                        <span className="flex items-center gap-2">
                                            <span className="flex-1 truncate text-xs text-muted-foreground">
                                                {group.last_message
                                                    ? `${name(group.last_message.sender)}: ${group.last_message.content}`
                                                    : "No messages"}
                                            </span>
                                            {group.unread && (
                                                <span className="size-2 shrink-0 rounded-full bg-primary">
                                                    <span className="sr-only">Unread</span>
                                                </span>
                                            )}
                                        </span>
                                        {(group.kind !== "dm" || group.special) && (
                                            <span className="flex flex-wrap gap-1">
                                                {group.kind !== "dm" && !group.special && <Badge>{group.kind}</Badge>}
                                                {group.special && <Badge tone="blue">Special</Badge>}
                                                {group.awaiting_reply && <Badge tone="amber">Awaiting reply</Badge>}
                                            </span>
                                        )}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                    <div className="flex justify-center p-2">
                        <MoreButton list={groups} />
                    </div>
                </div>
            </aside>
            <div className={cn("min-h-0 min-w-0 flex-col", threadOnMobile ? "flex" : "hidden md:flex")}>
                {current ? (
                    <Conversation
                        key={current.id}
                        player={player}
                        identity={identity}
                        group={current}
                        base={base}
                        name={name}
                        title={groupTitle(current, identity.uuid, name)}
                        onBack={() => setThreadOnMobile(false)}
                    />
                ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
                        <MessagesSquare className="size-8" aria-hidden />
                        {groups.isPending ? "Loading…" : "Pick a conversation."}
                    </div>
                )}
            </div>
        </div>
    );
}

function NewChat({ player, base, onCreated }: { player: Session; base: QueryKey; onCreated: (id: number) => void }) {
    const [mode, setMode] = useState<"dm" | "group" | null>(null);
    const [title, setTitle] = useState("");
    const [members, setMembers] = useState("");
    const create = useChatMutation(base, async () => {
        const uuids = await Promise.all(members.split(/[\s,]+/).filter(Boolean).map((m) => toUuid(player, m)));
        const group = (
            mode === "dm"
                ? await adminRequest(player, "POST", `/groups/dm/${uuids[0]}`)
                : await adminRequest(player, "POST", "/groups", { name: title.trim(), members: uuids })
        ) as { id: number };
        onCreated(group.id);
        toast.success(mode === "dm" ? "Direct message opened" : "Group created");
        close();
    });
    const close = () => {
        setMode(null);
        setTitle("");
        setMembers("");
        create.reset();
    };

    return (
        <>
            {/* Not modal, so focus can move straight into the dialog it opens. */}
            <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                    <Button size="sm">
                        <Plus />
                        New
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setMode("dm")}>Direct message</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setMode("group")}>Group chat</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <Dialog open={mode !== null} onOpenChange={(next) => !next && close()}>
                <DialogContent>
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            create.mutate(undefined);
                        }}
                        className="flex flex-col gap-4"
                    >
                        <DialogHeader>
                            <DialogTitle>{mode === "dm" ? "New direct message" : "New group chat"}</DialogTitle>
                            <DialogDescription>
                                {mode === "dm"
                                    ? "Opens your DM with a friend, or the existing one."
                                    : "Members must be friends of this account."}
                            </DialogDescription>
                        </DialogHeader>
                        {mode === "group" && (
                            <Field label="Group name">
                                <Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={64} />
                            </Field>
                        )}
                        <Field
                            label={mode === "dm" ? "Friend" : "Members"}
                            help={mode === "dm" ? "Username or UUID" : "Usernames or UUIDs, separated by commas or spaces"}
                        >
                            <Input value={members} onChange={(e) => setMembers(e.target.value)} required autoFocus />
                        </Field>
                        <ErrorBanner error={create.error} />
                        <DialogFooter>
                            <DialogClose asChild>
                                <Button type="button" variant="outline">
                                    Cancel
                                </Button>
                            </DialogClose>
                            <Button type="submit" disabled={create.isPending}>
                                {create.isPending ? "Opening…" : mode === "dm" ? "Open DM" : "Create group"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

const MESSAGE_PAGE = 50;

function Conversation({
    player,
    identity,
    group,
    base,
    name,
    title,
    onBack,
}: ChatContext & {
    group: Group;
    name: (uuid: string) => string;
    title: string;
    onBack: () => void;
}) {
    const queryClient = useQueryClient();
    const [draft, setDraft] = useState("");
    const [editing, setEditing] = useState<{ id: number; content: string } | null>(null);
    const [deleting, setDeleting] = useState<number | null>(null);
    const target = identity.kind === "target";
    const viewer = identity.uuid;
    const hintId = useId();

    // Newest first, which a reversed column shows bottom-up and pinned to the end.
    const messages = useInfiniteQuery({
        queryKey: [...base, "messages", group.id],
        queryFn: ({ pageParam }) =>
            adminRequest(
                player,
                "GET",
                `/groups/${group.id}/messages?limit=${MESSAGE_PAGE}${pageParam ? `&before=${pageParam}` : ""}`,
            ) as Promise<Message[]>,
        initialPageParam: 0,
        getNextPageParam: (last) => (last.length === MESSAGE_PAGE ? last.at(-1)!.id : undefined),
        enabled: true,
    });
    const list = messages.data?.pages.flat() ?? [];

    const latest = list[0]?.id;
    useEffect(() => {
        if (latest === undefined) return;
        // Clears the unread dot in game too.
        adminRequest(player, "POST", `/groups/${group.id}/read/${latest}`)
            .then(() => queryClient.invalidateQueries({ queryKey: [...base, "groups"] }))
            .catch(() => {});
    }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

    const send = useChatMutation(base, (content: string) =>
        adminRequest(player, "POST", `/groups/${group.id}/messages`, {
            content,
            idempotency_key: crypto.randomUUID(),
        }).then(() => setDraft("")),
    );
    const edit = useChatMutation(base, ({ id, content }: { id: number; content: string }) =>
        adminRequest(player, "PATCH", `/groups/${group.id}/messages/${id}`, { content }).then(() => setEditing(null)),
    );
    const remove = useChatMutation(base, (id: number) =>
        adminRequest(player, "DELETE", `/groups/${group.id}/messages/${id}`),
    );

    const submit = () => {
        if (draft.trim() && !send.isPending) send.mutate(draft.trim());
    };

    return (
        <>
            <header className="flex items-center gap-2 border-b px-3 py-2">
                <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="Back to conversations" className="md:hidden">
                    <ArrowLeft />
                </Button>
                <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold">{title}</h2>
                    <p className="truncate text-xs text-muted-foreground">
                        {group.kind === "dm" ? "Direct message" : `${group.members.length} members`}
                        {group.special && " · Special Chat"}
                    </p>
                </div>
                {/* Only the target can claim a Special Chat; special groups aren't editable, so that's all it gets. */}
                {(!target || group.special) && group.kind !== "dm" && (
                    <GroupActions player={player} group={group} base={base} name={name} viewer={viewer} />
                )}
            </header>

            <div
                role="log"
                aria-label={`Messages in ${title}`}
                aria-live="polite"
                tabIndex={0}
                className="flex min-h-0 flex-1 flex-col-reverse gap-3 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
                {messages.isPending && (
                    <div className="flex flex-col gap-3" role="status">
                        <span className="sr-only">Loading messages…</span>
                        <Skeleton className="h-10 w-1/2" />
                        <Skeleton className="ml-auto h-10 w-1/3" />
                        <Skeleton className="h-14 w-2/5" />
                    </div>
                )}
                {!messages.isPending && !list.length && (
                    <p className="m-auto text-sm text-muted-foreground">No messages yet.</p>
                )}
                {list.map((message) => {
                    const mine = message.sender === viewer;
                    const isEditing = editing?.id === message.id;
                    return (
                        <article
                            key={message.id}
                            aria-label={`${name(message.sender)}, ${new Date(message.sent_at).toLocaleString()}`}
                            className={cn(
                                "group/msg flex max-w-[80%] flex-col gap-1",
                                mine ? "items-end self-end" : "items-start self-start",
                                isEditing && "w-full max-w-xl",
                            )}
                        >
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                {!mine && <span className="font-medium text-foreground">{name(message.sender)}</span>}
                                <time dateTime={message.sent_at} title={new Date(message.sent_at).toLocaleString()}>
                                    {formatTime(message.sent_at)}
                                </time>
                                {message.edited_at && <span>· edited</span>}
                                {mine && !target && !isEditing && (
                                    <span className="flex opacity-0 transition-opacity group-focus-within/msg:opacity-100 group-hover/msg:opacity-100">
                                        <IconAction
                                            label="Edit message"
                                            className="size-6"
                                            onClick={() => setEditing({ id: message.id, content: message.content })}
                                        >
                                            <Pencil className="size-3.5" />
                                        </IconAction>
                                        <IconAction label="Delete message" danger className="size-6" onClick={() => setDeleting(message.id)}>
                                            <Trash2 className="size-3.5" />
                                        </IconAction>
                                    </span>
                                )}
                            </div>
                            {isEditing ? (
                                <form
                                    onSubmit={(event) => {
                                        event.preventDefault();
                                        edit.mutate(editing);
                                    }}
                                    className="flex w-full items-center gap-1"
                                >
                                    <Input
                                        value={editing.content}
                                        onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                                        onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                                        aria-label="Edit message"
                                        maxLength={4000}
                                        autoFocus
                                    />
                                    <IconAction label="Save" type="submit" disabled={edit.isPending}>
                                        <Check />
                                    </IconAction>
                                    <IconAction label="Cancel editing" onClick={() => setEditing(null)}>
                                        <X />
                                    </IconAction>
                                </form>
                            ) : (
                                <div
                                    className={cn(
                                        "rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words",
                                        mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted",
                                    )}
                                >
                                    {message.content}
                                </div>
                            )}
                            {message.sent_by && (
                                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                    <PlayerAvatar name={message.sent_by.username ?? "?"} className="rounded-[4px]" />
                                    {target ? "Answered by" : "Sent by"} {message.sent_by.username ?? message.sent_by.id.slice(0, 8)}
                                </span>
                            )}
                            {message.session_invite && (
                                <span className="text-xs text-muted-foreground">
                                    World invite · {message.session_invite.status}
                                </span>
                            )}
                        </article>
                    );
                })}
                {messages.hasNextPage && (
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => messages.fetchNextPage()}
                        disabled={messages.isFetchingNextPage}
                        className="self-center"
                    >
                        {messages.isFetchingNextPage ? "Loading…" : "Load older"}
                    </Button>
                )}
            </div>

            <div className="px-3 empty:hidden">
                <ErrorBanner error={messages.error ?? send.error ?? edit.error ?? remove.error} />
            </div>
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
                className={cn("flex items-end gap-2 border-t p-3", target && "pb-1.5")}
            >
                <Textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            submit();
                        }
                    }}
                    maxLength={4000}
                    rows={1}
                    placeholder={target ? `Message ${title} as ${name(viewer)}` : `Message ${title}`}
                    aria-label="Message"
                    aria-describedby={hintId}
                    className="max-h-40 min-h-9 resize-none"
                />
                <Button type="submit" disabled={!draft.trim() || send.isPending}>
                    <Send />
                    Send
                </Button>
            </form>
            {target && (
                <p className="flex items-center gap-1.5 px-3 pb-3 text-xs text-muted-foreground">
                    <EyeOff className="size-3 shrink-0" />
                    {title} sees {name(viewer)}. Only staff see who answered. Each send is logged with your name.
                </p>
            )}
            <p id={hintId} className="sr-only">
                Enter sends, Shift+Enter adds a new line.
            </p>

            <Confirm
                open={deleting !== null}
                onCancel={() => setDeleting(null)}
                onConfirm={() => {
                    if (deleting !== null) remove.mutate(deleting);
                    setDeleting(null);
                }}
                title="Delete this message?"
                description="It disappears for everyone in the chat."
                action="Delete"
            />
        </>
    );
}

/** Members, rename, leave and claim, for whatever the group kind allows. */
function GroupActions({
    player,
    group,
    base,
    name,
    viewer,
}: {
    player: Session;
    group: Group;
    base: QueryKey;
    name: (uuid: string) => string;
    viewer: string;
}) {
    const [renaming, setRenaming] = useState<string | null>(null);
    const [adding, setAdding] = useState("");
    const [confirm, setConfirm] = useState<"leave" | "claim" | { remove: string } | null>(null);
    const editable = group.kind === "group" && !group.special;
    const addId = useId();

    const rename = useChatMutation(base, (title: string) =>
        adminRequest(player, "PATCH", `/v1/groups/${group.id}`, { name: title }).then(() => {
            setRenaming(null);
            toast.success("Group renamed");
        }),
    );
    const add = useChatMutation(base, async (input: string) => {
        await adminRequest(player, "POST", `/groups/${group.id}/members/${await toUuid(player, input)}`);
        setAdding("");
        toast.success("Member added");
    });
    const removeMember = useChatMutation(base, (uuid: string) =>
        adminRequest(player, "DELETE", `/groups/${group.id}/members/${uuid}`),
    );
    const claim = useChatMutation(base, () =>
        adminRequest(player, "POST", `/groups/${group.id}/claim`).then(() => toast.success("Converted to a normal chat")),
    );

    return (
        <div className="flex items-center gap-1">
            <Sheet>
                <SheetTrigger asChild>
                    <Button variant="ghost" size="sm" aria-label={`Members (${group.members.length})`}>
                        <Users />
                        {group.members.length}
                    </Button>
                </SheetTrigger>
                <SheetContent>
                    <SheetHeader>
                        <SheetTitle>Members</SheetTitle>
                        <SheetDescription>{group.name ?? "This group"}</SheetDescription>
                    </SheetHeader>
                    <div className="flex flex-col gap-4 px-4">
                        <ul className="flex flex-col divide-y rounded-lg border">
                            {group.members.map((member) => (
                                <li key={member} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                                    <span className="flex-1 truncate">
                                        {name(member)}
                                        {member === viewer && <span className="text-muted-foreground"> (you)</span>}
                                    </span>
                                    {editable && member !== viewer && (
                                        <IconAction
                                            label={`Remove ${name(member)}`}
                                            danger
                                            onClick={() => setConfirm({ remove: member })}
                                        >
                                            <UserMinus />
                                        </IconAction>
                                    )}
                                </li>
                            ))}
                        </ul>
                        {editable && (
                            <form
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    if (adding.trim()) add.mutate(adding);
                                }}
                                className="flex flex-col gap-1.5"
                            >
                                <label htmlFor={addId} className="text-sm font-medium">
                                    Add a member
                                </label>
                                <div className="flex gap-2">
                                    <Input
                                        id={addId}
                                        value={adding}
                                        onChange={(e) => setAdding(e.target.value)}
                                        placeholder="Username or UUID"
                                    />
                                    <Button type="submit" variant="outline" disabled={!adding.trim() || add.isPending}>
                                        <UserPlus />
                                        Add
                                    </Button>
                                </div>
                            </form>
                        )}
                        <ErrorBanner error={add.error ?? removeMember.error} />
                    </div>
                </SheetContent>
            </Sheet>

            {(editable || group.special) && (
                <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label="Chat options">
                            <EllipsisVertical />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        {editable && (
                            <DropdownMenuItem onSelect={() => setRenaming(group.name ?? "")}>
                                <Pencil />
                                Rename
                            </DropdownMenuItem>
                        )}
                        {group.special && (
                            <DropdownMenuItem onSelect={() => setConfirm("claim")}>
                                <MessagesSquare />
                                Convert to normal chat
                            </DropdownMenuItem>
                        )}
                        {editable && (
                            <DropdownMenuItem variant="destructive" onSelect={() => setConfirm("leave")}>
                                <LogOut />
                                Leave group
                            </DropdownMenuItem>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}

            <Dialog open={renaming !== null} onOpenChange={(next) => !next && (setRenaming(null), rename.reset())}>
                <DialogContent>
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (renaming !== null) rename.mutate(renaming.trim());
                        }}
                        className="flex flex-col gap-4"
                    >
                        <DialogHeader>
                            <DialogTitle>Rename group</DialogTitle>
                        </DialogHeader>
                        <Field label="Name">
                            <Input
                                value={renaming ?? ""}
                                onChange={(e) => setRenaming(e.target.value)}
                                maxLength={64}
                                autoFocus
                            />
                        </Field>
                        <ErrorBanner error={rename.error} />
                        <DialogFooter>
                            <DialogClose asChild>
                                <Button type="button" variant="outline">
                                    Cancel
                                </Button>
                            </DialogClose>
                            <Button type="submit" disabled={rename.isPending}>
                                Save
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Confirm
                open={confirm !== null}
                onCancel={() => setConfirm(null)}
                onConfirm={() => {
                    const onError = (error: Error) => toast.error(error.message);
                    if (confirm === "leave")
                        removeMember.mutate(viewer, { onSuccess: () => toast.success("Left the group"), onError });
                    else if (confirm === "claim") claim.mutate(undefined, { onError });
                    else if (confirm)
                        removeMember.mutate(confirm.remove, { onSuccess: () => toast.success("Member removed"), onError });
                    setConfirm(null);
                }}
                title={
                    confirm === "leave"
                        ? "Leave this group?"
                        : confirm === "claim"
                          ? "Convert to a normal chat?"
                          : `Remove ${confirm ? name(confirm.remove) : ""}?`
                }
                description={
                    confirm === "claim"
                        ? "This Special Chat becomes a normal group chat owned by the Special Chat account. The player keeps this as their only chat with staff."
                        : undefined
                }
                action={confirm === "leave" ? "Leave" : confirm === "claim" ? "Convert" : "Remove"}
                destructive={confirm !== "claim"}
            />
        </div>
    );
}
