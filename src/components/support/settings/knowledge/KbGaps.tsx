import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CircleHelp, Copy, Ellipsis, Pencil } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession, type Session } from "@/lib/session";
import { SupportError, query, supportKey, supportRequest } from "@/lib/support/api";
import { useSupportAccess } from "@/lib/support/access";
import type { KbGap, KbGapRow } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { QueryState, Tag } from "@/components/support/shared";
import { useServerSettings } from "@/components/support/settings/agent/data";
import { SectionCard, SectionHead, shortDay } from "@/components/support/settings/knowledge/SectionCard";

type GapItem = KbGap | KbGapRow;
type GapsResponse = GapItem[] | { gaps?: GapItem[]; items?: GapItem[]; week_of?: string | null; total?: number; next_cursor?: string | null };

const MAX_PAGES = 100;

async function allGaps(session: Session): Promise<GapsResponse> {
    const first = await supportRequest<GapsResponse>(session, "GET", "/admin/support/agent/kb-gaps");
    if (Array.isArray(first)) return first;
    const rows = [...(first.gaps ?? first.items ?? [])];
    let cursor = first.next_cursor ?? null;
    for (let page = 1; cursor && page < MAX_PAGES; page += 1) {
        const next = await supportRequest<GapsResponse>(session, "GET", `/admin/support/agent/kb-gaps${query({ cursor })}`);
        if (Array.isArray(next)) {
            rows.push(...next);
            break;
        }
        rows.push(...(next.gaps ?? next.items ?? []));
        cursor = next.next_cursor ?? null;
    }
    return { ...first, gaps: undefined, items: rows, next_cursor: null };
}

function grouped(rows: GapItem[]): KbGap[] {
    const groups = new Map<string, KbGap>();
    const out: KbGap[] = [];
    for (const row of rows) {
        if ("questions" in row) {
            out.push(row);
            continue;
        }
        const question = row.question?.trim();
        if (!question) continue;
        const topic = row.topic?.trim() || question;
        const key = topic.toLowerCase();
        let group = groups.get(key);
        if (!group) {
            group = { topic, count: 0, questions: [] };
            groups.set(key, group);
            out.push(group);
        }
        group.count += 1;
        group.questions.push({ ticket_id: row.ticket_id, number: row.number, question, created_at: row.created_at });
    }
    return out;
}

function gapsOf(data: GapsResponse | undefined): KbGap[] {
    if (!data) return [];
    return grouped(Array.isArray(data) ? data : (data.gaps ?? data.items ?? []));
}

const SHOWN_TICKETS = 3;
const DEFAULT_REPO = "Polyfrost/Knowledgebase";

function slug(topic: string): string {
    return topic
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}

function useArticleLink() {
    const access = useSupportAccess();
    const settings = useServerSettings(access.admin);
    const kb = settings.data?.support_kb as { repo?: string | null } | undefined;
    const repo = kb?.repo?.trim() || DEFAULT_REPO;
    return (topic: string) => `https://github.com/${repo}/new/main?filename=${encodeURIComponent(`${slug(topic)}.md`)}`;
}

export function KbGaps() {
    const session = useSession();
    const response = useQuery<GapsResponse>({
        queryKey: supportKey(session.env, "kb", "gaps"),
        queryFn: () => allGaps(session),
        enabled: true,
        staleTime: 5 * 60_000,
        retry: (count, error) => !(error instanceof SupportError && error.status < 500) && count < 2,
    });
    const articleLink = useArticleLink();
    const gaps = [...gapsOf(response.data)].sort((a, b) => b.count - a.count);
    const data = response.data && !Array.isArray(response.data) ? response.data : null;
    const total = data?.total ?? gaps.reduce((sum, gap) => sum + gap.count, 0);
    const week = data?.week_of ? `Week of ${shortDay(`${data.week_of}T12:00:00`)}` : "This week";

    return (
        <SectionCard>
            <SectionHead
                icon={<CircleHelp />}
                title="KB gaps"
                right={
                    response.data ? (
                        <span className="text-xs text-muted-foreground">
                            {week} · {total} {total === 1 ? "question" : "questions"}
                        </span>
                    ) : null
                }
            />
            <div className="mt-2">
                <QueryState query={response} what="KB gaps" isEmpty={gaps.length === 0} empty="No gaps this week. Frost found an answer for everything it was asked.">
                    <ul className="flex flex-col">
                        {gaps.map((gap, index) => (
                            <Gap key={gap.topic} gap={gap} top={index === 0} href={articleLink(gap.topic)} />
                        ))}
                    </ul>
                </QueryState>
            </div>
        </SectionCard>
    );
}

function Gap({ gap, top, href }: { gap: KbGap; top: boolean; href: string }) {
    const [open, setOpen] = useState(false);
    const tickets = [
        ...new Map(
            gap.questions.flatMap((question) => (question.ticket_id ? [[question.ticket_id, { ...question, ticket_id: question.ticket_id }] as const] : [])),
        ).values(),
    ];
    const shown = open ? tickets : tickets.slice(0, SHOWN_TICKETS);
    const hidden = Math.max(0, Math.max(gap.count, tickets.length) - SHOWN_TICKETS);
    const sample = gap.questions[0]?.question;

    const copy = () => {
        const text = gap.questions.map((question) => `${question.number ? `#${question.number}: ` : ""}${question.question}`).join("\n");
        void navigator.clipboard.writeText(text).then(
            () => toast.success("Questions copied."),
            () => toast.error("Couldn't copy the questions."),
        );
    };

    return (
        <li className="flex flex-col gap-1 border-t py-2.5">
            <div className="flex items-center gap-2">
                <span className="min-w-0 text-[13px] leading-[18px] font-medium">{gap.topic}</span>
                <Tag tone="gray" square>
                    {gap.count} {gap.count === 1 ? "question" : "questions"}
                </Tag>
                <span className="ml-auto shrink-0">
                    {top ? (
                        <Button variant="outline" size="xs" asChild>
                            <a href={href} target="_blank" rel="noreferrer">
                                <Pencil />
                                Write article
                            </a>
                        </Button>
                    ) : (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-xs" aria-label={`More for ${gap.topic}`}>
                                    <Ellipsis />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild>
                                    <a href={href} target="_blank" rel="noreferrer">
                                        <Pencil />
                                        Write article
                                    </a>
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={copy}>
                                    <Copy />
                                    Copy the questions
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </span>
            </div>
            {sample && <p className="text-xs break-words text-muted-foreground">"{sample}"</p>}
            <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                {shown.map((question, index) => (
                    <span key={question.ticket_id}>
                        <Link to="/support/tickets/$ticketId" params={{ ticketId: question.ticket_id }} className="tabular-nums hover:text-foreground hover:underline">
                            {question.number ? `#${question.number}` : "Ticket"}
                        </Link>
                        {index < shown.length - 1 && ","}
                    </span>
                ))}
                {!open && hidden > 0 && (
                    <button type="button" className="hover:text-foreground hover:underline" onClick={() => setOpen(true)} disabled={tickets.length <= SHOWN_TICKETS}>
                        and {hidden} more
                    </button>
                )}
            </p>
        </li>
    );
}
