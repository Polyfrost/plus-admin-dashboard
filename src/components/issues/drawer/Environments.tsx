import { Users } from "lucide-react";
import type { IssueDetail, IssueEnvironments } from "@/lib/issues-api";
import { Block } from "@/components/support/ticket/sidebar/common";
import { usePhoneSheet } from "@/components/support/ticket/sidebar/ui";
import { plural } from "@/components/issues/drawer/text";

type Field = IssueEnvironments["fields"][number];

const LEFT = ["mod_version", "minecraft", "loader", "os"];
const RIGHT = ["renderer", "gpu", "launcher", "instance_type"];

const LABELS: Record<string, string> = {
    mod_version: "Mod version",
    minecraft: "Minecraft",
    loader: "Loader",
    os: "OS",
    renderer: "Renderer",
    gpu: "GPU",
    launcher: "Launcher",
    instance_type: "Instance type",
};

function valueText(field: string, value: string): string {
    if (field !== "instance_type") return value;
    const lower = value.toLowerCase();
    if (lower.includes("bundle")) return "OneClient bundle";
    if (lower.includes("custom")) return "OneClient custom";
    return value.replace(/_/g, " ");
}

function FieldTable({ field, label, foot }: { field: Field; label: string; foot?: string | null }) {
    const rows = [...field.top.map((row) => ({ value: valueText(field.field, row.value), tickets: row.tickets })), ...(field.other > 0 ? [{ value: "Other", tickets: field.other }] : [])];
    return (
        <div className="flex min-w-0 flex-col gap-1 rounded-[10px] border px-3 py-2.5">
            <span className="text-xs text-muted-foreground">{label}</span>
            {rows.map((row, index) => (
                <div key={`${row.value}-${index}`} className="flex min-w-0 items-center gap-2 text-[13px] leading-5">
                    <span className="min-w-0 flex-1 truncate" title={row.value}>
                        {row.value}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{row.tickets.toLocaleString()}</span>
                </div>
            ))}
            {foot && <span className="pt-0.5 text-xs text-muted-foreground">{foot}</span>}
        </div>
    );
}

function blockedText(count: number): string | null {
    if (count <= 0) return null;
    return count === 1 ? "1 ticket from a blocked contact is left out." : `${count.toLocaleString()} tickets from blocked contacts are left out.`;
}

export function EnvironmentsBlock({ issue }: { issue: IssueDetail }) {
    const phone = usePhoneSheet();
    if (issue.environments === undefined) return null;
    const envs = issue.environments;
    const title = (
        <span className="flex items-center gap-1.5">
            <Users className="size-3.5" />
            Affected environments
        </span>
    );
    if (!envs || envs.tickets === 0) {
        const linked = issue.support?.ticket_count ?? 0;
        const empty =
            linked === 0
                ? "No linked tickets, so there's nothing to count yet."
                : linked === 1
                  ? "The linked ticket is from a blocked contact, so it's left out and there's nothing to count."
                  : "All linked tickets are from blocked contacts, so they're left out and there's nothing to count.";
        return (
            <Block title={title}>
                <p className="rounded-[10px] border border-dashed px-3.5 py-3 text-[13px] text-muted-foreground">{empty}</p>
            </Block>
        );
    }
    const versions = envs.first_version && envs.last_version ? `First seen ${envs.first_version} · last seen ${envs.last_version}` : null;
    const table = (key: string) => {
        const field = envs.fields.find((item) => item.field === key);
        if (!field || (field.top.length === 0 && field.other === 0)) return null;
        const label = key === "mod_version" ? (issue.project?.name ?? LABELS[key]) : (LABELS[key] ?? key);
        return <FieldTable key={key} field={field} label={label} foot={key === "mod_version" ? versions : null} />;
    };
    const extra = envs.fields.filter((field) => !LEFT.includes(field.field) && !RIGHT.includes(field.field)).map((field) => field.field);
    const left = LEFT.map(table).filter(Boolean);
    const right = [...RIGHT, ...extra].map(table).filter(Boolean);

    return (
        <Block title={title} actions={<span className="text-xs text-muted-foreground">{plural(envs.tickets, "ticket")}</span>}>
            <p className="text-xs leading-4 text-muted-foreground">
                {["From the newest game info and log summary on each linked ticket.", blockedText(envs.blocked_left_out ?? 0), "Counts only."]
                    .filter(Boolean)
                    .join(" ")}
            </p>
            {left.length + right.length === 0 ? (
                <p className="text-xs text-muted-foreground">The linked tickets didn't send any game info yet.</p>
            ) : phone ? (
                <div className="flex flex-col gap-2">
                    {left}
                    {right}
                </div>
            ) : (
                <div className="grid grid-cols-2 items-start gap-2">
                    <div className="flex min-w-0 flex-col gap-2">{left}</div>
                    <div className="flex min-w-0 flex-col gap-2">{right}</div>
                </div>
            )}
        </Block>
    );
}
