import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/session";
import { SupportError, supportRequest, useInvalidateSupport, useSupportMutation, useSupportQuery, projectsOf } from "@/lib/support/api";
import type { SupportAccess } from "@/lib/support/access";
import { NOTIFY_LABELS } from "@/lib/support/copy";
import type { NotifyKind, NotifyPrefs, Project, StaffStatus } from "@/lib/support/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ErrorNote, NotBuilt, Spinner } from "@/components/support/shared";
import { currentSubscription, isInstalled, keepSubscription, pushSupport, setPushWanted, subscribeBrowser, vapidKey } from "@/components/support/me/push";

const NOT_SET_UP = "Push isn't set up on this server yet. An admin needs to add the VAPID key.";

type Notify = NotifyPrefs;

const NO_NOTIFY: Notify = {
    new_ticket: { enabled: false, projects: [] },
    owner_reply: false,
    assigned: false,
    mention: false,
    escalation: false,
    release_warning: false,
    overdue: false,
    delivery_failed: false,
    alert: false,
    test_build_result: false,
    issue_alert: false,
    admin_alert: false,
};

function readNotify(raw: Partial<Notify> | undefined): Notify {
    const merged = { ...NO_NOTIFY, ...raw };
    const ticket = merged.new_ticket as Notify["new_ticket"] | boolean | undefined;
    return {
        ...merged,
        new_ticket:
            typeof ticket === "object" && ticket
                ? { enabled: !!ticket.enabled, projects: ticket.projects ?? [] }
                : { enabled: !!ticket, projects: [] },
    };
}

function isTicked(notify: Notify, kind: NotifyKind) {
    return kind === "new_ticket" ? notify.new_ticket.enabled : notify[kind];
}

function tick(notify: Notify, kind: NotifyKind, on: boolean): Notify {
    return kind === "new_ticket" ? { ...notify, new_ticket: { ...notify.new_ticket, enabled: on } } : { ...notify, [kind]: on };
}

const KINDS: NotifyKind[] = [
    "new_ticket",
    "owner_reply",
    "assigned",
    "mention",
    "escalation",
    "release_warning",
    "overdue",
    "delivery_failed",
    "alert",
];

const DEV_KINDS: NotifyKind[] = ["escalation", "mention", "test_build_result", "issue_alert"];

const HINTS: Partial<Record<NotifyKind, string>> = {
    escalation: "Projects I maintain",
    release_warning: "6 h before auto-release",
    overdue: "Handoffs and drafts 4 h, others 24 h",
    delivery_failed: "My tickets on Discord",
    alert: "Incidents, link approvals",
    test_build_result: "On builds I uploaded",
    issue_alert: "Issues I can see",
    admin_alert: "Admins only",
};

const ISSUES_ONLY_HINT = "Scoring changes that move issues into P0";

function browserError(error: unknown): Error {
    if (error instanceof SupportError) return error;
    return new Error("This browser couldn't set up push. Try again, or check the site's notification settings.");
}

const RETRY_MS = 30_000;

function refused(error: unknown): boolean {
    return error instanceof SupportError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status);
}

// Counts clicks on the switch, so a check that started before one can't undo it.
let clicks = 0;
let confirmed: { env: string; userId: number; endpoint: string } | null = null;

