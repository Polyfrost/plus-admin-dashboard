import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { History, ListFilter, Plus, X } from "lucide-react";
import { query, useSupportQuery } from "@/lib/support/api";
import type { SettingsHistoryRow } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QueryState, Spinner } from "@/components/support/shared";
import { useSettingsSearch, type HistoryPage } from "@/components/support/settings/agent/data";
import { Alert, MTable } from "@/components/support/settings/agent/ui";
import { KEY_FILTERS, shownKey } from "@/components/support/settings/history/labels";
import { ChangeCard, HistoryRow } from "@/components/support/settings/history/HistoryRow";

const ALL = "__all";
const SYSTEM = "system";

const DATES = [
    { id: "today", label: "Today", days: 0 },
    { id: "week", label: "Last 7 days", days: 7 },
    { id: "month", label: "Last 30 days", days: 30 },
] as const;

const SHOW = [{ id: "safety", label: "Safety keys first" }] as const;

type DateId = (typeof DATES)[number]["id"];

function FilterChip<T extends string>({
    label,
    options,
    value,
    onChange,
}: {
    label: string;
    options: readonly { id: T; label: string }[];
    value: T | null;
    onChange: (value: T | null) => void;
}) {
    const picked = options.find((option) => option.id === value);
    const menu = (
        <DropdownMenuContent align="start" className="min-w-44">
            <DropdownMenuRadioGroup value={value ?? ""} onValueChange={(next) => onChange(next as T)}>
                {options.map((option) => (
                    <DropdownMenuRadioItem key={option.id} value={option.id}>
                        {option.label}
                    </DropdownMenuRadioItem>
                ))}
            </DropdownMenuRadioGroup>
        </DropdownMenuContent>
    );
    if (picked) {
        return (
            <span className="inline-flex h-7 shrink-0 items-center rounded-lg border border-input bg-transparent text-[13px] font-medium whitespace-nowrap dark:bg-input/30">
                <button
                    type="button"
                    onClick={() => onChange(null)}
                    aria-label={`Clear ${label}`}
                    className="flex h-full items-center pl-2.5 pr-1.5 text-foreground outline-none hover:text-muted-foreground"
                >
                    <X className="size-3.5" />
                </button>
                <DropdownMenu>
                    <DropdownMenuTrigger className="flex h-full items-center gap-1.5 pr-2.5 outline-none">
                        {label}
                        <span className="border-l pl-1.5 font-normal">{picked.label}</span>
                    </DropdownMenuTrigger>
                    {menu}
                </DropdownMenu>
            </span>
        );
    }
    return (
        <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-input px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground">
                <Plus className="size-3.5" />
                {label}
            </DropdownMenuTrigger>
            {menu}
        </DropdownMenu>
    );
}

function inRange(iso: string, date: DateId | null): boolean {
    if (!date) return true;
    const days = DATES.find((option) => option.id === date)!.days;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - days);
    return new Date(iso).getTime() >= start.getTime();
}

