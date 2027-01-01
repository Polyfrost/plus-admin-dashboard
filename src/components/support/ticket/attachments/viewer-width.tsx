import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

const KEY = "support.viewerWidth";
const MIN = 360;
const STEP = 40;

function readWidth(): number | null {
    try {
        const width = Number(localStorage.getItem(KEY));
        return Number.isFinite(width) && width >= MIN ? width : null;
    } catch {
        return null;
    }
}

function storeWidth(width: number | null) {
    try {
        if (width === null) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, String(width));
    } catch {}
}

const fit = (width: number) => Math.round(Math.max(MIN, Math.min(width, window.innerWidth - 32)));

export function useViewerWidth() {
    const [width, setWidth] = useState(readWidth);
    return {
        className:
            width === null
                ? "data-[side=right]:sm:max-w-[460px] data-[side=right]:lg:max-w-[760px]"
                : "data-[side=right]:sm:max-w-[min(var(--viewer-width),calc(100vw-2rem))]",
        style: width === null ? undefined : ({ "--viewer-width": `${width}px` } as CSSProperties),
        width,
        setWidth,
    };
}

export function ResizeHandle({ width, setWidth }: { width: number | null; setWidth: (width: number | null) => void }) {
    const [dragging, setDragging] = useState(false);
    const [current, setCurrent] = useState(MIN);
    const handle = useRef<HTMLDivElement>(null);
    const shown = (handle: HTMLElement) => handle.parentElement?.getBoundingClientRect().width ?? MIN;
    useLayoutEffect(() => {
        if (handle.current) setCurrent(Math.round(shown(handle.current)));
    }, [width]);
    const save = (next: number | null) => {
        setWidth(next);
        storeWidth(next);
    };
    const end = (event: PointerEvent<HTMLDivElement>) => {
        if (!dragging) return;
        setDragging(false);
        event.currentTarget.releasePointerCapture?.(event.pointerId);
        storeWidth(width);
    };
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const by = event.key === "ArrowLeft" ? STEP : event.key === "ArrowRight" ? -STEP : 0;
        if (!by) return;
        event.preventDefault();
        save(fit(shown(event.currentTarget) + by));
    };
    return (
        <div
            ref={handle}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize the file viewer"
            aria-valuenow={width ?? current}
            aria-valuemin={MIN}
            tabIndex={0}
            title="Drag to resize. Double-click to reset."
            data-dragging={dragging || undefined}
            className="absolute inset-y-0 left-0 z-10 hidden w-2 -translate-x-1/2 cursor-ew-resize touch-none outline-none select-none after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 hover:after:bg-primary/60 focus-visible:after:bg-primary data-dragging:after:bg-primary sm:block"
            onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.setPointerCapture?.(event.pointerId);
                setDragging(true);
            }}
            onPointerMove={(event) => dragging && setWidth(fit(window.innerWidth - event.clientX))}
            onPointerUp={end}
            onPointerCancel={end}
            onDoubleClick={() => save(null)}
            onKeyDown={onKeyDown}
        />
    );
}