export function usePush(status: StaffStatus | undefined) {
    const session = useSession();
    const invalidate = useInvalidateSupport();
    const support = pushSupport();
    const [permission, setPermission] = useState<NotificationPermission | null>(() =>
        support === "ok" ? Notification.permission : null,
    );
    const [endpoint, setEndpoint] = useState<string | null>(null);
    const [checking, setChecking] = useState(support === "ok");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const [attempt, setAttempt] = useState(0);

    const userId = status?.user_id ?? null;
    const configured = status?.push?.configured;
    const publicKey = status?.push?.public_key;
    useEffect(() => {
        if (support !== "ok" || userId === null) return;
        let live = true;
        let retry: ReturnType<typeof setTimeout> | undefined;
        const startedAt = clicks;
        if (attempt === 0) setChecking(true);
        const reconcile = async (): Promise<string | null> => {
            const subscription = configured === false ? null : await keepSubscription(vapidKey(publicKey), session.env);
            if (!subscription || clicks !== startedAt) return null;
            setPushWanted(true);
            if (live) setEndpoint(subscription.endpoint);
            if (confirmed?.env === session.env && confirmed.userId === userId && confirmed.endpoint === subscription.endpoint) {
                return subscription.endpoint;
            }
            await supportRequest(session, "POST", "/admin/support/me/push", subscription.toJSON());
            if (clicks !== startedAt) return null;
            confirmed = { env: session.env, userId, endpoint: subscription.endpoint };
            void invalidate("me", "status");
            return subscription.endpoint;
        };
        reconcile()
            .then((value) => {
                if (live && clicks === startedAt) setEndpoint(value);
            })
            .catch((cause) => {
                if (!live || clicks !== startedAt) return;
                if (refused(cause)) setEndpoint(null);
                else retry = setTimeout(() => setAttempt((count) => count + 1), RETRY_MS);
            })
            .finally(() => {
                if (live) setChecking(false);
            });
        return () => {
            live = false;
            clearTimeout(retry);
        };
    }, [support, userId, configured, publicKey, session.env, attempt]);

    const turnOn = async () => {
        setError(null);
        if (status?.push?.configured === false) {
            setError(new Error(NOT_SET_UP));
            return;
        }
        setBusy(true);
        clicks += 1;
        try {
            const result = await Notification.requestPermission();
            setPermission(result);
            if (result !== "granted") return;
            const key = vapidKey(status?.push?.public_key);
            if (!key) {
                setError(new Error(NOT_SET_UP));
                return;
            }
            let subscription: PushSubscription;
            try {
                subscription = await subscribeBrowser(key, session.env);
            } catch (cause) {
                throw browserError(cause);
            }
            try {
                await supportRequest(session, "POST", "/admin/support/me/push", subscription.toJSON());
            } catch (cause) {
                await subscription.unsubscribe().catch(() => undefined);
                throw cause;
            }
            setPushWanted(true);
            if (userId !== null) confirmed = { env: session.env, userId, endpoint: subscription.endpoint };
            setEndpoint(subscription.endpoint);
            toast("Push is on in this browser.");
        } catch (cause) {
            setError(cause);
        } finally {
            setBusy(false);
            void invalidate("me", "status");
        }
    };

    const turnOff = async () => {
        setError(null);
        setBusy(true);
        clicks += 1;
        try {
            const subscription = await currentSubscription();
            if (subscription) {
                await supportRequest(session, "DELETE", "/admin/support/me/push", { endpoint: subscription.endpoint });
                await subscription.unsubscribe().catch(() => undefined);
            }
            setPushWanted(false);
            confirmed = null;
            setEndpoint(null);
            toast("Push is off in this browser.");
        } catch (cause) {
            setError(cause);
        } finally {
            setBusy(false);
            void invalidate("me", "status");
        }
    };

    const on = endpoint !== null;
    const blocked = permission === "denied";
    const installed = support === "ok" && isInstalled();
    return { support, on, blocked, installed, checking, busy, error, turnOn, turnOff };
}

export function PhonePush({ status }: { status: StaffStatus | undefined }) {
    const { support, on, blocked, installed, checking, busy, error, turnOn, turnOff } = usePush(status);
    return (
        <section className="flex flex-col gap-2">
            <h3 className="text-xs leading-5 font-medium text-muted-foreground">Push on this phone</h3>
            <div className="flex items-center gap-2 text-[13px] leading-[18px]">
                {installed ? <Smartphone className="size-4 shrink-0" /> : <Bell className="size-4 shrink-0" />}
                <span id="phone-push-label" className="flex-1">
                    {installed ? "Installed app" : "This browser"}
                </span>
                {support === "ok" &&
                    !blocked &&
                    (checking || busy ? (
                        <Spinner className="m-0.5" />
                    ) : (
                        <Switch
                            checked={on}
                            onCheckedChange={(next) => void (next ? turnOn() : turnOff())}
                            aria-labelledby="phone-push-label"
                        />
                    ))}
            </div>
            <PushNotice support={support} blocked={blocked} />
            <ErrorNote error={error} />
            <span className="text-xs text-muted-foreground">Clicking a notification opens the ticket.</span>
        </section>
    );
}

