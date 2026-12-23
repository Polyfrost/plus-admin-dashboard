import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Repeat, SkipBack, Volume2 } from "lucide-react";
import { CosmeticEngine } from "@/vendor/plusrenderer/cosmetic.js";
import type { Renderer } from "@/vendor/plusrenderer/index.js";
import { startClock } from "@/vendor/plusrenderer/nameplate.js";
import type { RawIssue } from "@/lib/bundle-check";
import {
    PreviewPlayer,
    type EmoteSession,
    type Interaction,
    type PetSession,
    type WornCosmetic,
} from "@/vendor/plusrenderer/preview.js";
import skinUrl from "./steve.png";
import { issueText } from "@/lib/cosmetics-api";
import { hiddenSkin, presetCamera, type PreviewView } from "./autoCover";
import { captureSquare } from "./capture";
import { CustomColorControls, PulseButtons, control } from "./PreviewControls";
import { AnimateButton, CameraHint, IconButton, IconToggle, ORBIT_HELP, SPIN_SPEED, SaveCoverButton, ToolbarDivider, ViewToolbar, attachOrbit, canvasClass, inlineSelect, zoomView } from "./ViewControls";
import { OptionSelect } from "@/components/store/shared";
import { cn } from "@/lib/utils";
import { CUSTOM } from "./presets";
import { HOST_SIGNALS, isToggleSignal, manifestInfo, neutralSignal, paintOf, petOptions, slotBaseColors, type ManifestInfo } from "./manifest";

export const SESSION_KINDS = new Set(["emote", "pet"]);

type Session = EmoteSession | PetSession;
type Pick = Interaction | "auto" | "";

export function previewError(error: unknown): string {
    const issue = (error as { issues?: RawIssue[] } | null)?.issues?.find((i) => i.level === "error");
    if (issue) return issueText(issue);
    const message = String((error as Error | null)?.message ?? error).replace(/^preview: /, "");
    return message.charAt(0).toUpperCase() + message.slice(1);
}

const isPets = (session: Session): session is PetSession => "interactions" in session;

const signalLabel = (name: string) => name.replace(/^is_/, "").replace(/_/g, " ");

