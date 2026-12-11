import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const SlotContext = createContext<HTMLElement | null>(null);
const DescriptionContext = createContext<(text: string | null) => void>(() => {});

export function SettingsActionsProvider({ children }: { children: (slot: ReactNode, description: string | null) => ReactNode }) {
    const [slot, setSlot] = useState<HTMLDivElement | null>(null);
    const [description, setDescription] = useState<string | null>(null);
    return (
        <DescriptionContext.Provider value={setDescription}>
            <SlotContext.Provider value={slot}>
                {children(<div ref={setSlot} className="flex flex-wrap items-center gap-2 empty:hidden" />, description)}
            </SlotContext.Provider>
        </DescriptionContext.Provider>
    );
}

export function SettingsActions({ children }: { children: ReactNode }) {
    const slot = useContext(SlotContext);
    return slot ? createPortal(children, slot) : null;
}

export function SettingsDescription({ text }: { text: string }) {
    const set = useContext(DescriptionContext);
    useEffect(() => {
        set(text);
        return () => set(null);
    }, [set, text]);
    return null;
}
