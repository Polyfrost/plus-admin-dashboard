import type { ReactNode } from "react";

export function NoteBody({ body }: { body: string }) {
    const blocks: ReactNode[] = [];
    let heading: string | null = null;
    let bullets: string[] = [];
    let lines: string[] = [];

    const flush = () => {
        if (heading === null && !bullets.length && !lines.length) return;
        blocks.push(
            <div key={blocks.length}>
                {heading !== null && <div className="mb-0.5 text-xs font-semibold">{heading}</div>}
                {lines.map((line, index) => (
                    <p key={`p-${index}`} className="text-[13px] leading-[19px] break-words">
                        {line}
                    </p>
                ))}
                {bullets.length > 0 && (
                    <ul className="m-0 list-disc pl-[18px] text-[13px] leading-[19px]">
                        {bullets.map((item, index) => (
                            <li key={index} className="break-words">
                                {item}
                            </li>
                        ))}
                    </ul>
                )}
            </div>,
        );
        heading = null;
        bullets = [];
        lines = [];
    };

    for (const raw of body.split("\n")) {
        const line = raw.trimEnd();
        if (!line.trim()) continue;
        const title = /^#{1,6}\s+(.*)$/.exec(line);
        if (title) {
            flush();
            heading = title[1];
            continue;
        }
        const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
        if (bullet) {
            bullets.push(bullet[1]);
            continue;
        }
        if (bullets.length) flush();
        lines.push(line);
    }
    flush();
    return <div className="mt-2.5 flex flex-col gap-2">{blocks}</div>;
}
