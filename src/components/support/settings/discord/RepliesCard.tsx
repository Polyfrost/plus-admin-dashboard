import { useMemo, useState } from "react";
import { Check, CircleCheck, CircleSlash, Clock, EyeOff, History, Hourglass, ThumbsDown, ThumbsUp, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ErrorNote, QueryState, Spinner, Tag } from "@/components/support/shared";
import { query, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import type { ExampleLabel, PointerExample, PointerReplies, PointerReply } from "@/lib/support/types";
import { SectionCard, SectionHead } from "@/components/support/settings/knowledge/SectionCard";
import { channelNames, exampleList, replyTime, useDiscordServer, useExamples, type Example } from "@/components/support/settings/discord/data";

export function RepliesCard({ manage }: { manage: boolean }) {
    const [cursors, setCursors] = useState<(string | null)[]>([null]);
    const first = useSupportQuery<PointerReplies>(["pointer", "replies", null], "/admin/support/pointer/replies");
    const counts = first.data?.counts;

    return (
        <SectionCard>
            <SectionHead
                icon={<History />}
                title="Pointer replies"
                right={
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="size-3" />
                        Text deleted after 14 days
                    </span>
                }
            />
            {counts && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                    <Count value={counts.replies} label="Replies" />
                    <Count value={counts.open_pressed} label="Open a ticket pressed" />
                    <Count value={counts.not_a_question} label="Not a question" />
                    {counts.shadow !== undefined && <Count value={counts.shadow} label="Shadow hits" />}
                    {counts.failed !== undefined && <Count value={counts.failed} label="Post failed" />}
                </div>
            )}
            <div className="-mx-4 mt-2.5 -mb-4">
                <QueryState query={first} what="Pointer replies" isEmpty={!first.data?.items.length} empty="No pointer replies or shadow hits in the last 14 days.">
                    <div className="flex flex-col overflow-hidden rounded-b-xl">
                        {cursors.map((cursor, index) => (
                            <ReplyPage
                                key={cursor ?? "first"}
                                cursor={cursor}
                                manage={manage}
                                last={index === cursors.length - 1}
                                onMore={(next) => setCursors([...cursors, next])}
                            />
                        ))}
                    </div>
                </QueryState>
            </div>
        </SectionCard>
    );
}

function Count({ value, label }: { value: number; label: string }) {
    return (
        <span className="after:ml-1.5 after:text-muted-foreground after:content-['·'] last:after:content-none">
            <b className="font-semibold tabular-nums">{value.toLocaleString()}</b> <span className="text-muted-foreground">{label}</span>
        </span>
    );
}

function ReplyPage({ cursor, manage, last, onMore }: { cursor: string | null; manage: boolean; last: boolean; onMore: (cursor: string) => void }) {
    const page = useSupportQuery<PointerReplies>(["pointer", "replies", cursor], `/admin/support/pointer/replies${query({ cursor })}`);
    const server = useDiscordServer();
    const examples = useExamples();
    const channels = useMemo(() => channelNames(server.data), [server.data]);
    const byId = useMemo(() => {
        const map = new Map<string, Example>();
        for (const example of exampleList(examples.data)) map.set(example.id, example);
        return map;
    }, [examples.data]);

    if (cursor !== null && (page.isPending || page.error)) {
        return (
            <div className="border-t px-4 py-3">
                <QueryState query={page} rows={2}>
                    {null}
                </QueryState>
            </div>
        );
    }
    if (!page.data) return null;

    return (
        <>
            {page.data.items.map((reply) => (
                <ReplyRow
                    key={reply.id}
                    reply={reply}
                    channel={channels.get(reply.channel_id)}
                    example={reply.example_id ? byId.get(reply.example_id) : undefined}
                    manage={manage}
                />
            ))}
            {last && page.data.next && (
                <div className="border-t px-4 py-3">
                    <Button variant="outline" size="sm" className="w-full" onClick={() => onMore(page.data.next!)}>
                        Show older
                    </Button>
                </div>
            )}
        </>
    );
}

