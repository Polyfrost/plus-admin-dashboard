// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { apiFetch } from "@/lib/session";
import { MacroImages } from "./MacroImages";

vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "https://backend.test" }), apiFetch: vi.fn() }));

const uploads: UploadRequest[] = [];

class UploadRequest {
    upload = {};
    status = 0;
    responseText = "";
    url = "";
    name = "";
    onload = () => {};
    open(_: string, url: string) {
        this.url = url;
    }
    setRequestHeader() {}
    abort() {}
    send(form: FormData) {
        this.name = (form.get("file") as File).name;
        uploads.push(this);
    }
    answer(status: number, body: object) {
        this.status = status;
        this.responseText = JSON.stringify(body);
        this.onload();
    }
}

beforeEach(() => {
    uploads.length = 0;
    vi.stubGlobal("XMLHttpRequest", UploadRequest);
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

test("a macro's images upload one by one in the order they were picked, and a refusal is shown", async () => {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <MacroImages macroId="m1" saved={[]} waiting={[]} onWaiting={vi.fn()} editable />
        </QueryClientProvider>,
    );
    const files = ["first.png", "second.png"].map((name) => new File(["x"], name, { type: "image/png" }));
    fireEvent.change(screen.getByLabelText("Add images", { selector: "input" }), { target: { files } });
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(uploads[0]).toMatchObject({ url: "https://backend.test/v1/admin/support/macros/m1/images", name: "first.png" });
    uploads[0]!.answer(201, { id: "i1" });
    await waitFor(() => expect(uploads).toHaveLength(2));
    expect(uploads[1]!.name).toBe("second.png");
    uploads[1]!.answer(422, { error: "images_too_big", message: "A macro's images can be at most 24 MB together" });
    await screen.findByText("second.png wasn't added: A macro's images can be at most 24 MB together");
});

test("saved images load although the app's queries are off by default", async () => {
    vi.mocked(apiFetch).mockResolvedValue(new Response("x"));
    URL.createObjectURL = () => "blob:saved";
    URL.revokeObjectURL = () => {};
    const saved = [{ id: "i1", file_name: "steps.png", content_type: "image/png", size_bytes: 1 }];
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}>
            <MacroImages macroId="m1" saved={saved} waiting={[]} onWaiting={vi.fn()} editable />
        </QueryClientProvider>,
    );
    expect((await screen.findByAltText("steps.png")).getAttribute("src")).toBe("blob:saved");
});
