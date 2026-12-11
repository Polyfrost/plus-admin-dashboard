import { createContext, useContext } from "react";
import type { SupportAccess } from "@/lib/support/access";
import type { TicketDetail, TicketEvent } from "@/lib/support/types";

export type ComposerMode = "reply" | "note" | "whisper";

export type ResolveIntent = "resolve" | "close" | "send_and_resolve";

export interface TicketContextValue {
    ticket: TicketDetail;
    access: SupportAccess;
    mine: boolean;
    takenFromMe: TicketEvent | null;
    removed: boolean;
    refresh: () => Promise<unknown>;
    composer: {
        mode: ComposerMode;
        setMode: (mode: ComposerMode) => void;
        text: string;
        setText: (text: string) => void;
        sending: boolean;
        setSending: (sending: boolean) => void;
        focus: () => void;
        registerFocus: (focus: () => void) => void;
    };
    selection: {
        active: boolean;
        ids: ReadonlySet<number>;
        start: () => void;
        toggle: (id: number) => void;
        cancel: () => void;
    };
    resolve: {
        intent: ResolveIntent | null;
        open: (intent: ResolveIntent) => void;
        close: () => void;
    };
    claim: () => void;
    sidebar: {
        open: boolean;
        setOpen: (open: boolean) => void;
    };
    stream?: {
        lostAt: number | null;
        retry: () => void;
    };
}

export const TicketContext = createContext<TicketContextValue | null>(null);

export function useTicket(): TicketContextValue {
    const value = useContext(TicketContext);
    if (!value) throw new Error("useTicket needs TicketContext");
    return value;
}
