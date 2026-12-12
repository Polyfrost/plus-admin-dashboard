import { useEffect, useSyncExternalStore } from "react";
import { Plus } from "lucide-react";
import { useSupportAccess } from "@/lib/support/access";
import { Button } from "@/components/ui/button";

const store = { requests: 0, headers: 0 };
const listeners = new Set<() => void>();

function emit() {
    for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function useNewProjectRequests(): number {
    return useSyncExternalStore(subscribe, () => store.requests);
}

export function useHeaderButtonShown(): boolean {
    return useSyncExternalStore(subscribe, () => store.headers > 0);
}

export function NewProjectButton() {
    const access = useSupportAccess();
    const shown = access.rules;

    useEffect(() => {
        if (!shown) return;
        store.headers += 1;
        emit();
        return () => {
            store.headers -= 1;
            emit();
        };
    }, [shown]);

    if (!shown) return null;
    return (
        <Button
            onClick={() => {
                store.requests += 1;
                emit();
            }}
        >
            <Plus />
            New project
        </Button>
    );
}
