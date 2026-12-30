import { Languages } from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/session";
import { supportKey, supportRequest, ticketPath } from "@/lib/support/api";
import { languageLabel } from "@/lib/support/copy";
import type { MessageTranslation, StaffMessage, TicketDetail, TicketTranslations } from "@/lib/support/types";

const POLL_MS = 4_000;
const MAX_POLLS = 20;

/** Changes when a public message arrives or is edited, so only then is a new translation asked for. */
export function translationVersion(messages: StaffMessage[]): string {
    let newest = 0;
    let edited = "";
    for (const message of messages) {
        if (message.internal || message.author_kind === "system") continue;
        newest = Math.max(newest, message.id);
        if (message.edited_at && message.edited_at > edited) edited = message.edited_at;
    }
    return `${newest}:${edited}`;
}

export function translationFor(data: TicketTranslations | undefined, message: StaffMessage): MessageTranslation | null {
    if (message.internal || message.deleted_at) return null;
    return data?.translations.find((item) => item.message_id === message.id) ?? null;
}

export function TranslatedText({ translation }: { translation: MessageTranslation }) {
    return (
        <div className="flex max-w-full items-start gap-1.5 border-l-2 pl-2 text-[13px] leading-[18px]">
            <Languages className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
                <p className="break-words whitespace-pre-wrap">{translation.content}</p>
                <p className="text-xs text-muted-foreground">Machine translation from {languageLabel(translation.source_language)}</p>
            </div>
        </div>
    );
}

export function Translation({ message, ticket }: { message: StaffMessage; ticket: TicketDetail }) {
    const session = useSession();
    const { data } = useQuery({
        queryKey: supportKey(session.env, "translations", ticket.id, translationVersion(ticket.messages)),
        queryFn: () => supportRequest<TicketTranslations>(session, "POST", ticketPath(ticket.id, "/translations")),
        enabled: true,
        staleTime: Infinity,
        retry: false,
        placeholderData: keepPreviousData,
        refetchInterval: (query) => (query.state.data?.pending && query.state.dataUpdateCount < MAX_POLLS ? POLL_MS : false),
    });
    const translation = translationFor(data, message);
    return translation && <TranslatedText translation={translation} />;
}
