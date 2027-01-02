// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TicketContext, type ComposerMode, type TicketContextValue } from "./context";
import { Composer } from "./Composer";

configure({ asyncUtilTimeout: 4000 });

const image = { id: "i1", file_name: "steps.png", content_type: "image/png", size_bytes: 1 };
const macro = { id: "m1", name: "Disable mods", body: "Hi", category: null, actions: {}, triage: false, stale: false, images: [image] };
const suggestion = { rule_id: "r1", rule_name: "Rule", macro_id: "m1", macro_name: "Disable mods", content: "Hi", images: [image] };

const server = vi.hoisted(() => ({ imageStatus: 200, posted: [] as unknown[] }));

vi.mock("@/lib/session", async (original) => {
    const session = { env: "https://backend.test" };
    return {
        ...(await original<object>()),
        useSession: () => session,
        apiFetch: async (_: unknown, path: string, init?: RequestInit) => {
            if (init?.method === "POST" && path.endsWith("/messages")) {
                server.posted.push(JSON.parse(String(init.body)));
                return Response.json({});
            }
            if (path.endsWith("/suggestions")) return Response.json([suggestion]);
            if (path.endsWith("/images/i1")) return new Response("x", { status: server.imageStatus });
            if (path.includes("/render")) return Response.json({ content: "Hi" });
            return Response.json([macro]);
        },
    };
});

vi.mock("@/lib/support/events", async (original) => ({ ...(await original<object>()), useStreamEvent: () => {} }));

class UploadRequest {
    upload = {};
    status = 201;
    responseText = JSON.stringify({ ...image, id: "uploaded" });
    onload = () => {};
    open() {}
    setRequestHeader() {}
    abort() {}
    send() {
        queueMicrotask(() => this.onload());
    }
}

beforeEach(() => {
    vi.stubGlobal("XMLHttpRequest", UploadRequest);
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    URL.createObjectURL = () => "blob:preview";
    URL.revokeObjectURL = () => {};
    server.imageStatus = 200;
    server.posted = [];
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

function Ticket() {
    const [text, setText] = useState("");
    const [mode, setMode] = useState<ComposerMode>("reply");
    const value = {
        ticket: { id: "t1", status: "open", ownership: "claimed", can_manage: true, can_note: true, category: null, events: [], messages: [] },
        access: { manage: true, view: true },
        mine: true,
        takenFromMe: null,
        removed: false,
        refresh: async () => {},
        composer: { text, setText, mode, setMode, sending: false, setSending() {}, focus() {}, registerFocus() {} },
        resolve: { intent: null, open() {}, close() {} },
    } as unknown as TicketContextValue;
    return (
        <TicketContext.Provider value={value}>
            <Composer />
        </TicketContext.Provider>
    );
}

function show() {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <Ticket />
        </QueryClientProvider>,
    );
}

async function suggestionButton(name: string) {
    const use = await screen.findByRole("button", { name: "Use" });
    return within(use.parentElement!).getByRole("button", { name });
}

test("a suggestion sent in one click carries its macro's images", async () => {
    show();
    fireEvent.click(await suggestionButton("Send"));
    await waitFor(() => expect(server.posted).toHaveLength(1));
    expect(server.posted[0]).toMatchObject({ content: "Hi", macro_id: "m1", image_ids: ["uploaded"] });
});

test("a suggestion isn't sent without its images", async () => {
    server.imageStatus = 410;
    show();
    fireEvent.click(await suggestionButton("Send"));
    await screen.findByText(/steps\.png couldn't be loaded, so nothing was sent/);
    expect(server.posted).toEqual([]);
});

test("using a suggestion or picking a macro attaches its images", async () => {
    show();
    fireEvent.click(await suggestionButton("Use"));
    await screen.findByRole("button", { name: "Remove steps.png" });
    fireEvent.click(screen.getByRole("button", { name: "Remove steps.png" }));
    const box = screen.getByRole("textbox", { name: "Reply" });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "/dis" } });
    fireEvent.mouseDown(await screen.findByRole("option", { name: /Disable mods.*1 image/ }));
    await screen.findByRole("button", { name: "Remove steps.png" });
});
