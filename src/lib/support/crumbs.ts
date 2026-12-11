import { useEffect, useRef, useSyncExternalStore } from "react";

const crumbs = new Map<symbol, string>();
const listeners = new Set<() => void>();
let current: string | null = null;

function publish() {
    const labels = [...crumbs.values()];
    current = labels.length ? labels[labels.length - 1] : null;
    for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function usePageCrumb(label: string | null | undefined) {
    useEffect(() => {
        const text = label?.trim();
        if (!text) return;
        const key = Symbol();
        crumbs.set(key, text);
        publish();
        return () => {
            crumbs.delete(key);
            publish();
        };
    }, [label]);
}

export function useCurrentPageCrumb() {
    return useSyncExternalStore(
        subscribe,
        () => current,
        () => null,
    );
}

const backs = new Map<symbol, () => void>();
const backListeners = new Set<() => void>();
let currentBack: (() => void) | null = null;

function publishBack() {
    const handlers = [...backs.values()];
    currentBack = handlers.length ? handlers[handlers.length - 1] : null;
    for (const listener of backListeners) listener();
}

function subscribeBack(listener: () => void) {
    backListeners.add(listener);
    return () => {
        backListeners.delete(listener);
    };
}

export function usePageBack(onBack: (() => void) | null | undefined) {
    const ref = useRef(onBack);
    useEffect(() => {
        ref.current = onBack;
    });
    const active = !!onBack;
    useEffect(() => {
        if (!active) return;
        const key = Symbol();
        backs.set(key, () => ref.current?.());
        publishBack();
        return () => {
            backs.delete(key);
            publishBack();
        };
    }, [active]);
}

export function useCurrentPageBack() {
    return useSyncExternalStore(
        subscribeBack,
        () => currentBack,
        () => null,
    );
}

export interface TopBarItems {
    live: boolean;
    status: boolean;
    search: boolean;
}

const ALL_ITEMS: TopBarItems = { live: true, status: true, search: true };
const itemSets = new Map<symbol, Partial<TopBarItems>>();
const itemListeners = new Set<() => void>();
let currentItems: TopBarItems = ALL_ITEMS;

function publishItems() {
    const next = { ...ALL_ITEMS };
    for (const set of itemSets.values()) {
        if (set.live === false) next.live = false;
        if (set.status === false) next.status = false;
        if (set.search === false) next.search = false;
    }
    currentItems = next.live && next.status && next.search ? ALL_ITEMS : next;
    for (const listener of itemListeners) listener();
}

function subscribeItems(listener: () => void) {
    itemListeners.add(listener);
    return () => {
        itemListeners.delete(listener);
    };
}

export function useTopBarItems(items: Partial<TopBarItems> | null) {
    const live = items?.live;
    const status = items?.status;
    const search = items?.search;
    const active = !!items;
    useEffect(() => {
        if (!active) return;
        const key = Symbol();
        itemSets.set(key, { live, status, search });
        publishItems();
        return () => {
            itemSets.delete(key);
            publishItems();
        };
    }, [active, live, status, search]);
}

export function useCurrentTopBarItems() {
    return useSyncExternalStore(
        subscribeItems,
        () => currentItems,
        () => ALL_ITEMS,
    );
}