export function PushCard({ status, access }: { status: StaffStatus | undefined; access: SupportAccess }) {
    const { support, on, blocked, installed, checking, busy, error, turnOn, turnOff } = usePush(status);

    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex min-h-[18px] items-center gap-2">
                {installed ? <Smartphone className="size-4 shrink-0" /> : <Bell className="size-4 shrink-0" />}
                <span id="push-label" className="flex-1 text-sm font-medium">
                    {installed ? "Web Push in this app" : "Web Push in this browser"}
                </span>
                {support === "ok" &&
                    !blocked &&
                    (checking || busy ? (
                        <Spinner className="m-0.5" />
                    ) : (
                        <Switch
                            checked={on}
                            onCheckedChange={(next) => void (next ? turnOn() : turnOff())}
                            aria-labelledby="push-label"
                        />
                    ))}
            </div>
            <PushNotice support={support} blocked={blocked} />
            {support === "ok" && !blocked && !on && !checking && (status?.push?.subscriptions ?? 0) > 0 && (
                <p className="text-xs text-muted-foreground">
                    Push is on for another device. Turn it on here too to get notifications in this browser.
                </p>
            )}
            <ErrorNote error={error} />
            <Preferences status={status} access={access} />
            <p className="text-xs text-muted-foreground">
                The Feed always shows everything. Push adds a browser notification for the kinds you tick, at most one per
                ticket every 5 minutes.
            </p>
        </div>
    );
}

function PushNotice({ support, blocked }: { support: ReturnType<typeof pushSupport>; blocked: boolean }) {
    if (support === "ok" && !blocked) return null;
    const [title, body] =
        support === "ios_install"
            ? [
                  "Add the panel to your home screen first",
                  "On iPhone and iPad, push only works in the installed app. Tap Share, then Add to Home Screen, and open the panel from there. The Feed still shows everything.",
              ]
            : support === "insecure"
              ? ["Push needs a secure connection", "Open the panel over HTTPS to turn on push. The Feed still shows everything."]
              : support === "unsupported"
                ? [
                      "This browser can't do push",
                      "Try a current Chrome, Edge, Firefox or Safari. On a phone, install the panel first. The Feed still shows everything.",
                  ]
                : [
                      "Push is blocked for this site",
                      "Allow notifications in site settings, then come back. On a phone, install the panel first. The Feed still shows everything.",
                  ];
    return (
        <div
            role="status"
            className="grid grid-cols-[auto_1fr] gap-x-2 rounded-lg border bg-card px-2.5 py-2 text-sm text-destructive"
        >
            <BellOff className="mt-0.5 size-4" />
            <span className="font-medium">{title}</span>
            <span className="col-start-2 text-[13px] leading-5 text-destructive/90">{body}</span>
        </div>
    );
}

