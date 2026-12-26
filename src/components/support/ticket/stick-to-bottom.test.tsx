// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useStickToBottom } from "./stick-to-bottom";

let resize: () => void;
let height: number;
let view: number;

function Box() {
    const ref = useStickToBottom(true);
    return (
        <div ref={ref} data-testid="box">
            <div />
        </div>
    );
}

function setup(): HTMLElement {
    const box = render(<Box />).getByTestId("box");
    Object.defineProperty(box, "scrollHeight", { get: () => height });
    Object.defineProperty(box, "clientHeight", { get: () => view });
    let top = 0;
    Object.defineProperty(box, "scrollTop", { get: () => top, set: (value: number) => (top = Math.min(value, height - view)) });
    resize();
    return box;
}

const scroll = (box: HTMLElement, top?: number) => {
    if (top !== undefined) box.scrollTop = top;
    box.dispatchEvent(new Event("scroll"));
};

beforeEach(() => {
    height = 1000;
    view = 400;
    vi.stubGlobal(
        "ResizeObserver",
        class {
            constructor(callback: () => void) {
                resize = callback;
            }
            observe() {}
            disconnect() {}
        },
    );
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

test("follows the end when the content grows or the box shrinks", () => {
    const box = setup();
    expect(box.scrollTop).toBe(600);
    height = 1300;
    resize();
    expect(box.scrollTop).toBe(900);
    view = 200;
    resize();
    expect(box.scrollTop).toBe(1100);
});

test("still follows when content grows before the scroll event arrives", () => {
    const box = setup();
    height = 1300;
    scroll(box);
    resize();
    expect(box.scrollTop).toBe(900);
});

test("leaves someone who scrolled up alone until they return to the end", () => {
    const box = setup();
    scroll(box);
    scroll(box, 200);
    height = 1300;
    resize();
    expect(box.scrollTop).toBe(200);
    scroll(box, 900);
    height = 1500;
    resize();
    expect(box.scrollTop).toBe(1100);
});
