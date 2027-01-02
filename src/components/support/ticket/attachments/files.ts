import { apiFetch, type Session } from "@/lib/session";
import { SupportError, errorText } from "@/lib/support/api";
import type { StaffAttachment } from "@/lib/support/types";

export const contentPath = (id: string) => `/admin/support/attachments/${id}/content`;

export async function fetchBlob(session: Session, path: string): Promise<Blob> {
    const response = await apiFetch(session, `/v1${path}`);
    if (!response.ok) {
        let body: Record<string, unknown> = {};
        try {
            body = await response.json();
        } catch {
            body = {};
        }
        throw new SupportError(response.status, body);
    }
    return response.blob();
}

export function fileErrorText(error: unknown): string {
    if (error instanceof SupportError) {
        if (error.status === 410 || error.code === "gone") return "This file is no longer on Discord";
        if (error.code === "bot_offline") return "Discord is unreachable right now. Try again in a minute.";
        if (error.code === "not_ready") return "This file is still being copied from Discord. Try again in a moment.";
        if (error.status === 503) return "The file can't be read right now. Try again.";
    }
    return errorText(error);
}

const TEXT_EXTENSIONS = /\.(log|txt|json|json5|toml|yml|yaml|cfg|conf|properties|ini|csv|md|xml)$/i;
const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|webp)$/i;

const VIDEO_EXTENSIONS = /\.(mp4|mov|webm)$/i;

export const UNCHECKED_FILE = "Sent by a player and not checked. Only open it if you know what it is.";

export function isVideo(file: StaffAttachment): boolean {
    return !file.download_only && (file.content_type.startsWith("video/") || VIDEO_EXTENSIONS.test(file.file_name));
}

export function isImage(file: StaffAttachment): boolean {
    return !file.download_only && !isVideo(file) && (file.content_type.startsWith("image/") || IMAGE_EXTENSIONS.test(file.file_name));
}

export function isDownloadOnly(file: StaffAttachment): boolean {
    return !isImage(file) && !isVideo(file) && !isText(file);
}

export function isText(file: StaffAttachment): boolean {
    if (file.download_only || isImage(file) || isVideo(file)) return false;
    return (
        file.kind === "log" ||
        file.kind === "crash_report" ||
        file.content_type.startsWith("text/") ||
        file.content_type === "application/json" ||
        TEXT_EXTENSIONS.test(file.file_name)
    );
}

export function goneText(file: StaffAttachment): string {
    return file.storage === "discord_ref" ? "This file is no longer on Discord" : "This file didn't come through";
}

export async function downloadFile(session: Session, file: StaffAttachment): Promise<void> {
    saveBlob(await fetchBlob(session, contentPath(file.id)), file.file_name);
}

export function saveBlob(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Some browsers read the blob only once a save dialog is answered.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
