import { useUpdateAnimeEntryProgress } from "@/api/hooks/anime_entries.hooks"
import { useUpdateContinuityWatchHistoryItem } from "@/api/hooks/continuity.hooks"
import { animeEntryPlaybackIntentAtom, createAnimeEntryPlaybackIntent } from "@/atoms/anime-entry.atoms"
import { DESKTOP } from "@/components/desktop/desktop-theme"
import { AUDIO_DELAY_STEP, SUBTITLE_DELAY_STEP, SUBTITLE_FONT_SIZE_OPTIONS } from "@/components/features/player/constants"
import { useSkipData } from "@/components/features/player/hooks/use-skip-data"
import { chapterMarkers, parseMpvChapters, type MpvChapter } from "@/lib/player/mpv-chapters"
import { getPlayerPreferences, usePlayerPreferences } from "@/lib/player/player-preferences"
import { isReportableProgress, shouldReportProgress } from "@/lib/player/progress-reporter"
import { isEpisodeComplete } from "@/lib/player/episode-completion"
import { nextEpisodeIntent, nextEpisodeNumberAfter } from "@/lib/player/next-episode-intent"
import { mpvTrackPropertyValue, parseMpvTrackList, type MpvTrack } from "@/lib/player/mpv-tracks"
import { useActivePlaybackSource } from "@/lib/player/session"
import { MpvPrismVideo, useMpvPrismEvent, useMpvPrismPlayer } from "@mpv-prism/react"
import { router } from "expo-router"
import { useSetAtom } from "jotai"
import * as React from "react"
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native"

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
    const [prefs, updatePrefs] = usePlayerPreferences()
    const [subDelay, setSubDelay] = React.useState(prefs.subtitleDelay)
    const [audioDelay, setAudioDelay] = React.useState(prefs.audioDelay)
    const [subSize, setSubSize] = React.useState(prefs.subtitleFontSize)
    const [settingsOpen, setSettingsOpen] = React.useState(false)
    const [episodesOpen, setEpisodesOpen] = React.useState(false)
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
                // Apply the shared player preferences the same way Tenji's TV/phone player does at load.
                const p = getPlayerPreferences()
                setSubDelay(p.subtitleDelay)
                setAudioDelay(p.audioDelay)
                setSubSize(p.subtitleFontSize)
                setSpeed(p.speed)
                try {
                    if (p.preferredAudioLanguages) await player.setProperty("alang", p.preferredAudioLanguages)
                    if (p.preferredSubtitleLanguages) await player.setProperty("slang", p.preferredSubtitleLanguages)
                    await player.setProperty("sub-delay", p.subtitleDelay)
                    await player.setProperty("audio-delay", p.audioDelay)
                    await player.setProperty("sub-font-size", p.subtitleFontSize)
                    await player.setProperty("speed", p.speed)
                } catch { /* option not supported by this libmpv build */ }
                chaptersLoaded.current = false
                setChapters([])
                void (window as any).seanimeDesktop?.log?.("player", `loading ${source.url}`)
                await player.load(source.url)
                await player.play()
                if (!p.showSubtitles) {
                    try { await player.selectTrack("subtitle", "no" as any) } catch { /* no subtitle track */ }
                }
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

    const [stats, setStats] = React.useState<Record<string, unknown>>({})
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

    React.useEffect(() => {
        if (!player || !prefs.showStats) return
        let cancelled = false
        const read = async () => {
            try {
                const names = ["width", "height", "hwdec-current", "estimated-vf-fps", "display-fps", "video-bitrate", "audio-bitrate", "vo-configured"]
                const values = await Promise.all(names.map(name => player.getProperty<unknown>(name).catch(() => null)))
                if (cancelled) return
                const next: Record<string, unknown> = {}
                names.forEach((name, index) => { next[name] = values[index] })
                setStats(next)
            } catch { /* property not available */ }
        }
        void read()
        const timer = setInterval(() => { void read() }, 1000)
        return () => { cancelled = true; clearInterval(timer) }
    }, [player, prefs.showStats])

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

    const seekToPlaybackTime = React.useCallback((time: number) => {
        void player?.seek(Math.max(0, time))
    }, [player])
    const playbackStatus = player ? (duration > 0 ? "ready" : "buffering") : "loading"
    const { skipData, showSkipIntro, showSkipOutro } = useSkipData({
        source: source as any,
        chapters: chapters as any,
        duration,
        currentTime: position,
        status: playbackStatus as any,
        autoSkipOpEd: prefs.autoSkipOpEd,
        playerSeekTo: seekToPlaybackTime,
    })

    const changeSubDelay = React.useCallback((delta: number) => {
        setSubDelay(previous => {
            const next = Math.round((previous + delta) * 100) / 100
            void player?.setProperty("sub-delay", next)
            updatePrefs({ subtitleDelay: next })
            return next
        })
    }, [player, updatePrefs])
    const changeAudioDelay = React.useCallback((delta: number) => {
        setAudioDelay(previous => {
            const next = Math.round((previous + delta) * 100) / 100
            void player?.setProperty("audio-delay", next)
            updatePrefs({ audioDelay: next })
            return next
        })
    }, [player, updatePrefs])
    const cycleSubtitleSize = React.useCallback(() => {
        setSubSize(previous => {
            const index = SUBTITLE_FONT_SIZE_OPTIONS.indexOf(previous)
            const next = SUBTITLE_FONT_SIZE_OPTIONS[(index + 1) % SUBTITLE_FONT_SIZE_OPTIONS.length]
            void player?.setProperty("sub-font-size", next)
            updatePrefs({ subtitleFontSize: next })
            return next
        })
    }, [player, updatePrefs])
    const setPlaybackIntent = useSetAtom(animeEntryPlaybackIntentAtom)
    const { mutate: updateWatchHistory } = useUpdateContinuityWatchHistoryItem({ muteError: true })
    const lastProgressReport = React.useRef(0)
    const { mutate: updateAnimeProgress } = useUpdateAnimeEntryProgress(source?.mediaId, source?.episodeNumber ?? 0, false)
    const completionSyncedFor = React.useRef<string | null>(null)
    React.useEffect(() => {
        if (!source || completionSyncedFor.current === source.id) return
        if (!isEpisodeComplete(position, duration, ended)) return
        completionSyncedFor.current = source.id
        updateAnimeProgress({
            mediaId: source.mediaId,
            malId: source.media?.idMal,
            episodeNumber: source.episodeNumber,
            totalEpisodes: source.media?.episodes || 0,
        })
    }, [source, position, duration, ended, updateAnimeProgress])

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

    const previousEpisodeNumber = React.useMemo(() => {
        const episodes = (source?.episodes as { episodeNumber: number, type?: string }[] | undefined) ?? []
        const current = source?.episodeNumber
        if (!episodes.length || !current) return null
        const numbers = episodes
            .filter(episode => (episode.type ?? "main") === "main")
            .map(episode => episode.episodeNumber)
            .filter(number => Number.isFinite(number) && number < current)
            .sort((a, b) => b - a)
        return numbers.length ? numbers[0] : null
    }, [source?.episodes, source?.episodeNumber])
    const prevIntent = React.useMemo(
        () => source ? nextEpisodeIntent(source.nextEpisodeAction, source.mediaId, previousEpisodeNumber) : null,
        [source?.nextEpisodeAction, source?.mediaId, previousEpisodeNumber],
    )
    const playPreviousEpisode = React.useCallback(() => {
        if (!prevIntent) return
        setPlaybackIntent(createAnimeEntryPlaybackIntent({
            kind: prevIntent.kind,
            mediaId: prevIntent.mediaId,
            episodeNumber: prevIntent.episodeNumber,
        }))
        router.replace({
            pathname: "/(app)/entry/anime/[id]",
            params: { id: String(prevIntent.mediaId), initialView: prevIntent.entryView },
        } as any)
    }, [prevIntent, setPlaybackIntent])
    const playEpisodeByNumber = React.useCallback((episodeNumber: number) => {
        if (!source) return
        setEpisodesOpen(false)
        if (episodeNumber === source.episodeNumber) return
        const intent = nextEpisodeIntent(source.nextEpisodeAction, source.mediaId, episodeNumber)
        if (!intent) {
            router.replace(`/(app)/entry/anime/${source.mediaId}` as any)
            return
        }
        setPlaybackIntent(createAnimeEntryPlaybackIntent({
            kind: intent.kind,
            mediaId: intent.mediaId,
            episodeNumber: intent.episodeNumber,
        }))
        router.replace({
            pathname: "/(app)/entry/anime/[id]",
            params: { id: String(intent.mediaId), initialView: intent.entryView },
        } as any)
    }, [source, setPlaybackIntent])

    useMpvPrismEvent(player, "ended", event => {
        if (event.error) setError(event.error)
        else if (prefs.autoNextEpisode && nextIntent) {
            // Tenji auto-advances; the finished overlay only appears when the toggle is off or no next episode exists.
            playNextEpisode()
        } else setEnded(true)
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
                {prefs.showStats ? (
                    <View pointerEvents="none" style={{ position: "absolute", left: 18, top: 18, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.6)" }}>
                        <Text style={{ color: "#d0d0d8", fontSize: 11, fontVariant: ["tabular-nums"] }}>
                            {`${stats.width ?? "?"}x${stats.height ?? "?"} · ${typeof stats["estimated-vf-fps"] === "number" ? `${(stats["estimated-vf-fps"] as number).toFixed(2)} fps` : "—"} · hwdec ${String(stats["hwdec-current"] ?? "?")}`}
                        </Text>
                        <Text style={{ color: "#d0d0d8", fontSize: 11, fontVariant: ["tabular-nums"] }}>
                            {`v ${typeof stats["video-bitrate"] === "number" ? `${Math.round((stats["video-bitrate"] as number) / 1000)} kb/s` : "—"} · a ${typeof stats["audio-bitrate"] === "number" ? `${Math.round((stats["audio-bitrate"] as number) / 1000)} kb/s` : "—"} · ${speed}x`}
                        </Text>
                    </View>
                ) : null}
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
                            <Pressable accessibilityRole="button" onPress={() => { setMenu(null); setSettingsOpen(open => !open) }} style={controlButtonStyle}>
                                <Text style={{ color: "#fff", fontSize: 13 }}>Player</Text>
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
                            {prevIntent ? (
                                <Pressable accessibilityRole="button" onPress={playPreviousEpisode} style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                                    <Text style={{ color: "#fff", fontWeight: "700" }}>{`Previous${previousEpisodeNumber ? ` ${previousEpisodeNumber}` : ""}`}</Text>
                                </Pressable>
                            ) : null}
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
                {showSkipIntro && skipData.op ? (
                    <Pressable accessibilityRole="button" onPress={() => seekToPlaybackTime(skipData.op!.interval.endTime)} style={{ position: "absolute", right: 24, bottom: 120, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: "rgba(20,20,24,0.9)", borderWidth: 1, borderColor: "rgba(255,255,255,0.16)" }}>
                        <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>Skip intro</Text>
                    </Pressable>
                ) : null}
                {showSkipOutro && skipData.ed ? (
                    <Pressable accessibilityRole="button" onPress={() => seekToPlaybackTime(skipData.ed!.interval.endTime)} style={{ position: "absolute", right: 24, bottom: 120, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: "rgba(20,20,24,0.9)", borderWidth: 1, borderColor: "rgba(255,255,255,0.16)" }}>
                        <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700" }}>Skip ending</Text>
                    </Pressable>
                ) : null}
                {settingsOpen ? (
                    <View style={{ position: "absolute", right: 24, bottom: 96, minWidth: 320, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(20,20,24,0.96)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }}>
                        <Text style={{ color: "#8b8b98", fontSize: 11, fontWeight: "700", paddingHorizontal: 14, paddingVertical: 6 }}>PLAYER</Text>
                        {[
                            { label: "Subtitle delay", value: `${subDelay > 0 ? "+" : ""}${subDelay.toFixed(1)}s`, minus: () => changeSubDelay(-SUBTITLE_DELAY_STEP), plus: () => changeSubDelay(SUBTITLE_DELAY_STEP) },
                            { label: "Audio delay", value: `${audioDelay > 0 ? "+" : ""}${audioDelay.toFixed(1)}s`, minus: () => changeAudioDelay(-AUDIO_DELAY_STEP), plus: () => changeAudioDelay(AUDIO_DELAY_STEP) },
                        ].map(row => (
                            <View key={row.label} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8 }}>
                                <Text style={{ color: "#fff", fontSize: 13, flex: 1 }}>{row.label}</Text>
                                <Pressable accessibilityRole="button" onPress={row.minus} style={controlButtonStyle}><Text style={{ color: "#fff", fontSize: 13 }}>−</Text></Pressable>
                                <Text style={{ color: "#fff", fontSize: 13, minWidth: 52, textAlign: "center" }}>{row.value}</Text>
                                <Pressable accessibilityRole="button" onPress={row.plus} style={controlButtonStyle}><Text style={{ color: "#fff", fontSize: 13 }}>+</Text></Pressable>
                            </View>
                        ))}
                        <Pressable accessibilityRole="button" onPress={cycleSubtitleSize} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9 }}>
                            <Text style={{ color: "#fff", fontSize: 13, flex: 1 }}>Subtitle size</Text>
                            <Text style={{ color: "#fff", fontSize: 13 }}>{subSize}</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" onPress={() => updatePrefs({ autoNextEpisode: !prefs.autoNextEpisode })} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9 }}>
                            <Text style={{ color: "#fff", fontSize: 13, flex: 1 }}>Auto next episode</Text>
                            <Text style={{ color: "#fff", fontSize: 13 }}>{prefs.autoNextEpisode ? "On" : "Off"}</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" onPress={() => updatePrefs({ autoSkipOpEd: !prefs.autoSkipOpEd })} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9 }}>
                            <Text style={{ color: "#fff", fontSize: 13, flex: 1 }}>Auto skip OP / ED</Text>
                            <Text style={{ color: "#fff", fontSize: 13 }}>{prefs.autoSkipOpEd ? "On" : "Off"}</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" onPress={() => { setSettingsOpen(false); setEpisodesOpen(true) }} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9 }}>
                            <Text style={{ color: "#fff", fontSize: 13, flex: 1 }}>Episodes</Text>
                            <Text style={{ color: "#fff", fontSize: 13 }}>{`${((source?.episodes as any[] | undefined) ?? []).length}`}</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" onPress={() => updatePrefs({ showStats: !prefs.showStats })} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9 }}>
                            <Text style={{ color: "#fff", fontSize: 13, flex: 1 }}>Playback stats</Text>
                            <Text style={{ color: "#fff", fontSize: 13 }}>{prefs.showStats ? "On" : "Off"}</Text>
                        </Pressable>
                    </View>
                ) : null}
                {episodesOpen ? (
                    <View style={{ position: "absolute", right: 24, bottom: 96, minWidth: 320, maxHeight: 420, borderRadius: 10, backgroundColor: "rgba(20,20,24,0.96)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", paddingVertical: 8 }}>
                        <Text style={{ color: "#8b8b98", fontSize: 11, fontWeight: "700", paddingHorizontal: 14, paddingVertical: 6 }}>EPISODES</Text>
                        <ScrollView showsVerticalScrollIndicator={false}>
                            {(((source?.episodes as { episodeNumber: number, episodeTitle?: string, displayTitle?: string }[] | undefined) ?? [])).map(episode => {
                                const current = episode.episodeNumber === source?.episodeNumber
                                return (
                                    <Pressable accessibilityRole="button"
                                        key={episode.episodeNumber}
                                        onPress={() => playEpisodeByNumber(episode.episodeNumber)}
                                        style={{ paddingHorizontal: 14, paddingVertical: 9, backgroundColor: current ? "rgba(109,92,240,0.28)" : "transparent" }}
                                    >
                                        <Text style={{ color: "#fff", fontSize: 13 }} numberOfLines={1}>{episode.displayTitle || `Episode ${episode.episodeNumber}`}{episode.episodeTitle && !current ? ` · ${episode.episodeTitle}` : ""}</Text>
                                    </Pressable>
                                )
                            })}
                        </ScrollView>
                    </View>
                ) : null}
            </View>
        </View>
    )
}
