// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { StaffAttachment, TicketDetail } from "@/lib/support/types";
import { AttachmentViewer } from "./AttachmentViewer";

const lines = Array.from({ length: 100_000 }, (_, index) => `[12:00:00] [main/INFO]: tick ${index + 1}`);
lines[1] = "[12:00:00] [main/WARN]: careful";
lines[89_999] = "[12:00:00] [main/ERROR]: broken";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "test" }), apiFetch: request }));
vi.mock("@/components/support/ticket/context", () => ({ useTicket: () => ({ composer: {} }) }));

// jsdom's Blob can't be read except through a FileReader.
const bytesOf = (blob: Blob) =>
    new Promise<ArrayBuffer>((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result as ArrayBuffer);
        reader.readAsArrayBuffer(blob);
    });
Blob.prototype.text ??= async function (this: Blob) {
    return new TextDecoder().decode(await bytesOf(this));
};

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class {
        observe() {}
        disconnect() {}
        unobserve() {}
    });
    request.mockImplementation(async (_session: unknown, path: string) =>
        path.includes("/notes")
            ? Response.json({ notes: [{ line: 90_000, reason: "The first real error." }], partial: true, created_at: "2026-12-31T00:00:00Z" })
            : new Response(lines.join("\n")),
    );
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    request.mockReset();
});

const file = { id: "f1", message_id: 1, kind: "log", storage: "stored", file_name: "latest.log", content_type: "text/plain", size_bytes: 10, ready: true, gone_at: null, created_at: "2026-12-31T00:00:00Z" } as unknown as StaffAttachment;
const ticket = { id: "t1", attachments: [file], messages: [], can_note: false, view: "full" } as unknown as TicketDetail;
const line = (number: number) => document.querySelector(`[data-line="${number - 1}"]`);

test("a long log draws only the lines in view, coloured by level, and AI notes jump to a line", async () => {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <AttachmentViewer ticket={ticket} openId="f1" onOpenChange={vi.fn()} />
        </QueryClientProvider>,
    );
    await waitFor(() => expect(line(1)).toBeTruthy());
    expect(document.querySelectorAll("[data-line]").length).toBeLessThan(200);
    expect(line(1)!.querySelector("span")!.className).toContain("sky");
    expect(line(2)!.querySelector("span")!.className).toContain("amber");
    expect(request.mock.calls.some(([, path]) => String(path).includes("/notes"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "AI notes" }));
    fireEvent.click(await screen.findByRole("button", { name: /The first real error/ }));
    fireEvent.scroll(line(1)!.closest(".overflow-auto")!);
    await waitFor(() => expect(line(90_000)).toBeTruthy());
    expect(line(90_000)!.getAttribute("title")).toBe("The first real error.");
    expect(line(90_000)!.querySelector("span")!.className).toContain("destructive");
    expect(line(1)).toBeNull();
});

test("staff can say what the AI notes should look for", async () => {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <AttachmentViewer ticket={ticket} openId="f1" onOpenChange={vi.fn()} />
        </QueryClientProvider>,
    );
    fireEvent.change(await screen.findByLabelText("What should the AI look for?"), { target: { value: " slow start " } });
    fireEvent.click(screen.getByRole("button", { name: "AI notes" }));
    await screen.findByText(/AI notes on “slow start”/);
    const bodies = () => request.mock.calls.filter(([, path]) => String(path).includes("/notes")).map(([, , init]) => init.body);
    expect(bodies()).toEqual([JSON.stringify({ focus: "slow start" })]);

    fireEvent.change(screen.getByLabelText("What should the AI look for?"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "AI notes" }));
    await waitFor(() => expect(bodies()).toHaveLength(2));
    expect(bodies()[1]).toBeUndefined();
});

test("the viewer keeps the width it was dragged to", async () => {
    const show = () =>
        render(
            <QueryClientProvider client={new QueryClient()}>
                <AttachmentViewer ticket={ticket} openId="f1" onOpenChange={vi.fn()} />
            </QueryClientProvider>,
        );
    const width = () => screen.getByRole("dialog").style.getPropertyValue("--viewer-width");
    show();
    const handle = screen.getByRole("separator");
    fireEvent(handle, new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    fireEvent(handle, new MouseEvent("pointermove", { bubbles: true, clientX: window.innerWidth - 900 }));
    fireEvent(handle, new MouseEvent("pointerup", { bubbles: true }));
    expect(width()).toBe("900px");
    cleanup();
    show();
    expect(width()).toBe("900px");
    fireEvent.doubleClick(screen.getByRole("separator"));
    expect(width()).toBe("");
    expect(localStorage.getItem("support.viewerWidth")).toBeNull();
});

const picture = { ...file, kind: "other", file_name: "screen.png", content_type: "image/png" } as unknown as StaffAttachment;
test.each([
    ["text", file, () => waitFor(() => expect(line(1)).toBeTruthy())],
    ["image", picture, () => screen.findByRole("img", { name: "screen.png" })],
])("a %s file on screen downloads its original bytes straight from the click", async (_kind, shown, ready) => {
    const original = new Uint8Array([0xff, 0xfe, 0x61, 0x00, 0x0a, 0x00]);
    request.mockImplementation(async () => new Response(original));
    const saved: string[] = [];
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        saved.push(this.download);
    });
    const blobs: Blob[] = [];
    URL.createObjectURL = (blob) => `blob:${blobs.push(blob as Blob)}`;
    URL.revokeObjectURL = () => undefined;
    render(
        <QueryClientProvider client={new QueryClient()}>
            <AttachmentViewer ticket={{ ...ticket, attachments: [shown] }} openId="f1" onOpenChange={vi.fn()} />
        </QueryClientProvider>,
    );
    await ready();
    const loads = request.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(saved).toEqual([shown.file_name]);
    expect(request).toHaveBeenCalledTimes(loads);
    expect([...new Uint8Array(await bytesOf(blobs.at(-1)!))]).toEqual([...original]);
    clicked.mockRestore();
});