function Outcome({ reply }: { reply: PointerReply }) {
    if (reply.status === "failed") {
        return (
            <Tag tone="red" icon={<TriangleAlert />}>
                Post failed
            </Tag>
        );
    }
    if (reply.mode === "shadow") {
        return (
            <Tag tone="gray" square icon={<EyeOff />} title="Logged without a reply">
                Shadow
            </Tag>
        );
    }
    if (reply.not_a_question_at) {
        return (
            <>
                <Tag tone="amber" icon={<CircleSlash />}>
                    Not a question
                </Tag>
                <span>{reply.not_a_question_by === "staff" ? "by staff" : "by the author"}</span>
            </>
        );
    }
    if (reply.open_pressed_at) {
        return (
            <Tag tone="green" icon={<CircleCheck />}>
                Open a ticket pressed
            </Tag>
        );
    }
    if (reply.status === "pending") {
        return (
            <Tag tone="gray" square icon={<Hourglass />}>
                Posting
            </Tag>
        );
    }
    return (
        <Tag tone="gray" square>
            No action
        </Tag>
    );
}

function savedText(reply: PointerReply, example: Example | undefined): string {
    if (example?.source === "not_a_question" || (!example && reply.not_a_question_at)) return "Saved as a no example";
    const label = example?.label;
    const by = example?.created_by_name ? ` by ${example.created_by_name}` : "";
    return label ? `Added as a ${label} example${by}` : "Added as an example";
}

function ReplyRow({ reply, channel, example, manage }: { reply: PointerReply; channel: string | undefined; example: Example | undefined; manage: boolean }) {
    const failed = reply.status === "failed";
    const add = useSupportMutation<ExampleLabel, PointerExample>(
        (session, label) => supportRequest<PointerExample>(session, "POST", `/admin/support/pointer/replies/${reply.id}/example`, { label }),
        [["pointer", "replies"], ["pointer", "examples"]],
    );
    const saved = !!reply.example_id || add.isSuccess;

    const save = (label: ExampleLabel) => add.mutate(label, { onSuccess: () => toast.success(`Added as a ${label} example.`) });

    return (
        <div className="flex flex-col gap-[5px] border-t px-4 py-[9px] hover:bg-primary/9">
            {failed ? (
                <span className="text-[13px] leading-[18px] text-muted-foreground">No text kept: the reply didn't post.</span>
            ) : (
                <span className="truncate text-[13px] leading-[18px]" title={reply.content ?? undefined}>
                    {reply.content}
                </span>
            )}
            {!failed && reply.replied_to_content && (
                <div className="truncate border-l-2 py-0.5 pl-2 text-xs text-muted-foreground">
                    Replying to{reply.replied_to_author_name ? ` ${reply.replied_to_author_name}` : ""}: {reply.replied_to_content}
                    {reply.reply_to_author && " (a reply to this author)"}
                </div>
            )}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
                <Outcome reply={reply} />
                <span className="font-mono">{channel ? `#${channel}` : reply.channel_id}</span>
                <span>{replyTime(reply.created_at)}</span>
                <span className="font-mono tabular-nums">Score {reply.score.toFixed(2)}</span>
                {!failed && (
                    <span className="ml-auto flex flex-wrap items-center gap-1.5">
                        {saved ? (
                            <span className="inline-flex items-center gap-1">
                                <Check className="size-3" />
                                {add.data ? `Added as a ${add.data.label ?? add.variables} example` : savedText(reply, example)}
                            </span>
                        ) : (
                            manage && (
                                <>
                                    <Button variant="outline" size="xs" disabled={add.isPending} onClick={() => save("yes")}>
                                        {add.isPending && add.variables === "yes" ? <Spinner className="size-3" /> : <ThumbsUp />}
                                        Add as yes example
                                    </Button>
                                    <Button variant="outline" size="xs" disabled={add.isPending} onClick={() => save("no")}>
                                        {add.isPending && add.variables === "no" ? <Spinner className="size-3" /> : <ThumbsDown />}
                                        Add as no example
                                    </Button>
                                </>
                            )
                        )}
                    </span>
                )}
            </div>
            {add.error && <ErrorNote error={add.error} className="text-xs" />}
        </div>
    );
}
