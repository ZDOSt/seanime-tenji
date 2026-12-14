import { useUpdateContinuityWatchHistoryItem } from "@/api/hooks/continuity.hooks"
import { animeEntryPlaybackIntentAtom, createAnimeEntryPlaybackIntent } from "@/atoms/anime-entry.atoms"
import { DESKTOP } from "@/components/desktop/desktop-theme"
import { chapterMarkers, parseMpvChapters, type MpvChapter } from "@/lib/player/mpv-chapters"
import { isReportableProgress, shouldReportProgress } from "@/lib/player/progress-reporter"
import { nextEpisodeIntent, nextEpisodeNumberAfter } from "@/lib/player/next-episode-intent"
import { mpvTrackPropertyValue, parseMpvTrackList, type MpvTrack } from "@/lib/player/mpv-tracks"
import { useActivePlaybackSource } from "@/lib/player/session"
import { MpvPrismVideo, useMpvPrismEvent, useMpvPrismPlayer } from "@mpv-prism/react"
import { router } from "expo-router"
import { useSetAtom } from "jotai"
import * as React from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"

/**
 * Desktop playback: the same libmpv engine Tenji uses on Android, rendered into the window by mpv-prism instead of
 * an Android view. Controls are mouse/keyboard first (space, arrows, escape) with a slim overlay for the rest.
 */
const controlButtonStyle = {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.12)",
} as const

// Stable identities: useMpvPrismPlayer re-runs (and destroys/recreates the player) whenever the `mpv` object identity
// changes, so the config must never be an inline literal.
const DESKTOP_MPV_CONFIG = {
    options: {
        // Same baseline Denshi's reference player uses for this engine.
        "keep-open": "yes",
        "hwdec": "auto-safe",
    },
    observe: [
        "chapter-list",
        "hwdec-current",
        "video-bitrate",
        "audio-bitrate",
        "estimated-vf-fps",
        "display-fps",
    ],
} as const
const DESKTOP_MPV_PLAYER_ID = "seanime-desktop-active"

