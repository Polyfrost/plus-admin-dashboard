import type { ReactNode } from "react";
import { ImageDown, Minus, Plus, Rotate3d, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** The part of a renderer camera the controls move. */
export interface Orbit {
    yaw: number;
    pitch: number;
    distance: number;
}

/** Degrees per second while auto-rotate is on. */
export const SPIN_SPEED = 30;
/** One zoom step (button or key); below 1 moves closer. */
export const ZOOM_STEP = 0.85;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const ORBIT_HELP = "3D preview. Drag or use the arrow keys to turn it; scroll, pinch or press plus and minus to zoom; 0 resets the view.";

/**
 * Drag to orbit (yaw and pitch), two-finger pinch or wheel to zoom, and arrow
 * keys, +/- and 0 when the element has focus. `camera` is read on every event,
 * so it can return a renderer's live camera object. Returns a cleanup.
 */
export function attachOrbit(
    element: HTMLElement,
    camera: () => Orbit | null,
    { minDistance, maxDistance, reset }: { minDistance: number; maxDistance: number; reset: () => void },
): () => void {
    const points = new Map<number, { x: number; y: number }>();
    const zoom = (factor: number) => {
        const view = camera();
        if (view) view.distance = clamp(view.distance * factor, minDistance, maxDistance);
    };
    const orbit = (dx: number, dy: number) => {
        const view = camera();
        if (!view) return;
        view.yaw = ((view.yaw + dx + 540) % 360) - 180;
        view.pitch = clamp(view.pitch + dy, -85, 85);
    };
    const spread = () => {
        const [a, b] = [...points.values()];
        return Math.hypot(a.x - b.x, a.y - b.y);
    };

    const down = (event: PointerEvent) => {
        points.set(event.pointerId, { x: event.clientX, y: event.clientY });
        element.setPointerCapture?.(event.pointerId);
    };
    const move = (event: PointerEvent) => {
        const last = points.get(event.pointerId);
        if (!last) return;
        if (points.size === 2) {
            const before = spread();
            points.set(event.pointerId, { x: event.clientX, y: event.clientY });
            const after = spread();
            if (before && after) zoom(before / after);
            return;
        }
        orbit((event.clientX - last.x) * 0.6, -(event.clientY - last.y) * 0.4);
        points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    };
    const up = (event: PointerEvent) => points.delete(event.pointerId);
    // Not passive, so a scroll over the preview zooms instead of moving the page.
    const wheel = (event: WheelEvent) => {
        event.preventDefault();
        zoom(Math.exp(clamp(event.deltaY, -100, 100) * 0.0015));
    };
    const key = (event: KeyboardEvent) => {
        const actions: Record<string, () => void> = {
            ArrowLeft: () => orbit(-10, 0),
            ArrowRight: () => orbit(10, 0),
            ArrowUp: () => orbit(0, 6),
            ArrowDown: () => orbit(0, -6),
            "+": () => zoom(ZOOM_STEP),
            "=": () => zoom(ZOOM_STEP),
            "-": () => zoom(1 / ZOOM_STEP),
            "0": reset,
        };
        const action = actions[event.key];
        if (!action) return;
        event.preventDefault();
        action();
    };

    element.addEventListener("pointerdown", down);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", up);
    element.addEventListener("pointercancel", up);
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("keydown", key);
    element.addEventListener("dblclick", reset);
    return () => {
        element.removeEventListener("pointerdown", down);
        element.removeEventListener("pointermove", move);
        element.removeEventListener("pointerup", up);
        element.removeEventListener("pointercancel", up);
        element.removeEventListener("wheel", wheel);
        element.removeEventListener("keydown", key);
        element.removeEventListener("dblclick", reset);
    };
}

/** Canvas classes shared by every 3D preview: focusable, grabbable, themed. */
export const canvasClass =
    "cursor-grab touch-none rounded-xl border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing";

/** The small pickers under a preview. */
export const inlineSelect = "h-6 w-auto min-w-24 px-1.5 text-xs text-foreground";

/** Auto-rotate, zoom, reset and arm width; `children` go after them. */
export function ViewToolbar({
    spin,
    onSpin,
    onZoom,
    onReset,
    slim,
    onSlim,
    children,
}: {
    spin: boolean;
    onSpin: (spin: boolean) => void;
    onZoom: (factor: number) => void;
    onReset: () => void;
    slim?: boolean;
    onSlim?: (slim: boolean) => void;
    children?: ReactNode;
}) {
    return (
        <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground" role="toolbar" aria-label="Preview controls">
            <IconToggle label="Auto-rotate" pressed={spin} onPressedChange={onSpin}>
                <Rotate3d />
            </IconToggle>
            <IconButton label="Zoom in" onClick={() => onZoom(ZOOM_STEP)}>
                <Plus />
            </IconButton>
            <IconButton label="Zoom out" onClick={() => onZoom(1 / ZOOM_STEP)}>
                <Minus />
            </IconButton>
            <IconButton label="Reset the view" onClick={onReset}>
                <RotateCcw />
            </IconButton>
            {onSlim && (
                <ToggleGroup
                    type="single"
                    size="sm"
                    variant="outline"
                    value={slim ? "slim" : "wide"}
                    onValueChange={(value) => value && onSlim(value === "slim")}
                    aria-label="Arm width"
                >
                    <ToggleGroupItem value="wide">Wide</ToggleGroupItem>
                    <ToggleGroupItem value="slim">Slim</ToggleGroupItem>
                </ToggleGroup>
            )}
            {children}
        </div>
    );
}

export function ToolbarDivider() {
    return <span className="mx-1 h-4 w-px bg-border" aria-hidden />;
}

export function IconButton({ label, children, ...props }: { label: string; children: ReactNode } & React.ComponentProps<typeof Button>) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={label} {...props}>
                    {children}
                </Button>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
        </Tooltip>
    );
}

export function IconToggle({ label, children, ...props }: { label: string; children: ReactNode } & React.ComponentProps<typeof Toggle>) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Toggle size="sm" aria-label={label} {...props}>
                    {children}
                </Toggle>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
        </Tooltip>
    );
}

/** Captures the current frame as the cover; the copy elsewhere refers to it by this name. */
export function SaveCoverButton({ onClick }: { onClick: () => void }) {
    return (
        <Button type="button" variant="outline" size="sm" onClick={onClick} className="ml-auto">
            <ImageDown />
            Save as cover
        </Button>
    );
}
