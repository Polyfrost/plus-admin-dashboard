import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session";
import { supportKey } from "@/lib/support/api";
import type { StaffAttachment } from "@/lib/support/types";
import { AttachmentCard } from "@/components/support/ticket/attachments/AttachmentCard";
import { contentPath, fetchBlob, fileErrorText, isImage } from "@/components/support/ticket/attachments/files";

export function canPreview(file: StaffAttachment): boolean {
    return isImage(file) && file.gone_at === null && (file.storage === "discord_ref" || file.ready);
}

function useNear<T extends Element>() {
    const ref = useRef<T>(null);
    const [near, setNear] = useState(false);
    useEffect(() => {
        const node = ref.current;
        if (!node || near) return;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) setNear(true);
        }, { rootMargin: "400px 0px" });
        observer.observe(node);
        return () => observer.disconnect();
    }, [near]);
    return [ref, near] as const;
}

function useImageUrl(file: StaffAttachment, enabled: boolean) {
    const session = useSession();
    const query = useQuery<Blob, Error>({
        queryKey: supportKey(session.env, "attachment", file.id, "blob"),
        queryFn: () => fetchBlob(session, contentPath(file.id)),
        enabled,
        retry: false,
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        gcTime: file.storage === "discord_ref" ? 0 : 10 * 60_000,
    });
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!query.data) return;
        const next = URL.createObjectURL(query.data);
        setUrl(next);
        return () => URL.revokeObjectURL(next);
    }, [query.data]);
    return { url, error: query.error };
}

export function ImagePreview({
    file,
    onOpen,
    title,
    active = false,
}: {
    file: StaffAttachment;
    onOpen: (id: string) => void;
    title?: string;
    active?: boolean;
}) {
    const [ref, near] = useNear<HTMLButtonElement>();
    const { url, error } = useImageUrl(file, near);
    const [broken, setBroken] = useState(false);
    if (error || broken) {
        const problem = error ? fileErrorText(error) : "The image can't be shown";
        return <AttachmentCard file={file} onOpen={onOpen} title={title} active={active} problem={problem} />;
    }
    return (
        <button
            ref={ref}
            type="button"
            title={title ?? file.file_name}
            onClick={() => onOpen(file.id)}
            aria-pressed={active}
            aria-label={`Open ${file.file_name} in the file viewer`}
            className={cn(
                "block w-fit max-w-80 cursor-zoom-in self-start overflow-hidden rounded-lg bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                active && "shadow-[0_0_0_2px_var(--primary)]",
            )}
        >
            {url ? (
                <img
                    src={url}
                    alt={file.file_name}
                    loading="lazy"
                    decoding="async"
                    onError={() => setBroken(true)}
                    className="block h-auto max-h-60 w-auto max-w-full"
                />
            ) : (
                <span className="block h-36 w-48 max-w-full motion-safe:animate-pulse" aria-hidden />
            )}
        </button>
    );
}