export function HistoryTab() {
    const search = useSettingsSearch();
    const navigate = useNavigate();
    const rowId = search.key && /^\d+$/.test(search.key) ? Number(search.key) : null;
    const keyFilter = rowId === null ? (search.key ?? null) : null;
    const [cursor, setCursor] = useState<number | null>(null);
    const [older, setOlder] = useState<SettingsHistoryRow[]>([]);
    const [picked, setPicked] = useState<number | null>(rowId);
    const [actor, setActor] = useState<string | null>(null);
    const [date, setDate] = useState<DateId | null>(null);
    const [show, setShow] = useState<"safety" | null>("safety");

    useEffect(() => {
        setCursor(null);
        setOlder([]);
    }, [keyFilter]);

    useEffect(() => {
        if (rowId !== null) setPicked(rowId);
    }, [rowId]);

    const page = useSupportQuery<HistoryPage>(
        ["history", keyFilter ?? "all", cursor ?? "first"],
        `/admin/support/settings/history${query({ key: keyFilter, cursor })}`,
        { staleTime: 30_000 },
    );

    const loaded = useMemo(() => [...older, ...(page.data?.items ?? [])], [older, page.data]);
    const actors = useMemo(() => {
        const seen = new Map<string, string>();
        for (const row of loaded) {
            if (row.actor_user_id === null) seen.set(SYSTEM, "System");
            else seen.set(String(row.actor_user_id), row.actor_name ?? `User ${row.actor_user_id}`);
        }
        return [...seen].map(([id, label]) => ({ id, label }));
    }, [loaded]);
    const rows = loaded.filter(
        (row) => (actor === null || (row.actor_user_id === null ? SYSTEM : String(row.actor_user_id)) === actor) && inRange(row.created_at, date),
    );
    const selected = rows.find((row) => row.id === picked) ?? rows[0] ?? null;

    useEffect(() => {
        if (rowId === null || !page.data) return;
        document.querySelector(`[data-row="${rowId}"]`)?.scrollIntoView({ block: "nearest" });
    }, [rowId, page.data]);

    const setKey = (value: string) => {
        void navigate({ to: "/support/settings", search: { tab: "history", key: value === ALL ? undefined : value } });
    };

    const options =
        keyFilter && !KEY_FILTERS.some((option) => option.value === keyFilter)
            ? [{ value: keyFilter, label: shownKey(keyFilter) }, ...KEY_FILTERS]
            : KEY_FILTERS;
    const filtered = keyFilter !== null || actor !== null || date !== null;

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
                <Select value={keyFilter ?? ALL} onValueChange={setKey}>
                    <SelectTrigger size="sm" className="h-8 w-[260px]" aria-label="Filter by key">
                        <ListFilter />
                        <span className="min-w-0 flex-1 truncate text-left">
                            <SelectValue />
                        </span>
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>All keys</SelectItem>
                        {options.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                                {option.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <FilterChip label="Changed by" options={actors} value={actor} onChange={setActor} />
                <FilterChip label="Date" options={DATES} value={date} onChange={setDate} />
                <FilterChip label="Show" options={SHOW} value={show} onChange={setShow} />
            </div>
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_460px]">
                <div className="flex min-w-0 flex-col gap-2">
                    <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
                        {page.isPending || page.error ? (
                            <div className="p-3">
                                <QueryState query={page} what="Settings history" rows={6}>
                                    {null}
                                </QueryState>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <MTable
                                    heads={[
                                        { label: "When", width: 110 },
                                        { label: "Who", width: 120 },
                                        { label: "Key" },
                                        { label: "Change", width: 190 },
                                        { label: "Note", width: 170 },
                                    ]}
                                >
                                    {rows.map((row) => (
                                        <HistoryRow
                                            key={row.id}
                                            row={row}
                                            selected={selected?.id === row.id}
                                            marked={show === "safety"}
                                            onSelect={() => setPicked(row.id)}
                                        />
                                    ))}
                                    {rows.length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                                                {filtered ? "No changes match these filters." : "No setting has changed yet."}
                                            </td>
                                        </tr>
                                    )}
                                </MTable>
                            </div>
                        )}
                    </div>
                    {page.data?.next_cursor && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="self-center"
                            disabled={page.isFetching}
                            onClick={() => {
                                setOlder(loaded);
                                setCursor(page.data!.next_cursor!);
                            }}
                        >
                            {page.isFetching && <Spinner />}
                            Show older changes
                        </Button>
                    )}
                </div>
                <div className="flex min-w-0 flex-col gap-3">
                    {selected && <ChangeCard row={selected} rows={loaded} />}
                    <Alert tone="info" icon={<History />} title="Undo isn't automatic">
                        Change the setting again to revert it. That writes a new history row.
                    </Alert>
                </div>
            </div>
        </div>
    );
}
