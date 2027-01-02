import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@/lib/session";
import { SupportError, ticketPath } from "@/lib/support/api";
import type { MacroImage, UploadedImage } from "@/lib/support/types";
import { fetchBlob } from "@/components/support/ticket/attachments/files";

export const MAX_IMAGES = 10;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const IMAGE_ACCEPT = [...IMAGE_TYPES, ".png", ".jpg", ".jpeg", ".gif", ".webp"].join(",");

const IMAGE_NAME = /\.(png|jpe?g|gif|webp)$/i;

export type PendingStatus = "uploading" | "ready" | "failed";

export interface PendingImage {
    key: string;
    macroImageId: string | null;
    file: File;
    preview: string;
    status: PendingStatus;
    progress: number | null;
    uploaded: UploadedImage | null;
    error: unknown;
}

function looksLikeImage(file: File): boolean {
    if (file.type) return IMAGE_TYPES.includes(file.type);
    return IMAGE_NAME.test(file.name);
}

function shortName(file: File): string {
    const name = file.name || "That image";
    return name.length > 40 ? `${name.slice(0, 37)}...` : name;
}

export function imageProblem(file: File): string | null {
    if (!looksLikeImage(file)) return `${shortName(file)} isn't a PNG, JPEG, GIF or WebP image.`;
    if (file.size === 0) return `${shortName(file)} is empty.`;
    if (file.size > MAX_IMAGE_BYTES) return `${shortName(file)} is over 8 MB.`;
    return null;
}

export const macroImagePath = (macroId: string, imageId: string) => `/admin/support/macros/${macroId}/images/${imageId}`;

export async function fetchMacroImage(session: Session, macroId: string, image: MacroImage): Promise<File> {
    const blob = await fetchBlob(session, macroImagePath(macroId, image.id));
    return new File([blob], image.file_name, { type: image.content_type });
}

export function uploadImage<T = UploadedImage>(
    session: Session,
    path: string,
    file: File,
    onProgress: (fraction: number) => void,
    signal: AbortSignal,
): Promise<T> {
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("POST", `${session.env}/v1${path}`);
        request.withCredentials = true;
        if (session.bearer) request.setRequestHeader("Authorization", `Bearer ${session.bearer}`);
        if (session.actAs) request.setRequestHeader("x-polyplus-act-as", session.actAs);
        request.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
        };
        request.onload = () => {
            let body: unknown = null;
            try {
                body = request.responseText ? JSON.parse(request.responseText) : null;
            } catch {
                body = null;
            }
            if (request.status >= 200 && request.status < 300 && body && typeof body === "object") {
                resolve(body as T);
                return;
            }
            const errorBody = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
            if (request.status === 413 && !errorBody.error) errorBody.error = "too_big";
            reject(new SupportError(request.status, errorBody));
        };
        request.onerror = () => reject(new Error("The upload didn't go through. Check your connection and try again."));
        request.onabort = () => reject(new DOMException("Aborted", "AbortError"));
        signal.addEventListener("abort", () => request.abort(), { once: true });
        const form = new FormData();
        form.append("file", file, file.name || "image.png");
        request.send(form);
    });
}

let counter = 0;

