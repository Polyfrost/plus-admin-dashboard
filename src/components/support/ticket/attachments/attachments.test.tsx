// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { StaffAttachment } from "@/lib/support/types";
import { AttachmentCard } from "./AttachmentCard";
import { ImagePreview, canPreview } from "./ImagePreview";
import { isDownloadOnly, isImage, isText } from "./files";

const request = vi.hoisted(() => vi.fn(async (..._: unknown[]) => new Response("x")));
vi.mock("@/lib/session", () => ({ useSession: () => ({ env: "test" }), apiFetch: request }));

beforeEach(() => {
    URL.createObjectURL = () => "blob:file";
    URL.revokeObjectURL = () => undefined;
});
afterEach(() => {
    cleanup();
    request.mockClear();
});

const file = (fields: Partial<StaffAttachment>) =>
    ({ id: "f1", kind: "file", storage: "stored", file_name: "a.txt", content_type: "text/plain", size_bytes: 10, ready: true, gone_at: null, ...fields }) as StaffAttachment;

const show = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);

test.each([
    ["clip.mp4", "video/mp4"],
    ["clip.mov", "video/quicktime"],
    ["clip.webm", "application/octet-stream"],
])("%s plays in a video player, loaded on click", async (file_name, content_type) => {
    const video = file({ kind: "screenshot", file_name, content_type });
    expect(canPreview(video)).toBe(true);
    show(<ImagePreview file={video} onOpen={vi.fn()} />);
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: `Play ${file_name}` }));
    const player = await screen.findByLabelText(`Video: ${file_name}`);
    expect(player.tagName).toBe("VIDEO");
    fireEvent.error(player);
    expect(screen.getByText(/can't play the video/)).toBeTruthy();
});

test.each([
    { file_name: "mod.jar", content_type: "application/octet-stream" },
    { file_name: "world.zip", content_type: "application/zip" },
    { file_name: "p.sparkprofile", content_type: "text/plain", download_only: true },
    { file_name: "shot.png", content_type: "image/png", kind: "screenshot" as const, download_only: true },
])("$file_name is a warned download with no preview", (fields) => {
    const unknown = file(fields);
    expect([canPreview(unknown), isImage(unknown), isText(unknown), isDownloadOnly(unknown)]).toEqual([false, false, false, true]);
    const onOpen = vi.fn();
    show(<AttachmentCard file={unknown} onOpen={onOpen} />);
    expect(screen.getByText(/Sent by a player and not checked/)).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: `Download ${unknown.file_name}` })).toBeTruthy();
});
