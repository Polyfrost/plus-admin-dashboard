import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { useSession, type Session } from "@/lib/session";
import { errorText, isSupportError, supportKey, supportRequest, useSupportMutation } from "@/lib/support/api";
import type { MacroImage } from "@/lib/support/types";
import { Spinner } from "@/components/support/shared";
import { fetchBlob } from "@/components/support/ticket/attachments/files";
import { IMAGE_ACCEPT, MAX_IMAGES, imageFiles, imageProblem, macroImagePath, uploadImage } from "@/components/support/ticket/composer/images";
import { FormField } from "@/components/support/tools/common";
import { Button } from "@/components/ui/button";

/** One at a time, because the order they arrive in is the order they're sent in. */
export async function uploadMacroImages(session: Session, macroId: string, files: File[]): Promise<void> {
    for (const file of files) {
        try {
            await uploadImage<MacroImage>(session, `/admin/support/macros/${macroId}/images`, file, () => {}, new AbortController().signal);
        } catch (error) {
            const reason = isSupportError(error) && typeof error.body.message === "string" ? error.body.message : errorText(error);
            throw new Error(`${file.name || "An image"} wasn't added: ${reason}`);
        }
    }
}

function useObjectUrl(blob: Blob | undefined): string | null {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!blob) return;
        const next = URL.createObjectURL(blob);
        setUrl(next);
        return () => URL.revokeObjectURL(next);
    }, [blob]);
    return url;
}

function Tile({ blob, name, problem, onRemove, disabled }: { blob?: Blob; name: string; problem?: boolean; onRemove?: () => void; disabled?: boolean }) {
    const url = useObjectUrl(blob);
    return (
        <li className="relative size-[72px] shrink-0 overflow-hidden rounded-md border bg-muted" title={name}>
            {url ? (
                <a href={url} target="_blank" rel="noreferrer">
                    <img src={url} alt={name} className="size-full object-cover" />
                </a>
            ) : (
                <span className="flex size-full items-center justify-center p-1 text-center text-[11px] text-muted-foreground">
                    {problem ? "Can't be shown" : <Spinner />}
                </span>
            )}
            {onRemove && (
                <button
                    type="button"
                    className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-background/85 text-foreground shadow-sm hover:bg-background disabled:opacity-50"
                    onClick={onRemove}
                    disabled={disabled}
                    aria-label={`Remove ${name}`}
                    title="Remove"
                >
                    <X className="size-3" aria-hidden />
                </button>
            )}
        </li>
    );
}

function SavedTile({ macroId, image, onRemove, disabled }: { macroId: string; image: MacroImage; onRemove?: () => void; disabled: boolean }) {
    const session = useSession();
    const file = useQuery<Blob, Error>({
        queryKey: supportKey(session.env, "macro-image", image.id),
        queryFn: () => fetchBlob(session, macroImagePath(macroId, image.id)),
        enabled: true,
        retry: false,
        staleTime: Infinity,
    });
    return <Tile blob={file.data} name={image.file_name} problem={!!file.error} onRemove={onRemove} disabled={disabled} />;
}

export function MacroImages({
    macroId,
    saved,
    waiting,
    onWaiting,
    editable,
}: {
    macroId: string | null;
    saved: MacroImage[];
    waiting: File[];
    onWaiting: (files: File[]) => void;
    editable: boolean;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const upload = useSupportMutation((session, files: File[]) => uploadMacroImages(session, macroId!, files), [["macros"]]);
    const remove = useSupportMutation((session, id: string) => supportRequest(session, "DELETE", macroImagePath(macroId!, id)), [["macros"]]);
    const busy = upload.isPending || remove.isPending;
    const count = saved.length + waiting.length;

    const add = (files: File[]) => {
        const problems = files.flatMap((file) => imageProblem(file) ?? []);
        const good = files.filter((file) => !imageProblem(file));
        const room = Math.max(0, MAX_IMAGES - count);
        if (good.length > room) problems.push(`A macro can have up to ${MAX_IMAGES} images.`);
        setProblem(problems.join(" ") || null);
        const added = good.slice(0, room);
        if (added.length === 0) return;
        if (macroId) upload.mutate(added, { onError: (error) => setProblem(errorText(error)) });
        else onWaiting([...waiting, ...added]);
    };

    return (
        <FormField
            label="Images"
            error={problem}
            hint={
                editable
                    ? `Sent with the reply, in this order. Up to ${MAX_IMAGES} images, 24 MB together. Frost sends only the text. ${macroId ? "Changes here save right away." : "They upload when you save."}`
                    : undefined
            }
        >
            <ul className="flex flex-wrap items-center gap-2" aria-label="Macro images">
                {macroId &&
                    saved.map((image) => (
                        <SavedTile
                            key={image.id}
                            macroId={macroId}
                            image={image}
                            disabled={busy}
                            onRemove={
                                editable
                                    ? () => {
                                          setProblem(null);
                                          remove.mutate(image.id, { onError: (error) => toast.error(errorText(error)) });
                                      }
                                    : undefined
                            }
                        />
                    ))}
                {waiting.map((file, index) => (
                    <Tile key={index} blob={file} name={file.name || "image"} onRemove={() => onWaiting(waiting.filter((other) => other !== file))} />
                ))}
                {editable && (
                    <li>
                        <Button type="button" variant="outline" size="sm" disabled={busy || count >= MAX_IMAGES} onClick={() => input.current?.click()}>
                            {upload.isPending ? <Spinner /> : <ImagePlus />}
                            Add images
                        </Button>
                        <input
                            ref={input}
                            type="file"
                            accept={IMAGE_ACCEPT}
                            multiple
                            hidden
                            tabIndex={-1}
                            aria-label="Add images"
                            onChange={(event) => {
                                add(imageFiles(event.target.files));
                                event.target.value = "";
                            }}
                        />
                    </li>
                )}
            </ul>
        </FormField>
    );
}
