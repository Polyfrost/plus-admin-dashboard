import { useState, type ReactNode } from "react";
import { Download, FileArchive, FileText, FileX, Film, Image } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { bytes } from "@/lib/support/format";
import type { StaffAttachment } from "@/lib/support/types";
import {
    UNCHECKED_FILE,
    downloadFile,
    fileErrorText,
    goneText,
    isDownloadOnly,
    isImage,
    isVideo,
} from "@/components/support/ticket/attachments/files";
import { Spinner } from "@/components/support/shared";
import { Button } from "@/components/ui/button";
import { LINK_TEXT } from "@/components/support/ticket/timeline/RichText";

const SHELL =
    "inline-flex max-w-full items-center gap-2 rounded-[10px] border py-1.5 pr-2.5 pl-2 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-ring";
const LINKED = cn("border-sky-500/30 bg-sky-500/5 hover:bg-sky-500/15", LINK_TEXT);
const GONE = "bg-card text-foreground hover:bg-muted";

function Inner({ icon, name, detail }: { icon: ReactNode; name: ReactNode; detail: ReactNode }) {
    return (
        <>
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted [&>svg]:size-3.5">{icon}</span>
            <span className="flex min-w-0 flex-col">
                <span className="truncate leading-4 font-medium">{name}</span>
                <span className="truncate text-xs leading-4 text-muted-foreground">{detail}</span>
            </span>
        </>
    );
}

export function AttachmentShell({ icon, name, detail, href }: { icon: ReactNode; name: ReactNode; detail: ReactNode; href: string }) {
    return (
        <a href={href} target="_blank" rel="noreferrer noopener" className={cn(SHELL, LINKED)}>
            <Inner icon={icon} name={name} detail={detail} />
        </a>
    );
}

function DownloadCard({ file, title }: { file: StaffAttachment; title?: string }) {
    const session = useSession();
    const [busy, setBusy] = useState(false);
    const download = async () => {
        setBusy(true);
        try {
            await downloadFile(session, file);
        } catch (error) {
            toast.error(fileErrorText(error));
        } finally {
            setBusy(false);
        }
    };
    return (
        <div title={title} className="flex w-fit max-w-full flex-col gap-1.5 rounded-[10px] border bg-card p-2 text-[13px]">
            <div className="flex min-w-0 items-center gap-2">
                <Inner icon={<FileArchive />} name={file.file_name} detail={bytes(file.size_bytes)} />
                <Button
                    variant="outline"
                    size="xs"
                    className="ml-auto shrink-0"
                    disabled={busy || !file.ready}
                    onClick={() => void download()}
                    aria-label={`Download ${file.file_name}`}
                >
                    {busy ? <Spinner className="size-3" /> : <Download />}
                    Download
                </Button>
            </div>
            <p className="text-xs text-amber-700 dark:text-amber-400">{UNCHECKED_FILE}</p>
        </div>
    );
}

export function AttachmentCard({
    file,
    onOpen,
    title,
    active = false,
    problem,
}: {
    file: StaffAttachment;
    onOpen: (id: string) => void;
    title?: string;
    active?: boolean;
    problem?: string;
}) {
    const gone = file.gone_at !== null;
    if (!gone && isDownloadOnly(file)) return <DownloadCard file={file} title={title} />;
    const Icon = gone || problem ? FileX : isImage(file) ? Image : isVideo(file) ? Film : FileText;
    const details: string[] = [];
    if (gone) {
        details.push(goneText(file));
    } else if (problem) {
        details.push(problem);
    } else {
        details.push(bytes(file.size_bytes));
        if (file.storage === "discord_ref") details.push("Stored on Discord");
        else if (!file.ready) details.push("Still copying from Discord");
        if (file.redacted) details.push("private details removed");
    }
    return (
        <button
            type="button"
            title={title}
            onClick={() => onOpen(file.id)}
            aria-pressed={active}
            className={cn(SHELL, gone || problem ? GONE : LINKED, active && "shadow-[0_0_0_2px_var(--primary)]")}
        >
            <Inner icon={<Icon />} name={file.file_name} detail={details.join(" · ")} />
        </button>
    );
}