export function usePendingImages(session: Session, ticketId: string) {
    const [images, setImages] = useState<PendingImage[]>([]);
    const [notice, setNotice] = useState<string | null>(null);
    const controllers = useRef(new Map<string, AbortController>());
    const visit = useRef(new AbortController());
    const imagesRef = useRef(images);
    imagesRef.current = images;

    const patch = useCallback((key: string, change: Partial<PendingImage>) => {
        setImages((current) => current.map((image) => (image.key === key ? { ...image, ...change } : image)));
    }, []);

    const start = useCallback(
        (key: string, file: File) => {
            controllers.current.get(key)?.abort();
            const controller = new AbortController();
            controllers.current.set(key, controller);
            patch(key, { status: "uploading", progress: null, uploaded: null, error: null });
            uploadImage(session, ticketPath(ticketId, "/images"), file, (progress) => patch(key, { progress }), controller.signal)
                .then((uploaded) => {
                    if (controller.signal.aborted) return;
                    patch(key, { status: "ready", progress: 1, uploaded });
                })
                .catch((error: unknown) => {
                    if (controller.signal.aborted) return;
                    patch(key, { status: "failed", progress: null, error });
                })
                .finally(() => {
                    if (controllers.current.get(key) === controller) controllers.current.delete(key);
                });
        },
        [session, ticketId, patch],
    );

    const add = useCallback(
        (files: Iterable<File>, macroImageIds?: ReadonlyMap<File, string>, lost: string[] = []) => {
            const list = Array.from(files);
            if (list.length === 0 && lost.length === 0) return;
            const problems = [...lost];
            const room = MAX_IMAGES - imagesRef.current.length;
            const accepted: File[] = [];
            for (const file of list) {
                const problem = imageProblem(file);
                if (problem) problems.push(problem);
                else accepted.push(file);
            }
            if (accepted.length > room) {
                problems.push(
                    room > 0
                        ? `A message can have up to ${MAX_IMAGES} images, so only the first ${room} ${room === 1 ? "was" : "were"} added.`
                        : `A message can have up to ${MAX_IMAGES} images.`,
                );
            }
            const added = accepted.slice(0, Math.max(0, room)).map<PendingImage>((file) => ({
                key: `image-${(counter += 1)}`,
                macroImageId: macroImageIds?.get(file) ?? null,
                file,
                preview: URL.createObjectURL(file),
                status: "uploading",
                progress: null,
                uploaded: null,
                error: null,
            }));
            setNotice(problems.length > 0 ? problems.join(" ") : null);
            if (added.length === 0) return;
            setImages((current) => [...current, ...added]);
            for (const image of added) start(image.key, image.file);
        },
        [start],
    );

    const addMacro = useCallback(
        async (macroId: string, macroImages: MacroImage[]) => {
            const signal = visit.current.signal;
            const attached = new Set(imagesRef.current.map((image) => image.macroImageId));
            const missing = macroImages.filter((image) => !attached.has(image.id));
            const fetched = await Promise.allSettled(missing.map((image) => fetchMacroImage(session, macroId, image)));
            if (signal.aborted) return;
            const ids = new Map<File, string>();
            const lost: string[] = [];
            fetched.forEach((result, index) => {
                if (result.status === "fulfilled") ids.set(result.value, missing[index].id);
                else lost.push(`The macro's image ${missing[index].file_name} couldn't be loaded, so it isn't attached.`);
            });
            add(ids.keys(), ids, lost);
        },
        [session, add],
    );

    const uploadMacro = useCallback(
        async (macroId: string, macroImages: MacroImage[]): Promise<string[]> => {
            const signal = visit.current.signal;
            const uploaded = await Promise.all(
                macroImages.map(async (image) => {
                    const file = await fetchMacroImage(session, macroId, image).catch(() => {
                        throw new Error(`The macro's image ${image.file_name} couldn't be loaded, so nothing was sent.`);
                    });
                    signal.throwIfAborted();
                    return uploadImage(session, ticketPath(ticketId, "/images"), file, () => {}, signal);
                }),
            );
            signal.throwIfAborted();
            return uploaded.map((image) => image.id);
        },
        [session, ticketId],
    );

    const dropOtherMacros = useCallback((macroImages: MacroImage[]) => {
        setImages((current) =>
            current.filter((image) => {
                if (!image.macroImageId || macroImages.some((kept) => kept.id === image.macroImageId)) return true;
                controllers.current.get(image.key)?.abort();
                controllers.current.delete(image.key);
                URL.revokeObjectURL(image.preview);
                return false;
            }),
        );
    }, []);

    const remove = useCallback((key: string) => {
        controllers.current.get(key)?.abort();
        controllers.current.delete(key);
        setImages((current) => {
            const gone = current.find((image) => image.key === key);
            if (gone) URL.revokeObjectURL(gone.preview);
            return current.filter((image) => image.key !== key);
        });
        setNotice(null);
    }, []);

    const retry = useCallback(
        (key: string) => {
            const image = imagesRef.current.find((item) => item.key === key);
            if (image) start(key, image.file);
        },
        [start],
    );

    const reuploadAll = useCallback(() => {
        for (const image of imagesRef.current) start(image.key, image.file);
    }, [start]);

    const clear = useCallback((ids?: string[]) => {
        setImages((current) => {
            const keep = ids ? current.filter((image) => !image.uploaded || !ids.includes(image.uploaded.id)) : [];
            for (const image of current) {
                if (keep.includes(image)) continue;
                controllers.current.get(image.key)?.abort();
                controllers.current.delete(image.key);
                URL.revokeObjectURL(image.preview);
            }
            return keep;
        });
        setNotice(null);
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        visit.current = controller;
        clear();
        return () => controller.abort();
    }, [ticketId, clear]);

    useEffect(
        () => () => {
            for (const controller of controllers.current.values()) controller.abort();
            for (const image of imagesRef.current) URL.revokeObjectURL(image.preview);
        },
        [],
    );

    const uploading = images.some((image) => image.status === "uploading");
    const failed = images.some((image) => image.status === "failed");
    const ids = images.flatMap((image) => (image.status === "ready" && image.uploaded ? [image.uploaded.id] : []));

    return { images, ids, uploading, failed, notice, setNotice, add, addMacro, uploadMacro, dropOtherMacros, remove, retry, reuploadAll, clear };
}

export function imageFiles(list: FileList | DataTransferItemList | null | undefined): File[] {
    if (!list) return [];
    const files: File[] = [];
    for (const item of Array.from(list as ArrayLike<File | DataTransferItem>)) {
        if (item instanceof File) files.push(item);
        else if (item.kind === "file") {
            const file = item.getAsFile();
            if (file) files.push(file);
        }
    }
    return files;
}
