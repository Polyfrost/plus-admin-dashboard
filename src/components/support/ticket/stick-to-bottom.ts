import { useLayoutEffect, useRef } from "react";

const NEAR = 120;

/** Keeps a scroll box at its end while it or its first child resizes, until the viewer scrolls up. */
export function useStickToBottom(mounted: boolean) {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const box = ref.current;
        if (!mounted || !box) return;
        let stuck = true;
        let top = box.scrollTop;
        const onScroll = () => {
            // Content can grow before the event of our own scroll arrives, so only moving up counts as leaving the end.
            if (box.scrollHeight - box.scrollTop - box.clientHeight < NEAR) stuck = true;
            else if (box.scrollTop < top) stuck = false;
            top = box.scrollTop;
        };
        const observer = new ResizeObserver(() => {
            if (stuck) box.scrollTop = box.scrollHeight;
        });
        box.addEventListener("scroll", onScroll, { passive: true });
        observer.observe(box);
        if (box.firstElementChild) observer.observe(box.firstElementChild);
        return () => {
            box.removeEventListener("scroll", onScroll);
            observer.disconnect();
        };
    }, [mounted]);
    return ref;
}
