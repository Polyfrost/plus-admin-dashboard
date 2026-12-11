import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { isMe, type SupportAccess } from "@/lib/support/access";
import type { StaffMember } from "@/lib/support/types";
import { ErrorNote, Spinner } from "@/components/support/shared";
import { useStaff } from "@/components/support/queue/data";
import { StaffAvatar as RosterAvatar } from "@/components/support/queue/TicketRows";
import { awayLabel, mentionable, rosterOf } from "@/components/support/ticket/staff";
import { MENU } from "./MacroPicker";

const SHOWN = 8;
const BEFORE_CARET = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{0,16})$/;

export interface MentionQuery {
    start: number;
    end: number;
    query: string;
}

export function mentionAt(text: string, caret: number): MentionQuery | null {
    const match = BEFORE_CARET.exec(text.slice(0, caret));
    if (!match) return null;
    return { start: caret - match[2].length - 1, end: caret, query: match[2] };
}

export function insertMention(text: string, at: MentionQuery, name: string): { text: string; caret: number } {
    const after = text.slice(at.end);
    const spaced = /^\s/.test(after) ? after : ` ${after}`;
    const head = `${text.slice(0, at.start)}@${name}`;
    return { text: `${head}${spaced}`, caret: head.length + 1 };
}

export function useMentionStaff(query: string | null, enabled: boolean, access: SupportAccess) {
    const staff = useStaff(enabled);
    const items = useMemo(() => {
        if (query === null) return [];
        const typed = query.toLowerCase();
        const pool = rosterOf(staff.data).filter((member) => mentionable(member) && !isMe(access, member.id, member.name));
        const starts = pool.filter((member) => member.name.toLowerCase().startsWith(typed));
        const contains = pool.filter((member) => !member.name.toLowerCase().startsWith(typed) && member.name.toLowerCase().includes(typed));
        return [...starts, ...contains].slice(0, SHOWN);
    }, [staff.data, query, access]);
    return { items, pending: enabled && staff.isPending, error: staff.error };
}

export function MentionMenu({
    id,
    query,
    items,
    active,
    pending,
    error,
    now,
    onActive,
    onPick,
}: {
    id: string;
    query: string;
    items: StaffMember[];
    active: number;
    pending: boolean;
    error: unknown;
    now: number;
    onActive: (index: number) => void;
    onPick: (member: StaffMember) => void;
}) {
    return (
        <div className={cn("absolute bottom-full left-0 z-30 mb-2.5 w-[min(320px,100%)]", MENU)}>
            <div className="px-1.5 py-1 text-xs font-medium text-muted-foreground">
                {query ? `Staff matching "${query}"` : "Mention someone on staff"}
            </div>
            {pending ? (
                <div className="flex justify-center py-4" role="status" aria-label="Loading">
                    <Spinner />
                </div>
            ) : error ? (
                <ErrorNote error={error} className="m-1" />
            ) : items.length === 0 ? (
                <div className="px-1.5 py-2 text-muted-foreground">Nobody on staff goes by that name.</div>
            ) : (
                <div id={id} role="listbox" aria-label="Staff" className="flex max-h-72 flex-col overflow-y-auto">
                    {items.map((member, index) => {
                        const away = awayLabel(member, now);
                        return (
                            <div
                                key={member.id}
                                id={`${id}-${index}`}
                                role="option"
                                aria-selected={index === active}
                                onMouseEnter={() => onActive(index)}
                                onMouseDown={(event) => {
                                    event.preventDefault();
                                    onPick(member);
                                }}
                                className={cn("flex cursor-default items-center gap-2 rounded-md p-1.5 whitespace-nowrap", index === active && "bg-accent")}
                            >
                                <RosterAvatar name={member.name} status={away ? "away" : "on"} />
                                <span className="truncate">{member.name}</span>
                                {away && <span className="ml-auto pl-4 text-xs text-muted-foreground">{away}</span>}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
