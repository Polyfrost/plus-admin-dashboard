import { Fragment, useState } from "react";
import { useShortcut, type ShortcutGroup } from "@/lib/support/shortcuts";
import { InsetDialog } from "@/components/support/shared";
import { Kbd } from "@/components/ui/kbd";

function groups(canManage: boolean): ShortcutGroup[][] {
    return [
        [
            {
                title: "List",
                rows: [
                    { label: "Next issue", keys: ["j"] },
                    { label: "Previous issue", keys: ["k"] },
                    { label: "Open the selected issue", keys: ["Enter"] },
                    { label: "Search", keys: ["/"] },
                ],
            },
            {
                title: "General",
                rows: [
                    { label: "Show shortcuts", keys: ["?"] },
                    { label: "Close the drawer or a dialog", keys: ["Esc"] },
                ],
            },
        ],
        [
            {
                title: "Selected issue",
                rows: [
                    { label: "Open on GitHub", keys: ["o"] },
                    ...(canManage
                        ? [
                              { label: "Pin or unpin", keys: ["p"] },
                              { label: "Change severity", keys: ["s"] },
                              { label: "Set priority", keys: ["m"] },
                          ]
                        : []),
                ],
            },
        ],
    ];
}

export function IssueShortcutList({ canManage }: { canManage: boolean }) {
    const [open, setOpen] = useState(false);
    useShortcut("?", () => setOpen(true));
    return (
        <InsetDialog open={open} onOpenChange={setOpen} width={640} title="Keyboard shortcuts" description="Single keys work when you're not typing.">
            <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
                {groups(canManage).map((column, index) => (
                    <div key={index} className="flex flex-col gap-3">
                        {column.map((group) => (
                            <section key={group.title} aria-label={group.title}>
                                <h3 className="mt-1.5 mb-1 text-xs font-medium text-muted-foreground">{group.title}</h3>
                                <dl>
                                    {group.rows.map((row) => (
                                        <div key={row.label} className="flex h-8 items-center justify-between gap-3 border-b text-sm">
                                            <dt>{row.label}</dt>
                                            <dd className="flex items-center gap-1">
                                                {row.keys.map((key) => (
                                                    <Fragment key={key}>
                                                        <Kbd className="rounded-[4px]">{key}</Kbd>
                                                    </Fragment>
                                                ))}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            </section>
                        ))}
                    </div>
                ))}
            </div>
        </InsetDialog>
    );
}