export function SessionPreview({
    renderer,
    files,
    kind,
    className,
    frozenAt,
    skipPlayer,
    signals,
    colorway,
    customColors,
    preset = CUSTOM,
    onCoverBlob,
    onAnimate,
    animating = false,
    onInfo,
    onUnavailable,
}: {
    renderer: Renderer;
    files: Record<string, Uint8Array>;
    kind: string;
    className: string;
    frozenAt: number | null;
    skipPlayer: boolean;
    signals?: Record<string, number>;
    colorway?: string | null;
    customColors?: Record<string, number>;
    preset?: string;
    onCoverBlob?: (blob: Blob, view: PreviewView) => void;
    onAnimate?: (view: PreviewView) => void;
    animating?: boolean;
    onInfo?: (info: ManifestInfo) => void;
    onUnavailable: (message: string) => void;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const skin = useRef<ImageBitmap | null>(null);
    const unavailable = useRef(onUnavailable);
    unavailable.current = onUnavailable;
    const infoCallback = useRef(onInfo);
    infoCallback.current = onInfo;
    const [player, setPlayer] = useState<PreviewPlayer | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [worn, setWorn] = useState<WornCosmetic | null>(null);
    const [info, setInfo] = useState<ManifestInfo | null>(null);
    const [error, setError] = useState("");
    const [slim, setSlim] = useState(false);
    const [spin, setSpin] = useState(false);
    const home = useRef<PreviewView["camera"] | null>(null);
    const [sound, setSound] = useState(false);
    const [loop, setLoop] = useState(true);
    const [pick, setPick] = useState<Pick>("");
    const [pickedColorway, setPickedColorway] = useState<string | null>(null);
    const [pickedCustom, setPickedCustom] = useState<Record<string, number>>({});
    const [toggled, setToggled] = useState<Record<string, number>>({});
    const clock = useRef<{ held: number | null; shift: number; live: () => number } | null>(null);
    clock.current ??= { held: null, shift: 0, live: startClock() };
    const activeColorway = colorway !== undefined ? colorway : pickedColorway;
    const activeCustom = customColors ?? pickedCustom;
    const customKey = JSON.stringify(activeCustom);
    const slotBases = useMemo(() => slotBaseColors(files, activeColorway), [files, activeColorway]);
    const paintInput = useRef({ colorway: activeColorway, custom: activeCustom });
    paintInput.current = { colorway: activeColorway, custom: activeCustom };

    useEffect(() => {
        let cancelled = false;
        let made: PreviewPlayer | null = null;
        (async () => {
            const image = await fetch(skinUrl).then((r) => r.blob()).then(createImageBitmap);
            if (cancelled) return;
            const created = await PreviewPlayer.create(canvas.current!, {
                engine: new CosmeticEngine(renderer.wasm),
                clock: () => {
                    const { held, shift, live } = clock.current!;
                    return held ?? live() + shift;
                },
                pixelRatio: 2,
                onError: (e) => setError(previewError(e)),
            });
            if (cancelled) {
                created.dispose();
                return;
            }
            made = created;
            skin.current = image;
            created.muted = true;
            created.camera.yaw = 30;
            created.start();
            setPlayer(created);
        })().catch((e) => !cancelled && unavailable.current(previewError(e)));
        return () => {
            cancelled = true;
            made?.dispose();
        };
    }, [renderer]);

    useEffect(() => {
        if (!player) return;
        setError("");
        setSession(null);
        setWorn(null);
        setInfo(null);
        setPick("");
        setToggled({});
        let petAsset: { free(): void } | null = null;
        try {
            let meta;
            if (kind === "pet") {
                player.setPlayers(skipPlayer ? [] : [{ skin: skin.current, slim }]);
                const parsed = player.parse(files);
                petAsset = parsed;
                const { colorway: picked, custom } = paintInput.current;
                const pets = player.showPet(parsed, petOptions(parsed.meta(), files, picked, custom));
                setSession(pets);
                meta = pets.metas[0];
            } else if (kind === "emote") {
                player.setPlayers([{ skin: skin.current, slim }]);
                const emote = player.playEmote(files, { loop });
                setSession(emote);
                meta = emote.meta;
            } else {
                player.setPlayers([{ skin: skipPlayer ? hiddenSkin() : skin.current, slim }]);
                const item = player.wear(files);
                setWorn(item);
                meta = item.meta;
            }
            home.current = { ...player.focus() };
            const found = manifestInfo(meta, files);
            setInfo(found);
            infoCallback.current?.(found);
        } catch (e) {
            setError(previewError(e));
        }
        return () => {
            player.clearEmote();
            player.clearPets();
            player.clearWorn();
            petAsset?.free();
        };
    }, [player, files, kind]);

    useEffect(() => {
        if (!player) return;
        if (kind === "pet") {
            player.setPlayers(skipPlayer ? [] : [{ skin: skin.current, slim }]);
            player.focus();
        } else {
            player.setSkin(skipPlayer && kind !== "emote" ? hiddenSkin() : skin.current, { index: 0, slim });
        }
    }, [player, kind, slim, skipPlayer]);

    useEffect(() => {
        if (!player || !info || preset === CUSTOM) return;
        const shown = skipPlayer && kind !== "emote" ? hiddenSkin() : skin.current;
        try {
            const view = presetCamera(player.canvas, player.focus(), preset, skipPlayer, (camera, hidePlayer) => {
                Object.assign(player.camera, camera);
                player.setSkin(hidePlayer ? hiddenSkin() : shown, { index: 0 });
                player.render();
            });
            // Framed standing still, so leave room to move.
            if (kind === "emote") view.distance *= 1.25;
            home.current = { ...player.camera, ...view };
            Object.assign(player.camera, home.current);
        } catch {
            // Nothing on screen to frame yet, so the plain view stays.
        } finally {
            player.setSkin(shown, { index: 0 });
        }
    }, [player, info, preset, skipPlayer, kind]);

    useEffect(() => {
        if (player) player.muted = !sound;
    }, [player, sound]);

    const resetView = () => {
        if (player && home.current) Object.assign(player.camera, home.current);
    };
    const zoom = (factor: number) => {
        if (player) zoomView(player.camera, factor);
    };

    useEffect(() => {
        if (!player) return;
        return attachOrbit(player.canvas, () => player.camera, resetView);
        // resetView only reads refs and `player`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [player]);

    useEffect(() => {
        if (!player || !spin) return;
        let frame = 0;
        let last: number | null = null;
        const turn = (ms: number) => {
            if (last !== null) player.camera.yaw = ((player.camera.yaw + ((ms - last) / 1000) * SPIN_SPEED + 540) % 360) - 180;
            last = ms;
            frame = requestAnimationFrame(turn);
        };
        frame = requestAnimationFrame(turn);
        return () => cancelAnimationFrame(frame);
    }, [player, spin]);

    useEffect(() => {
        if (session) session.loop = loop;
    }, [session, loop]);

    useEffect(() => {
        if (session && isPets(session)) session.setPaint(paintOf(session.metas[0], activeColorway, activeCustom));
        if (!worn) return;
        const paint = paintOf(worn.meta, activeColorway, activeCustom);
        worn.setColorway(paint.colorway);
        worn.setCustom(paint.custom);
    }, [worn, session, activeColorway, customKey]);

    const signalKey = JSON.stringify({ ...signals, ...toggled });
    useEffect(() => {
        player?.setSignals({ ...signals, ...toggled });
    }, [player, signalKey]);

    useEffect(() => {
        if (!session) return;
        if (frozenAt != null) session.seek(frozenAt);
        else if (!session.playing) session.play();
    }, [session, frozenAt]);

    useEffect(() => {
        const held = clock.current!;
        if (!player || !worn || frozenAt == null) {
            if (held.held !== null) {
                held.shift = held.held - held.live();
                held.held = null;
            }
            return;
        }
        held.held = player.clock.now();
        player.setPlayers(player.players.map(({ skin, slim }) => ({ skin, slim })));
        player.render();
        held.held += frozenAt;
    }, [player, worn, frozenAt, slim]);

    const choose = (next: Pick) => {
        if (!player || !session || !isPets(session)) return;
        session.setInteraction(next || null);
        player.focus();
        if (frozenAt != null) session.seek(frozenAt);
        setPick(next);
    };

    const pulse = (event: number) => player?.pulse(event);

    const fire = (name: string) => {
        if (player && !player.fire(name)) setError(`Nothing plays "${name}" here`);
    };

    const view = (): PreviewView => ({ camera: { ...player!.camera }, slim });
    const saveCover = () => {
        if (!player || !onCoverBlob) return;
        player.render();
        const from = view();
        captureSquare(player.canvas).then((blob) => onCoverBlob(blob, from), (e) => setError(previewError(e)));
    };

    const signalValue = (name: string) => toggled[name] ?? signals?.[name] ?? neutralSignal(name);
    const setSignal = (name: string, value: number) => setToggled((all) => ({ ...all, [name]: value }));
    const signalControl = (name: string) =>
        isToggleSignal(name) ? (
            <label key={name} className="flex items-center gap-1">
                <input
                    type="checkbox"
                    checked={signalValue(name) > 0}
                    onChange={(e) => setSignal(name, e.target.checked ? 1 : 0)}
                    className="accent-primary"
                />
                {signalLabel(name)}
            </label>
        ) : (
            <label key={name} className="flex items-center gap-1">
                {signalLabel(name)}
                <input
                    type="number"
                    step={0.1}
                    value={signalValue(name)}
                    onChange={(e) => setSignal(name, Number(e.target.value) || 0)}
                    className="w-16 rounded-md border border-input bg-transparent px-1 py-0.5 text-foreground dark:bg-input/30"
                />
            </label>
        );
    const readSignals = info?.signals ?? [];
    const otherSignals = HOST_SIGNALS.filter((name) => !readSignals.includes(name));

    const pets = session && isPets(session) ? session : null;
    const timed = session && (Number.isFinite(session.length) || ("known" in session && Number.isFinite(session.known)));

    return (
        <div className="flex flex-col gap-2">
            <canvas ref={canvas} tabIndex={0} role="img" aria-label={ORBIT_HELP} className={cn(className, canvasClass)} />
            <ViewToolbar
                spin={spin}
                onSpin={setSpin}
                onZoom={zoom}
                onReset={resetView}
                slim={slim}
                onSlim={kind !== "pet" ? setSlim : undefined}
            >
                <IconToggle label="Sound" pressed={sound} onPressedChange={setSound}>
                    <Volume2 />
                </IconToggle>
                {session && timed && (
                    <>
                        <ToolbarDivider />
                        <Transport session={session} length={Number.isFinite(session.length) ? session.length : 0} />
                    </>
                )}
                {session && !pets && (
                    <IconToggle label="Repeat" pressed={loop} onPressedChange={setLoop}>
                        <Repeat />
                    </IconToggle>
                )}
                {onCoverBlob && <SaveCoverButton onClick={saveCover} />}
                {onAnimate && player && <AnimateButton onClick={() => onAnimate(view())} busy={animating} />}
            </ViewToolbar>
            <CameraHint />
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                {pets && (
                    <label className="flex items-center gap-1">
                        Interaction
                        <OptionSelect<Pick>
                            value={pick}
                            onChange={choose}
                            options={[
                                { value: "", label: "Idle" },
                                { value: "auto", label: "Auto" },
                                ...pets.interactions.map((name) => ({ value: name, label: name })),
                            ]}
                            size="sm"
                            className={inlineSelect}
                        />
                        {pick === "auto" && <span>{pets.interaction ? `picked ${pets.interaction}` : "nothing fits"}</span>}
                    </label>
                )}
                {(worn || pets) && info && info.colorways.length > 0 && colorway === undefined && (
                    <label className="flex items-center gap-1">
                        Colorway
                        <OptionSelect
                            value={pickedColorway ?? ""}
                            onChange={(name) => setPickedColorway(name || null)}
                            options={[{ value: "", label: "Default" }, ...info.colorways.map((name) => ({ value: name, label: name }))]}
                            size="sm"
                            className={inlineSelect}
                        />
                    </label>
                )}
                {(worn || pets) && info && customColors === undefined && (
                    <CustomColorControls slots={info.customSlots} values={pickedCustom} bases={slotBases} onChange={setPickedCustom} />
                )}
                {info && <PulseButtons onPulse={pulse} />}
                {readSignals.map(signalControl)}
                {info?.effects.map((name) => (
                    <button key={name} type="button" onClick={() => fire(name)} className={control}>
                        Play {name}
                    </button>
                ))}
                {error && (
                    <span role="alert" className="text-destructive">
                        {error}
                    </span>
                )}
            </div>
            {info && (
                <details className="text-xs text-muted-foreground">
                    <summary className="w-fit cursor-pointer rounded select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                        {readSignals.length ? "More signals" : "Signals"}
                    </summary>
                    <div className="mt-2 flex flex-wrap items-center gap-3">{otherSignals.map(signalControl)}</div>
                </details>
            )}
        </div>
    );
}

function Transport({ session, length }: { session: Session; length: number }) {
    const range = useRef<HTMLInputElement>(null);
    const clock = useRef<HTMLSpanElement>(null);
    const [playing, setPlaying] = useState(session.playing);

    useEffect(() => {
        let frame = 0;
        const tick = () => {
            setPlaying(session.playing);
            const input = range.current;
            const span = "known" in session ? Math.max(length, session.known) : length;
            if (input && input.max !== String(span)) input.max = String(span);
            if (input && document.activeElement !== input) input.value = String(session.time);
            if (clock.current) clock.current.textContent = `${session.time.toFixed(2)} / ${span.toFixed(2)} s`;
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [session, length]);

    return (
        <>
            <IconButton label={playing ? "Pause" : "Play"} onClick={() => (playing ? session.pause() : session.play())}>
                {playing ? <Pause /> : <Play />}
            </IconButton>
            <IconButton label="Play from the start" onClick={() => session.restart()}>
                <SkipBack />
            </IconButton>
            <input
                ref={range}
                type="range"
                min={0}
                max={length}
                step={0.01}
                defaultValue={0}
                onInput={(e) => session.seek(Number(e.currentTarget.value))}
                aria-label="Time"
                className="w-32 accent-primary"
            />
            <span ref={clock} className="tabular-nums" />
        </>
    );
}
