import { useEffect, useState, type ReactNode } from "react";
import { ArrowRightLeft, BotMessageSquare, Lock, Reply, Send, UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { ErrorNote, InsetDialog, Spinner } from "@/components/support/shared";
import { BottomSheet } from "@/components/support/ticket/header/BottomSheet";
import { Button } from "@/components/ui/button";

export type PromptKind = "agent" | "owner";

export type PromptChoice = "takeover" | "whisper" | "helper" | "ask";

interface Option {
    value: PromptChoice;
    icon: ReactNode;
    title: string;
    description: string;
    disabled?: boolean;
    action: string;
}

export function OwnershipPrompt({
    kind,
    onClose,
    onChoose,
    busy,
    error,
    agent,
    player,
    owner,
    canAssign,
    canWhisper,
    thenResolve,
}: {
    kind: PromptKind | null;
    onClose: () => void;
    onChoose: (choice: PromptChoice) => void;
    busy: boolean;
    error: unknown;
    agent: string;
    player: string;
    owner: string | null;
    canAssign: boolean;
    canWhisper: boolean;
    thenResolve: boolean;
}) {
    const phone = useIsMobile();
    const options: Option[] =
        kind === "agent"
            ? [
                  ...(canWhisper && !thenResolve
                      ? [
                            {
                                value: "whisper" as const,
                                icon: <BotMessageSquare />,
                                title: `Whisper it to ${agent} instead`,
                                description: phone
                                    ? `${agent} writes the reply and keeps the ticket.`
                                    : `Only staff and ${agent} see it. ${agent} writes the reply and keeps the ticket.`,
                                action: phone ? "Whisper" : "Send as whisper",
                            },
                        ]
                      : []),
                  {
                      value: "takeover",
                      icon: <UserCheck />,
                      title: thenResolve ? `Take over from ${agent}` : `Take over from ${agent} and send`,
                      description: phone
                          ? `${agent} stops answering. The ticket is yours.`
                          : `The ticket becomes yours and ${agent} stops answering ${player}. It doesn't count toward your claims until ${player} writes again.`,
                      action: thenResolve || phone ? "Take over" : "Take over and send",
                  },
                  ...(!thenResolve
                      ? [
                            {
                                value: "helper" as const,
                                icon: <Reply />,
                                title: `Reply as helper, ${agent} keeps the ticket`,
                                description: phone
                                    ? `Sends now. ${agent} reads it before it writes again.`
                                    : `Your reply sends now. ${agent} reads it before its next turn and won't answer the same messages again.`,
                                action: phone ? "Send" : "Send as helper",
                            },
                        ]
                      : []),
              ]
            : [
                  ...(!thenResolve
                      ? [
                            {
                                value: "helper" as const,
                                icon: <Reply />,
                                title: "Reply as helper",
                                description: `Your reply sends now. ${owner ?? "The owner"} keeps the ticket and gets a notification.`,
                                action: "Send as helper",
                            },
                        ]
                      : []),
                  {
                      value: "ask",
                      icon: <ArrowRightLeft />,
                      title: "Ask to take over",
                      description: `${owner ?? "The owner"} gets a request with Hand over. Your reply stays here until they do.`,
                      action: "Ask to take over",
                  },
                  {
                      value: "takeover",
                      icon: canAssign ? <UserCheck /> : <Lock />,
                      title: "Take over",
                      description: canAssign
                          ? thenResolve
                              ? "The ticket becomes yours, then you pick a resolution."
                              : "The ticket becomes yours and your reply sends."
                          : "Needs Assign support.",
                      disabled: !canAssign,
                      action: thenResolve ? "Take over" : "Take over and send",
                  },
                  ...(canWhisper && !thenResolve
                      ? [
                            {
                                value: "whisper" as const,
                                icon: <BotMessageSquare />,
                                title: `Whisper it to ${agent} instead`,
                                description: `${agent} answers in an internal note. ${player} sees nothing, and ${owner ?? "the owner"} keeps the ticket.`,
                                action: phone ? "Whisper" : "Send as whisper",
                            },
                        ]
                      : []),
              ];

    const first = options.find((option) => !option.disabled)?.value ?? null;
    const [choice, setChoice] = useState<PromptChoice | null>(first);

    useEffect(() => {
        if (kind) setChoice(first);
    }, [kind, first]);

    const selected = options.find((option) => option.value === choice && !option.disabled) ?? null;

    const title =
        kind === "agent"
            ? `${agent} is handling this ticket`
            : owner
              ? `${owner} owns this ticket`
              : "Someone else owns this ticket";
    const description =
        kind === "agent"
            ? phone
                ? `${agent} is handling this ticket. Pick how your reply to ${player} goes out.`
                : `${agent} is handling this ticket. Pick how your reply to ${player} goes out.`
            : "Pick how your reply goes out.";

    const footer = (
        <>
            <Button variant="outline" onClick={onClose} disabled={busy}>
                Cancel
            </Button>
            <Button onClick={() => selected && onChoose(selected.value)} disabled={!selected || busy}>
                {busy ? <Spinner /> : phone ? null : selected?.value === "ask" ? <ArrowRightLeft /> : <Send />}
                {selected?.action ?? "Send"}
            </Button>
        </>
    );

    const body = (
        <>
            <div role="radiogroup" aria-label="How your reply goes out" className={cn("flex flex-col", phone ? "gap-3" : "gap-2")}>
                {options.map((option) => {
                    const on = option.value === choice && !option.disabled;
                    return (
                        <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            disabled={option.disabled || busy}
                            onClick={() => setChoice(option.value)}
                            className={cn(
                                "flex items-start gap-3 rounded-[10px] border p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&>svg]:mt-0.5 [&>svg]:size-[18px] [&>svg]:shrink-0 [&>svg]:text-muted-foreground",
                                on ? "border-primary bg-primary/7" : "hover:bg-muted/50",
                                option.disabled && "cursor-not-allowed opacity-55 hover:bg-transparent",
                            )}
                        >
                            {option.icon}
                            <span className="flex min-w-0 flex-col gap-0.5">
                                <span className="text-sm leading-5 font-medium">{option.title}</span>
                                <span className="text-[13px] leading-5 text-muted-foreground">{option.description}</span>
                            </span>
                        </button>
                    );
                })}
            </div>
            <ErrorNote error={error} />
        </>
    );

    if (phone) {
        return (
            <BottomSheet
                open={kind !== null}
                onOpenChange={(open) => !open && !busy && onClose()}
                title={title}
                description={description}
                footer={footer}
            >
                {body}
            </BottomSheet>
        );
    }

    return (
        <InsetDialog
            open={kind !== null}
            onOpenChange={(open) => !open && !busy && onClose()}
            title={title}
            description={description}
            width={kind === "agent" ? 440 : 460}
            scrim={kind === "agent" ? "dim" : "blur"}
            footer={footer}
        >
            {body}
        </InsetDialog>
    );
}