function Preferences({ status, access }: { status: StaffStatus | undefined; access: SupportAccess }) {
    const [notify, setNotify] = useState<Notify>(() => readNotify(status?.notify));
    const save = useSupportMutation(
        (session, next: Notify) => supportRequest(session, "PUT", "/admin/support/me/status", { notify: next }),
        [["me", "status"]],
    );

    const saved = useRef(notify);
    const queued = useRef<Notify | null>(null);
    const running = useRef(false);

    useEffect(() => {
        if (running.current) return;
        const next = readNotify(status?.notify);
        saved.current = next;
        setNotify(next);
    }, [status?.notify]);

    const flush = async () => {
        if (running.current) return;
        running.current = true;
        try {
            while (queued.current) {
                const next = queued.current;
                queued.current = null;
                try {
                    await save.mutateAsync(next);
                    saved.current = next;
                } catch {
                    if (!queued.current) setNotify(saved.current);
                }
            }
        } finally {
            running.current = false;
        }
    };

    const update = (next: Notify) => {
        setNotify(next);
        queued.current = next;
        void flush();
    };

    const issuesOnly = !access.view && !access.dev;
    const kinds: NotifyKind[] = issuesOnly
        ? ["issue_alert"]
        : access.devOnly
          ? DEV_KINDS
          : [...KINDS, ...(access.dev ? (["test_build_result"] as const) : []), "issue_alert", ...(access.admin ? (["admin_alert"] as const) : [])];
    const hints = issuesOnly ? { ...HINTS, issue_alert: ISSUES_ONLY_HINT } : HINTS;

    if (save.error instanceof SupportError && save.error.notBuilt) {
        return <NotBuilt what="Push preferences" />;
    }

    return (
        <div className="flex flex-col">
            <div className="grid gap-x-4 sm:grid-cols-2" aria-busy={save.isPending || undefined}>
                {kinds.map((kind) => (
                    <div key={kind} className="flex h-10 min-w-0 items-center gap-2 border-b">
                        <Checkbox
                            id={`notify-${kind}`}
                            checked={isTicked(notify, kind)}
                            onCheckedChange={(checked) => update(tick(notify, kind, checked === true))}
                        />
                        <div className="flex min-w-0 flex-1 flex-col">
                            <label htmlFor={`notify-${kind}`} className="cursor-pointer truncate text-[13px] leading-[18px]">
                                {NOTIFY_LABELS[kind]}
                            </label>
                            {kind === "new_ticket" ? (
                                <ProjectPicker notify={notify} onChange={update} />
                            ) : (
                                hints[kind] && <span className="truncate text-xs leading-4 text-muted-foreground">{hints[kind]}</span>
                            )}
                        </div>
                    </div>
                ))}
            </div>
            <ErrorNote error={save.error} className="mt-1.5" />
        </div>
    );
}

function ProjectPicker({ notify, onChange }: { notify: Notify; onChange: (next: Notify) => void }) {
    const [open, setOpen] = useState(false);
    const projects = useSupportQuery<Project[]>(["projects"], "/admin/support/projects", {
        select: projectsOf,
        staleTime: 5 * 60_000,
        enabled: open || notify.new_ticket.projects.length > 0,
    });
    const picked = notify.new_ticket.projects;
    const list = (Array.isArray(projects.data) ? projects.data : []).filter((project) => !project.archived);
    const names = picked
        .map((id) => list.find((project) => project.id === id)?.name)
        .filter((name): name is string => !!name);
    const summary =
        picked.length === 0
            ? "All projects"
            : names.length === picked.length
              ? names.join(", ")
              : `${picked.length} ${picked.length === 1 ? "project" : "projects"}`;

    const toggle = (id: string, checked: boolean) => {
        const next = checked ? [...picked, id] : picked.filter((value) => value !== id);
        onChange({ ...notify, new_ticket: { ...notify.new_ticket, projects: next } });
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    className="inline-flex max-w-full items-center gap-1 text-left text-xs leading-4 text-muted-foreground hover:underline"
                >
                    <span className="truncate">{summary}</span>
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 p-2">
                <p className="px-1 pb-2 text-xs text-muted-foreground">Only new tickets in the ticked projects send a push. With none ticked, every new ticket does.</p>
                {projects.isPending ? (
                    <div className="flex justify-center py-3">
                        <Spinner />
                    </div>
                ) : projects.error ? (
                    <ErrorNote error={projects.error} />
                ) : list.length === 0 ? (
                    <p className="px-1 py-2 text-sm text-muted-foreground">No projects yet.</p>
                ) : (
                    <div className="flex max-h-64 flex-col overflow-y-auto">
                        {list.map((project) => (
                            <label
                                key={project.id}
                                className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 text-sm hover:bg-muted"
                            >
                                <Checkbox
                                    checked={picked.includes(project.id)}
                                    onCheckedChange={(checked) => toggle(project.id, checked === true)}
                                />
                                <span className="truncate">{project.name}</span>
                            </label>
                        ))}
                    </div>
                )}
                {picked.length > 0 && (
                    <Button
                        variant="ghost"
                        size="xs"
                        className="mt-1"
                        onClick={() => onChange({ ...notify, new_ticket: { ...notify.new_ticket, projects: [] } })}
                    >
                        Use all projects
                    </Button>
                )}
            </PopoverContent>
        </Popover>
    );
}
