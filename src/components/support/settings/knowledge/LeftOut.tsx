import { useMemo, useState } from "react";
import { BookOpen, Calendar, Check, ChevronDown, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { useSupportAccess, type SupportAccess } from "@/lib/support/access";
import type { KbArticle, KbArticles } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ErrorNote, QueryState, Spinner } from "@/components/support/shared";
import { SaveDialog } from "@/components/support/settings/agent/common";
import { useSaveServerSettings } from "@/components/support/settings/agent/data";
import { SectionCard, SectionHead, fullDay, shortDay } from "@/components/support/settings/knowledge/SectionCard";

type Article = KbArticle & { confirmed_by_name?: string | null };

interface MacroLink {
    id: string;
    kb_url: string | null;
}

function confirmer(article: Article, access: SupportAccess): string {
    if (article.confirmed_by !== null && article.confirmed_by === access.userId) return "you";
    return article.confirmed_by_name ?? `user ${article.confirmed_by}`;
}

const normalize = (url: string) => url.trim().replace(/[#?].*$/, "").replace(/\/+$/, "").toLowerCase();

export function LeftOut() {
    const access = useSupportAccess();
    const articles = useSupportQuery<KbArticles>(["kb", "articles", "stale"], "/admin/support/kb/articles?fresh=false", {
        staleTime: 60_000,
    });
    const macros = useSupportQuery<MacroLink[]>(["kb", "macro-links"], "/admin/support/macros", { staleTime: 5 * 60_000 });
    const [confirmed, setConfirmed] = useState<Article[]>([]);
    const confirm = useSupportMutation<string, Article>(
        (session, id) => supportRequest<Article>(session, "POST", `/admin/support/kb/articles/${id}/confirm`),
        [["kb"]],
    );
    const listed = articles.data?.articles ?? [];
    const stale = listed.filter((article) => !confirmed.some((done) => done.id === article.id));
    const reported = (articles.data as (KbArticles & { total?: unknown }) | undefined)?.total;
    const count = typeof reported === "number" ? Math.max(stale.length, reported - (listed.length - stale.length)) : stale.length;

    const quotes = useMemo(() => {
        const counts = new Map<string, number>();
        for (const macro of Array.isArray(macros.data) ? macros.data : []) {
            if (!macro.kb_url) continue;
            const key = normalize(macro.kb_url);
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        return counts;
    }, [macros.data]);

    const run = (id: string) => {
        confirm.mutate(id, {
            onSuccess: (article) => {
                setConfirmed((previous) => [article, ...previous.filter((done) => done.id !== article.id)]);
                toast.success(`${article.title} is back in deflection and Frost's sources.`);
            },
        });
    };

    const quotedBy = (article: Article) => {
        const count = article.url ? (quotes.get(normalize(article.url)) ?? 0) : 0;
        if (!count) return "";
        return ` · quoted by ${count} ${count === 1 ? "macro" : "macros"}`;
    };

    return (
        <SectionCard>
            <SectionHead
                icon={<BookOpen />}
                title="Left out"
                right={articles.data ? <span className="text-xs text-muted-foreground">{count.toLocaleString()} {count === 1 ? "article" : "articles"}</span> : null}
            />
            <div className="mt-2.5" data-setting="support_kb.fresh_since">
                <FreshSince current={articles.data?.fresh_since ?? null} admin={access.admin} />
            </div>
            <ErrorNote error={confirm.error} className="mt-2" />
            <div className="mt-2">
                <QueryState query={articles} what="Stale articles" isEmpty={stale.length === 0 && confirmed.length === 0} empty="Every synced article is fresh.">
                    <ul className="flex flex-col">
                        {confirmed.map((article) => (
                            <li key={article.id} className="flex flex-col gap-px border-t py-2 text-[13px] leading-[18px]">
                                <span className="truncate font-medium">{article.title}</span>
                                <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                                    <Check className="size-3" />
                                    Re-confirmed by {confirmer(article, access)}, {shortDay(article.confirmed_at)}
                                </span>
                            </li>
                        ))}
                        {stale.map((article) => (
                            <li key={article.id} className="flex items-center gap-2 border-t py-2 text-[13px] leading-[18px]">
                                <div className="flex min-w-0 flex-1 flex-col gap-px">
                                    <span className="truncate font-medium" title={article.path}>
                                        {article.title}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        {article.last_commit_at ? `Last changed ${shortDay(article.last_commit_at)}` : "No commit date"}
                                        {quotedBy(article)}
                                        {article.confirmed_at && ` · last re-confirmed by ${confirmer(article, access)}, ${shortDay(article.confirmed_at)}`}
                                    </span>
                                </div>
                                {access.manage && (
                                    <Button
                                        variant="outline"
                                        size="xs"
                                        onClick={() => run(article.id)}
                                        disabled={confirm.isPending && confirm.variables === article.id}
                                    >
                                        {confirm.isPending && confirm.variables === article.id ? <Spinner className="size-3" /> : <Check />}
                                        Re-confirm
                                    </Button>
                                )}
                                {article.url && (
                                    <Button variant="ghost" size="icon-xs" asChild>
                                        <a href={article.url} target="_blank" rel="noreferrer" aria-label={`Open ${article.title}`}>
                                            <ExternalLink />
                                        </a>
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                </QueryState>
            </div>
        </SectionCard>
    );
}

function FreshSince({ current, admin }: { current: string | null; admin: boolean }) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState(current ?? "");
    const [confirming, setConfirming] = useState(false);
    const save = useSaveServerSettings();
    const label = current ? fullDay(`${current}T12:00:00`) : "No date";

    const confirm = (reason: string) => {
        save.mutate(
            { patch: { support_kb: { fresh_since: draft || null } }, reason },
            {
                onSuccess: () => {
                    setConfirming(false);
                    toast.success("Fresh-since date saved.");
                },
            },
        );
    };

    return (
        <div className="flex flex-col gap-1.5">
            <Label className="leading-5" htmlFor="fresh-since-trigger">Fresh since</Label>
            <Popover
                open={open}
                onOpenChange={(next) => {
                    setOpen(next);
                    if (next) setDraft(current ?? "");
                }}
            >
                <PopoverTrigger asChild>
                    <button
                        id="fresh-since-trigger"
                        type="button"
                        className="inline-flex h-7 w-[170px] items-center gap-1.5 rounded-lg border border-input pr-2 pl-2.5 text-[13px] whitespace-nowrap focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30"
                    >
                        <Calendar className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="flex-1 truncate text-left">{label}</span>
                        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="flex w-64 flex-col gap-2 p-3">
                    {admin ? (
                        <form
                            className="flex flex-col gap-2"
                            onSubmit={(event) => {
                                event.preventDefault();
                                setOpen(false);
                                setConfirming(true);
                            }}
                        >
                            <Input type="date" aria-label="Fresh since" value={draft} onChange={(event) => setDraft(event.target.value)} />
                            <div className="flex justify-end gap-2">
                                {current && (
                                    <Button type="button" variant="ghost" size="sm" onClick={() => setDraft("")}>
                                        Clear
                                    </Button>
                                )}
                                <Button type="submit" size="sm" disabled={draft === (current ?? "")}>
                                    Save
                                </Button>
                            </div>
                        </form>
                    ) : (
                        <p className="text-sm text-muted-foreground">Only admins can change this date.</p>
                    )}
                </PopoverContent>
            </Popover>
            <p className="text-xs text-muted-foreground">Articles last changed before this stay out of deflection and Frost's sources.</p>
            <SaveDialog
                open={confirming}
                onOpenChange={setConfirming}
                title="Change the fresh-since date?"
                description={
                    draft
                        ? `Articles last changed or re-confirmed before ${fullDay(`${draft}T12:00:00`)} leave deflection and Frost's sources.`
                        : "With no date, every synced article counts as fresh."
                }
                busy={save.isPending}
                error={save.error}
                onConfirm={confirm}
            />
        </div>
    );
}