export function DesktopMpvPlayer({ onFatal, onRequestExternal }: { onFatal?: (message: string) => void, onRequestExternal?: () => void } = {}) {
    const source = useActivePlaybackSource()
    const player = useMpvPrismPlayer({
        playerId: DESKTOP_MPV_PLAYER_ID,
        destroyOnUnmount: true,
        mpv: DESKTOP_MPV_CONFIG as any,
    })
    const [position, setPosition] = React.useState(0)
    const [duration, setDuration] = React.useState(0)
    const [paused, setPaused] = React.useState(true)
    const [error, setError] = React.useState<string | null>(null)
    const [timedOut, setTimedOut] = React.useState(false)
    const fatalReported = React.useRef(false)
    React.useEffect(() => {
        if (fatalReported.current) return
        if (!error && !timedOut) return
        fatalReported.current = true
        onFatal?.(error ?? "mpv did not start")
    }, [error, timedOut, onFatal])

    const desktop = typeof window !== "undefined" ? (window as any).seanimeDesktop as { openLogs?: () => Promise<unknown>; toggleFullscreen?: () => Promise<unknown>; setKeepAwake?: (keepAwake: boolean) => Promise<unknown>; openExternalPlayer?: (payload: { url: string, headers?: string }) => Promise<unknown> } | undefined : undefined

    // Surface every renderer failure in the shell log and show the real mpv-prism error instead of a generic one.
    React.useEffect(() => {
        const desktopLog = (window as any).seanimeDesktop as { log?: (level: string, message: string) => Promise<unknown> } | undefined
        const describe = (value: unknown) => value instanceof Error ? `${value.message}\n${value.stack ?? ""}` : String(value)
        const onRejection = (event: PromiseRejectionEvent) => {
            const message = describe(event.reason)
            void desktopLog?.log?.("rejection", message)
            if (/mpv-prism/i.test(message) && !/has been destroyed/i.test(message)) setError(message)
        }
        const onError = (event: ErrorEvent) => {
            const message = `${event.message} (${event.filename}:${event.lineno})`
            void desktopLog?.log?.("error", message)
            if (/mpv-prism/i.test(message) && !/has been destroyed/i.test(message)) setError(message)
        }
        window.addEventListener("unhandledrejection", onRejection)
        window.addEventListener("error", onError)
        return () => {
            window.removeEventListener("unhandledrejection", onRejection)
            window.removeEventListener("error", onError)
        }
    }, [])

    // Watching a video should keep the display awake; the shell owns the powerSaveBlocker.
    React.useEffect(() => {
        if (!desktop?.setKeepAwake) return
        void desktop.setKeepAwake(true)
        return () => { void desktop.setKeepAwake?.(false) }
    }, [desktop?.setKeepAwake])

    React.useEffect(() => {
        if (player) return
        const timer = setTimeout(() => setTimedOut(true), 12000)
        return () => clearTimeout(timer)
    }, [player])
    const [showControls, setShowControls] = React.useState(true)
    const hideTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    const loadedRef = React.useRef<string | null>(null)

    useMpvPrismEvent(player, "position", event => {
        const next = event.position ?? 0
        setPosition(next)
        const mediaId = source?.mediaId
        const episodeNumber = source?.episodeNumber
        const now = Date.now()
        if (isReportableProgress(mediaId, episodeNumber, next, duration) && shouldReportProgress(lastProgressReport.current, now)) {
            lastProgressReport.current = now
            updateWatchHistory({ options: { mediaId: Number(mediaId), episodeNumber: Number(episodeNumber), currentTime: next, duration, kind: "mediastream", ...({ show: source?.media ? JSON.stringify(source.media) : undefined } as any) } as any })
        }
    })
    useMpvPrismEvent(player, "duration", event => setDuration(event.duration ?? 0))
    useMpvPrismEvent(player, "paused", event => setPaused(event.paused ?? true))
    useMpvPrismEvent(player, "error", event => {
        const message = event.message ?? "Playback failed"
        // "player has been destroyed" is lifecycle noise from a replaced instance, not a playback failure.
        if (/has been destroyed/i.test(message)) {
            void (window as any).seanimeDesktop?.log?.("lifecycle", message)
            return
        }
        void (window as any).seanimeDesktop?.log?.("player-error", message)
        setError(message)
    })

    React.useEffect(() => {
        if (!player || !source?.url || loadedRef.current === source.id) return
        void (window as any).seanimeDesktop?.log?.("player", `creating player for ${source.id}`)
        loadedRef.current = source.id
        void (async () => {
            try {
                if (source.headers && Object.keys(source.headers).length) {
                    const value = Object.entries(source.headers).map(([key, v]) => `${key}: ${v}`).join(",")
                    await player.setProperty("http-header-fields", value)
                }
                chaptersLoaded.current = false
                setChapters([])
                void (window as any).seanimeDesktop?.log?.("player", `loading ${source.url}`)
                await player.load(source.url)
                await player.play()
            } catch (e) {
                const message = e instanceof Error ? e.message : String(e)
                void (window as any).seanimeDesktop?.log?.("load-error", message)
                if (!/has been destroyed/i.test(message)) setError(message)
            }
        })()
    }, [player, source?.id, source?.url])

    const togglePlayback = React.useCallback(() => {
        if (!player) return
        void (paused ? player.play() : player.pause())
    }, [player, paused])

    const seekBy = React.useCallback((delta: number) => {
        if (!player) return
        void player.seek(Math.max(0, position + delta))
    }, [player, position])

    const [volume, setVolume] = React.useState(100)
    const [muted, setMuted] = React.useState(false)
    const [speed, setSpeed] = React.useState(1)
    const [barWidth, setBarWidth] = React.useState(0)

    const seekTo = React.useCallback((fraction: number) => {
        if (!player || duration <= 0) return
        void player.seek(Math.max(0, Math.min(1, fraction)) * duration)
    }, [player, duration])

    const changeVolume = React.useCallback((delta: number) => {
        setVolume(current => {
            const next = Math.max(0, Math.min(100, current + delta))
            void player?.setProperty("volume", next)
            return next
        })
    }, [player])

    const toggleMute = React.useCallback(() => {
        setMuted(current => {
            void player?.setProperty("mute", !current)
            return !current
        })
    }, [player])

    const cycleSpeed = React.useCallback(() => {
        const speeds = [1, 1.25, 1.5, 2, 0.75]
        setSpeed(current => {
            const next = speeds[(speeds.indexOf(current) + 1) % speeds.length]
            void player?.setProperty("speed", next)
            return next
        })
    }, [player])

    const [audioTracks, setAudioTracks] = React.useState<MpvTrack[]>([])
    const [subtitleTracks, setSubtitleTracks] = React.useState<MpvTrack[]>([])
    const [currentAudio, setCurrentAudio] = React.useState<number | null>(null)
    const [currentSub, setCurrentSub] = React.useState<number | null>(null)
    const [menu, setMenu] = React.useState<"audio" | "sub" | null>(null)
    const [ended, setEnded] = React.useState(false)
    const [chapters, setChapters] = React.useState<MpvChapter[]>([])
    const chaptersLoaded = React.useRef(false)

    React.useEffect(() => {
        if (!player || duration <= 0 || chaptersLoaded.current) return
        chaptersLoaded.current = true
        void (async () => {
            try {
                setChapters(parseMpvChapters(await player.getProperty<unknown>("chapter-list")))
            } catch {
                // No chapter list is a normal outcome (most streams have none).
            }
        })()
    }, [player, duration])

    const stepChapter = React.useCallback((direction: 1 | -1) => {
        void player?.command(["add", "chapter", direction])
    }, [player])
    const setPlaybackIntent = useSetAtom(animeEntryPlaybackIntentAtom)
    const { mutate: updateWatchHistory } = useUpdateContinuityWatchHistoryItem({ muteError: true })
    const lastProgressReport = React.useRef(0)

    const nextEpisodeNumber = React.useMemo(
        () => nextEpisodeNumberAfter(source?.episodes as { episodeNumber: number, type?: string }[] | undefined, source?.episodeNumber),
        [source?.episodes, source?.episodeNumber],
    )
    const nextIntent = React.useMemo(
        () => source ? nextEpisodeIntent(source.nextEpisodeAction, source.mediaId, nextEpisodeNumber) : null,
        [source?.nextEpisodeAction, source?.mediaId, nextEpisodeNumber],
    )

    const playNextEpisode = React.useCallback(() => {
        if (!nextIntent) return
        setPlaybackIntent(createAnimeEntryPlaybackIntent({
            kind: nextIntent.kind,
            mediaId: nextIntent.mediaId,
            episodeNumber: nextIntent.episodeNumber,
        }))
        router.replace({
            pathname: "/(app)/entry/anime/[id]",
            params: { id: String(nextIntent.mediaId), initialView: nextIntent.entryView },
        } as any)
    }, [nextIntent, setPlaybackIntent])

    useMpvPrismEvent(player, "ended", event => {
        if (event.error) setError(event.error)
        else setEnded(true)
    })

    const replay = React.useCallback(() => {
        setEnded(false)
        void (async () => {
            await player?.seek(0)
            await player?.play()
        })()
    }, [player])

    useMpvPrismEvent(player, "tracks", event => {
        const parsed = parseMpvTrackList(event.tracks)
        setAudioTracks(parsed.filter(track => track.kind === "audio"))
        setSubtitleTracks(parsed.filter(track => track.kind === "sub"))
    })
    useMpvPrismEvent(player, "trackSelection", event => {
        if (event.kind === "audio") setCurrentAudio(typeof event.id === "number" ? event.id : null)
        if (event.kind === "subtitle") setCurrentSub(typeof event.id === "number" ? event.id : null)
    })

    const pickAudio = React.useCallback((id: number) => {
        setCurrentAudio(id)
        setMenu(null)
        // Use the dedicated track selector: setProperty("aid", number) is sent as a double and mpv rejects it.
        void player?.selectTrack("audio", id as any)
    }, [player])

    const pickSubtitle = React.useCallback((id: number | null) => {
        setCurrentSub(id)
        setMenu(null)
        void player?.selectTrack("subtitle", (id ?? "no") as any)
    }, [player])

    const audioLabel = audioTracks.find(track => track.id === currentAudio)?.label ?? "Audio"
    const subtitleLabel = currentSub === null
        ? "Subs off"
        : subtitleTracks.find(track => track.id === currentSub)?.label ?? "Subs"
    const toggleFullscreen = React.useCallback(() => {
        if (desktop?.toggleFullscreen) void desktop.toggleFullscreen()
        else void player?.command(["cycle", "fullscreen"])
    }, [desktop, player])

    const close = React.useCallback(() => {
        void player?.stop()
        router.back()
    }, [player])

    React.useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === " " || event.key === "k") {
                event.preventDefault()
                togglePlayback()
            } else if (event.key === "ArrowRight") seekBy(10)
            else if (event.key === "ArrowLeft") seekBy(-10)
            else if (event.key === "ArrowUp") changeVolume(5)
            else if (event.key === "ArrowDown") changeVolume(-5)
            else if (event.key === "m") toggleMute()
            else if (event.key === "v") setMenu(current => current === "audio" ? null : "audio")
            else if (event.key === "c") setMenu(current => current === "sub" ? null : "sub")
            else if (event.key === "f") toggleFullscreen()
            else if (event.key === "Escape") close()
            setShowControls(true)
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [togglePlayback, seekBy, close, player, changeVolume, toggleMute, toggleFullscreen])

    React.useEffect(() => {
        if (hideTimer.current) clearTimeout(hideTimer.current)
        hideTimer.current = setTimeout(() => setShowControls(false), 2500)
        return () => { if (hideTimer.current) clearTimeout(hideTimer.current) }
    }, [showControls, position])

    const format = (seconds: number) => {
        const s = Math.max(0, Math.floor(seconds))
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
    }
    const title = source?.media?.title?.userPreferred ?? "Playback"
    const episode = source?.episode?.episodeNumber ? `Episode ${source.episode.episodeNumber}` : ""

    return (
        <View style={{ flex: 1, backgroundColor: "#000" }}>
            <View style={{ flex: 1 }} onPointerMove={() => setShowControls(true)}>
                {player ? (
                    <MpvPrismVideo
                        player={player}
                        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" } as any}
                        fit="contain"
                        frameTransport="auto"
                        presentationMode="canvas"
                        lowLatency
                        overlayStyle={{ pointerEvents: "auto", zIndex: "auto" } as any}
                    />
                ) : (
                    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                        <ActivityIndicator color={DESKTOP.accent} />
                    </View>
                )}
                {(error || timedOut) ? (
                    <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ color: "#fff", fontSize: 18, marginBottom: 12 }}>Playback error</Text>
                        <Text style={{ color: "#bbb", maxWidth: 640, textAlign: "center" }}>
                            {error ?? "The mpv player did not start. The GPU may not support the required frame sharing."}
                        </Text>
                        <View style={{ flexDirection: "row", gap: 12, marginTop: 18 }}>
                            <Pressable accessibilityRole="button" onPress={() => window.location.reload()} style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: DESKTOP.accent }}>
                                <Text style={{ color: "#fff", fontWeight: "700" }}>Retry</Text>
                            </Pressable>
                            {onRequestExternal ? (
                                <Pressable accessibilityRole="button"
                                    onPress={onRequestExternal}
                                    style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}
                                >
                                    <Text style={{ color: "#fff", fontWeight: "700" }}>Play externally</Text>
                                </Pressable>
                            ) : null}
                            {desktop?.openLogs ? (
                                <Pressable accessibilityRole="button" onPress={() => void desktop.openLogs?.()} style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                                    <Text style={{ color: "#fff", fontWeight: "700" }}>Open logs</Text>
                                </Pressable>
                            ) : null}
                        </View>
                    </View>
                ) : null}
                {showControls ? (
                    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 24, backgroundColor: "rgba(0,0,0,0.55)" }}>
                        <View
                            onLayout={event => setBarWidth(event.nativeEvent.layout.width)}
                            onPointerDown={(event: any) => {
                                const x = event.nativeEvent.offsetX ?? event.nativeEvent.locationX ?? 0
                                if (barWidth > 0) seekTo(x / barWidth)
                            }}
                            style={{ height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.2)", marginBottom: 14, justifyContent: "center" }}
                        >
                            <View style={{ width: `${duration > 0 ? Math.min(100, (position / duration) * 100) : 0}%`, height: 8, borderRadius: 4, backgroundColor: DESKTOP.accent }} />
                            {chapterMarkers(chapters, duration).map(fraction => (
                                <View
                                    key={fraction}
                                    style={{ position: "absolute", left: `${fraction * 100}%`, top: 0, bottom: 0, width: 2, backgroundColor: "rgba(255,255,255,0.55)" }}
                                />
                            ))}
                        </View>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                            <Pressable accessibilityRole="button" onPress={togglePlayback} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 18 }}>{paused ? "▶" : "❚❚"}</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={() => seekBy(-10)} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>-10s</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={() => seekBy(10)} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>+10s</Text>
                            </Pressable>
                            {chapters.length > 1 ? (
                                <>
                                    <Pressable accessibilityRole="button" onPress={() => stepChapter(-1)} style={controlButtonStyle}>
                                        <Text style={{ color: "#fff", fontSize: 13 }}>Ch-</Text>
                                    </Pressable>
                                    <Pressable accessibilityRole="button" onPress={() => stepChapter(1)} style={controlButtonStyle}>
                                        <Text style={{ color: "#fff", fontSize: 13 }}>Ch+</Text>
                                    </Pressable>
                                </>
                            ) : null}
                            <Text style={{ color: "#fff", fontVariant: ["tabular-nums"], fontSize: 13 }}>{format(position)} / {format(duration)}</Text>
                            <Text style={{ color: "#fff", flex: 1, fontSize: 13 }} numberOfLines={1}>{title}{episode ? ` · ${episode}` : ""}</Text>
                            <Pressable accessibilityRole="button" onPress={() => setMenu(current => current === "audio" ? null : "audio")} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }} numberOfLines={1}>{audioLabel}</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={() => setMenu(current => current === "sub" ? null : "sub")} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }} numberOfLines={1}>{subtitleLabel}</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={cycleSpeed} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>{speed}x</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={() => changeVolume(-10)} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>Vol-</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={() => changeVolume(10)} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>Vol+</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={toggleMute} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>{muted ? "Muted" : "Mute"}</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={toggleFullscreen} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>Fullscreen</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={close} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>Close</Text>
                            </Pressable>
                        </View>
                    </View>
                ) : null}
                {ended ? (
                    <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.72)" }}>
                        <Text style={{ color: "#fff", fontSize: 20, fontWeight: "800", marginBottom: 10 }}>Playback finished</Text>
                        <Text style={{ color: "#bbb", marginBottom: 20 }}>{title}{episode ? ` · ${episode}` : ""}</Text>
                        <View style={{ flexDirection: "row", gap: 12 }}>
                            {nextIntent ? (
                                <Pressable accessibilityRole="button" onPress={playNextEpisode} style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: DESKTOP.accent }}>
                                    <Text style={{ color: "#fff", fontWeight: "700" }}>{`Next episode${nextEpisodeNumber ? ` ${nextEpisodeNumber}` : ""}`}</Text>
                                </Pressable>
                            ) : null}
                            <Pressable accessibilityRole="button" onPress={replay} style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: nextIntent ? "rgba(255,255,255,0.12)" : DESKTOP.accent }}>
                                <Text style={{ color: "#fff", fontWeight: "700" }}>Replay</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button" onPress={close} style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                                <Text style={{ color: "#fff", fontWeight: "700" }}>Back to anime</Text>
                            </Pressable>
                        </View>
                    </View>
                ) : null}
                {menu ? (
                    <View style={{ position: "absolute", right: 24, bottom: 96, minWidth: 260, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(20,20,24,0.96)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }}>
                        <Text style={{ color: "#8b8b98", fontSize: 11, fontWeight: "700", paddingHorizontal: 14, paddingVertical: 6 }}>
                            {menu === "audio" ? "AUDIO TRACK" : "SUBTITLE TRACK"}
                        </Text>
                        {(menu === "audio" ? audioTracks : subtitleTracks).map(track => (
                            <Pressable accessibilityRole="button"
                                key={track.id}
                                onPress={() => menu === "audio" ? pickAudio(track.id) : pickSubtitle(track.id)}
                                style={{ paddingHorizontal: 14, paddingVertical: 9, backgroundColor: (menu === "audio" ? currentAudio : currentSub) === track.id ? "rgba(109,92,240,0.28)" : "transparent" }}
                            >
                                <Text style={{ color: "#fff", fontSize: 13 }}>{track.label}{track.codec ? ` · ${track.codec}` : ""}</Text>
                            </Pressable>
                        ))}
                        {menu === "sub" ? (
                            <Pressable accessibilityRole="button" onPress={() => pickSubtitle(null)} style={{ paddingHorizontal: 14, paddingVertical: 9, backgroundColor: currentSub === null ? "rgba(109,92,240,0.28)" : "transparent" }}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>Off</Text>
                            </Pressable>
                        ) : null}
                        {(menu === "audio" ? audioTracks : subtitleTracks).length === 0 ? (
                            <Text style={{ color: "#8b8b98", fontSize: 12, paddingHorizontal: 14, paddingVertical: 9 }}>No tracks reported yet</Text>
                        ) : null}
                    </View>
                ) : null}
            </View>
        </View>
    )
}
