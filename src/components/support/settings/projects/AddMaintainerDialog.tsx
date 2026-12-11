import { useState, type ReactNode } from "react";
import { CircleSlash, Eye, FlaskConical, ShieldCheck, User, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InsetDialog } from "@/components/support/shared";
import { Field, type MaintainerInfo } from "@/components/support/settings/projects/parts";

const BY_ID = "__id";

function personLabel(person: MaintainerInfo): string {
    const name = person.name ?? `User ${person.id}`;
    return `${name}${person.note ? `, ${person.note}` : ""}${person.handle ? ` (@${person.handle})` : ""}`;
}

export function AddMaintainerDialog({
    open,
    onOpenChange,
    projectName,
    people,
    onAdd,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    projectName: string;
    people: MaintainerInfo[];
    onAdd: (person: MaintainerInfo) => void;
}) {
    return open ? <Body projectName={projectName} people={people} onAdd={onAdd} onCancel={() => onOpenChange(false)} /> : null;
}

function Body({
    projectName,
    people,
    onAdd,
    onCancel,
}: {
    projectName: string;
    people: MaintainerInfo[];
    onAdd: (person: MaintainerInfo) => void;
    onCancel: () => void;
}) {
    const outsideFirst = [...people].sort((a, b) => Number(!!b.outside) - Number(!!a.outside));
    const [picked, setPicked] = useState<string>(outsideFirst[0] ? String(outsideFirst[0].id) : BY_ID);
    const [typedId, setTypedId] = useState("");
    const person = picked === BY_ID ? null : people.find((item) => String(item.id) === picked) ?? null;
    const typed = Number(typedId);
    const typedValid = Number.isInteger(typed) && typed > 0;
    const outside = !!person?.outside;
    const name = person?.name ?? (typedValid ? `User ${typed}` : "They");
    const mod = person?.note ? /^(.+?) author$/i.exec(person.note)?.[1] ?? null : null;

    const add = () => {
        if (person) onAdd(person);
        else if (typedValid) onAdd({ id: typed, name: null });
    };

    return (
        <InsetDialog
            open
            onOpenChange={(value) => !value && onCancel()}
            width={460}
            title={outside ? `Add an outside maintainer to ${projectName}` : `Add a maintainer to ${projectName}`}
            description={
                outside
                    ? "For people outside the staff roles, like the authors of bundled mods."
                    : "Escalations for this project reach maintainers in the order you set."
            }
            footer={
                <>
                    <Button variant="outline" size="sm" onClick={onCancel}>
                        Cancel
                    </Button>
                    <Button size="sm" onClick={add} disabled={!person && !typedValid}>
                        <UserPlus />
                        Add maintainer
                    </Button>
                </>
            }
        >
            <Field label="Person" htmlFor="maintainer-person">
                <Select value={picked} onValueChange={setPicked}>
                    <SelectTrigger id="maintainer-person" className="w-full justify-start *:data-[slot=select-value]:flex-1">
                        <User className="text-muted-foreground" />
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {outsideFirst.map((item) => (
                            <SelectItem key={item.id} value={String(item.id)}>
                                {personLabel(item)}
                            </SelectItem>
                        ))}
                        <SelectItem value={BY_ID}>Someone else, by user ID</SelectItem>
                    </SelectContent>
                </Select>
            </Field>
            {picked === BY_ID && (
                <Field label="User ID" htmlFor="maintainer-id">
                    <Input
                        id="maintainer-id"
                        value={typedId}
                        inputMode="numeric"
                        autoFocus
                        onChange={(event) => setTypedId(event.target.value.replace(/\D/g, ""))}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" && typedValid) add();
                        }}
                    />
                </Field>
            )}
            {outside ? (
                <ul className="flex flex-col gap-1.5 text-[13px] leading-[18px]">
                    <Line icon={<ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />}>Gets Support dev for {projectName} only.</Line>
                    <Line icon={<Eye className="size-3.5" />}>
                        Sees tickets escalated to {projectName}, in the redacted view: no Discord IDs, UUIDs, orders or other tickets.
                    </Line>
                    <Line icon={<FlaskConical className="size-3.5" />}>Can upload test builds for the bundled mods.</Line>
                    <Line icon={<CircleSlash className="size-3.5" />}>
                        {mod ?? "Their mod's"} bugs are filed on {projectName} and resolve bug_filed. {name} gets the escalations.
                    </Line>
                </ul>
            ) : (
                <p className="text-[13px] leading-[18px] text-muted-foreground">
                    Maintainers with Support dev see escalations for their projects and can upload test builds for them.
                </p>
            )}
        </InsetDialog>
    );
}

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
    return (
        <li className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0" aria-hidden>
                {icon}
            </span>
            <span>{children}</span>
        </li>
    );
}
