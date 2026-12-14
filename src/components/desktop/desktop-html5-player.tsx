import { useHandleCurrentMediaContinuity, useUpdateContinuityWatchHistoryItem } from "@/api/hooks/continuity.hooks"
import { DESKTOP } from "@/components/desktop/desktop-theme"
import { isReportableProgress, shouldReportProgress } from "@/lib/player/progress-reporter"
import { getExternalPlayerPreference, getPlayerPreferences } from "@/lib/player/player-preferences"
import * as React from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"

/**
 * Desktop playback that uses Windows the way Windows wants to be used: the Chromium media stack (Media Foundation /
 * hardware decode) instead of sharing GPU textures with libmpv. This is the in-app player for streams Chromium can
 * decode directly (H.264/AAC in MP4, WebM) and for HLS via hls.js. Streams Chromium cannot decode (MKV/HEVC) still go
 * to mpv — see the mpv fallback in the desktop player.
 */
export type DesktopHtml5PlayerProps = {
    url: string
    title?: string
    episode?: string
    onClose?: () => void
    onError?: (message: string) => void
    autoPlay?: boolean
    /** Switch to the embedded libmpv engine for formats Chromium cannot decode (MKV/HEVC). */
    onUseMpv?: () => void
    mediaId?: number
    episodeNumber?: number
    media?: unknown
    /** Set when the embedded player could not start, so the user knows the engine changed. */
    fallbackNotice?: string | null
    /** Optional next-episode action shown when playback finishes. */
    onNextEpisode?: () => void
    nextEpisodeLabel?: string
}

const controlButton = {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.12)",
} as const

function formatTime(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00"
    const total = Math.floor(seconds)
    const hours = Math.floor(total / 3600)
    const minutes = Math.floor((total % 3600) / 60)
    const secs = total % 60
    return hours > 0
        ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
        : `${minutes}:${String(secs).padStart(2, "0")}`
}

export function DesktopHtml5Player({ url, title, episode, onClose, onError, autoPlay = true, onUseMpv, mediaId, episodeNumber, media, fallbackNotice, onNextEpisode, nextEpisodeLabel }: DesktopHtml5PlayerProps) {
    const videoRef = React.useRef<HTMLVideoElement | null>(null)
    const hlsRef = React.useRef<{ destroy: () => void, currentLevel: number, levels: { height?: number, index: number }[] } | null>(null)
    const [position, setPosition] = React.useState(0)
    const [duration, setDuration] = React.useState(0)
    const [paused, setPaused] = React.useState(true)
    const [buffering, setBuffering] = React.useState(true)
    const [muted, setMuted] = React.useState(false)
    const [volume, setVolume] = React.useState(1)
    const [rate, setRate] = React.useState(1)
    const [error, setError] = React.useState<string | null>(null)
    const [ended, setEnded] = React.useState(false)
    const sourceMedia = React.useMemo(() => {
        if (!media) return undefined
        return media
    }, [media])
    const [barWidth, setBarWidth] = React.useState(0)
    const [hlsLevels, setHlsLevels] = React.useState<{ index: number, height: number }[]>([])
    const [hlsLevel, setHlsLevel] = React.useState(-1)
    const [qualityOpen, setQualityOpen] = React.useState(false)
    const [subtitleTracks, setSubtitleTracks] = React.useState<{ index: number, label: string }[]>([])
    const [subtitleTrack, setSubtitleTrack] = React.useState(-1)
    const [subtitleOpen, setSubtitleOpen] = React.useState(false)
    const desktop = typeof window !== "undefined" ? (window as any).seanimeDesktop as { toggleFullscreen?: () => Promise<unknown>; openExternalPlayer?: (payload: { url: string, headers?: string }) => Promise<unknown> } | undefined : undefined

    // Watch progress belongs to the server, not the player: report it the way Tenji does so Continue Watching and
    // AniList progress move when the desktop app is used.
    const { mutate: updateContinuity } = useUpdateContinuityWatchHistoryItem({ muteError: true })
    const { getEpisodeContinuitySeekTo } = useHandleCurrentMediaContinuity(mediaId)
    const lastReportRef = React.useRef(0)
    const reportProgress = React.useCallback(() => {
        const video = videoRef.current
        if (!video) return
        const now = Date.now()
        if (!isReportableProgress(mediaId, episodeNumber, video.currentTime, video.duration)) return
        if (!shouldReportProgress(lastReportRef.current, now)) return
        lastReportRef.current = now
        // `show` carries the anime snapshot so the server's Continue Watching row can render a show that is not in the
        // AniList lists yet (same payload Tenji's native player sends through this endpoint).
        updateContinuity({
            options: {
                mediaId: Number(mediaId),
                episodeNumber: Number(episodeNumber),
                currentTime: video.currentTime,
                duration: video.duration,
                kind: "onlinestream",
                ...({ show: JSON.stringify(sourceMedia) } as any),
            } as any,
        })
    }, [updateContinuity, mediaId, episodeNumber, sourceMedia])

    React.useEffect(() => {
        const video = videoRef.current
        if (!video) return
        let cancelled = false

        const handleTime = () => {
            setPosition(video.currentTime)
            reportProgress()
        }
        const handleDuration = () => setDuration(Number.isFinite(video.duration) ? video.duration : 0)
        const handlePlay = () => setPaused(false)
        const handlePause = () => { setPaused(true); reportProgress() }
        const handleWaiting = () => setBuffering(true)
        const handlePlaying = () => setBuffering(false)
        const handleEnded = () => { setPaused(true); setEnded(true) }
        const refreshTextTracks = () => {
            const media = videoRef.current
            if (!media) return
            const list = media.textTracks
            const tracks: { index: number, label: string }[] = []
            for (let index = 0; index < list.length; index++) {
                const track = list[index]
                if (track.kind !== "subtitles" && track.kind !== "captions") continue
                tracks.push({ index, label: track.label || track.language?.toUpperCase() || `Track ${index + 1}` })
            }
            if (tracks.length) {
                setSubtitleTracks(tracks)
                const showing = Array.from({ length: list.length }, (_, i) => i).find(i => list[i].mode === "showing")
                setSubtitleTrack(showing ?? -1)
            }
        }
        const poll = setInterval(refreshTextTracks, 1000)
        const stopPoll = setTimeout(() => clearInterval(poll), 20000)
        const handleLoaded = () => {
            refreshTextTracks()
            if (!video) return
            const tracks: { index: number, label: string }[] = []
            const list = video.textTracks
            for (let index = 0; index < list.length; index++) {
                const track = list[index]
                if (track.kind !== "subtitles" && track.kind !== "captions") continue
                tracks.push({ index, label: track.label || track.language?.toUpperCase() || `Track ${index + 1}` })
            }
            if (tracks.length) {
                setSubtitleTracks(tracks)
                const showing = Array.from({ length: list.length }, (_, i) => i).find(i => list[i].mode === "showing")
                setSubtitleTrack(showing ?? -1)
            }
            const seekTo = getEpisodeContinuitySeekTo(episodeNumber, video.currentTime, video.duration)
            if (seekTo > 0) video.currentTime = seekTo
        }
        const handleError = () => {
            const message = video.error?.message || `video error ${video.error?.code ?? "unknown"}`
            setError(message)
            onError?.(message)
        }

        video.addEventListener("timeupdate", handleTime)
        video.addEventListener("durationchange", handleDuration)
        video.addEventListener("play", handlePlay)
        video.addEventListener("pause", handlePause)
        video.addEventListener("waiting", handleWaiting)
        video.addEventListener("playing", handlePlaying)
        video.addEventListener("ended", handleEnded)
        video.addEventListener("loadedmetadata", handleLoaded)
        video.addEventListener("loadeddata", refreshTextTracks)
        video.addEventListener("canplay", refreshTextTracks)
        video.addEventListener("error", handleError)

        const isHls = /\.m3u8($|\?)/i.test(url)
        if (isHls) {
            void import("hls.js").then(mod => {
                if (cancelled) return
                const Hls = (mod as any).default ?? mod
                if (!Hls?.isSupported?.()) {
                    setError("HLS is not supported in this build")
                    return
                }
                const hls = new Hls({ enableWorker: true }) as any
                hlsRef.current = hls
                hls.loadSource(url)
                hls.attachMedia(video)
                hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_e: unknown, data: any) => {
                    const tracks = (data?.subtitleTracks ?? []).map((track: any, index: number) => ({
                        index,
                        label: String(track.name || track.lang || `Track ${index + 1}`),
                    }))
                    setSubtitleTracks(tracks)
                    setSubtitleTrack(hls.subtitleTrack ?? -1)
                })
                hls.on(Hls.Events.MANIFEST_PARSED, () => {
                    const levels = (hls.levels ?? [])
                        .map((level: any, index: number) => ({ index, height: Number(level.height) || 0 }))
                        .filter((level: { height: number }) => level.height > 0)
                    setHlsLevels(levels)
                    setHlsLevel(-1)
                    const subs = (hls.subtitleTracks ?? []).map((track: any, index: number) => ({
                        index,
                        label: String(track.name || track.lang || `Track ${index + 1}`),
                    }))
                    setSubtitleTracks(subs)
                    setSubtitleTrack(hls.subtitleTrack ?? -1)
                })
                hls.on(Hls.Events.ERROR, (_event: unknown, data: any) => {
                    if (data?.fatal) {
                        const message = `HLS error: ${data.type} ${data.details}`
                        setError(message)
                        onError?.(message)
                    }
                })
            })
        } else {
            video.src = url
        }

        if (autoPlay) {
            void video.play().catch(() => { /* autoplay policy or unsupported codec; the overlay shows the state */ })
        }

        return () => {
            cancelled = true
            hlsRef.current?.destroy()
            hlsRef.current = null
            video.removeEventListener("timeupdate", handleTime)
            video.removeEventListener("durationchange", handleDuration)
            video.removeEventListener("play", handlePlay)
            video.removeEventListener("pause", handlePause)
            video.removeEventListener("waiting", handleWaiting)
            video.removeEventListener("playing", handlePlaying)
            video.removeEventListener("ended", handleEnded)
            video.removeEventListener("loadedmetadata", handleLoaded)
            video.removeEventListener("loadeddata", refreshTextTracks)
            video.removeEventListener("canplay", refreshTextTracks)
            clearInterval(poll)
            clearTimeout(stopPoll)
            video.removeEventListener("error", handleError)
        }

    }, [url, autoPlay, onError, episodeNumber, getEpisodeContinuitySeekTo, reportProgress])

    const toggle = React.useCallback(() => {
        const video = videoRef.current
        if (!video) return
        if (video.paused) void video.play()
        else video.pause()
    }, [])

    const seekBy = React.useCallback((delta: number) => {
        const video = videoRef.current
        if (!video) return
        video.currentTime = Math.max(0, Math.min((video.duration || 0) - 0.25, video.currentTime + delta))
    }, [])

    const seekTo = React.useCallback((fraction: number) => {
        const video = videoRef.current
        if (!video || !Number.isFinite(video.duration)) return
        video.currentTime = Math.max(0, Math.min(video.duration - 0.25, fraction * video.duration))
    }, [])

    const changeVolume = React.useCallback((delta: number) => {
        const video = videoRef.current
        if (!video) return
        const next = Math.max(0, Math.min(1, video.volume + delta))
        video.volume = next
        setVolume(next)
    }, [])

    const toggleMute = React.useCallback(() => {
        const video = videoRef.current
        if (!video) return
        video.muted = !video.muted
        setMuted(video.muted)
    }, [])

    const cycleRate = React.useCallback(() => {
        const video = videoRef.current
        if (!video) return
        const rates = [1, 1.25, 1.5, 2, 0.75]
        const next = rates[(rates.indexOf(video.playbackRate) + 1) % rates.length]
        video.playbackRate = next
        setRate(next)
    }, [])

    React.useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === " " || event.key === "k") { event.preventDefault(); toggle() }
            else if (event.key === "ArrowRight") seekBy(10)
            else if (event.key === "ArrowLeft") seekBy(-10)
            else if (event.key === "ArrowUp") changeVolume(0.05)
            else if (event.key === "ArrowDown") changeVolume(-0.05)
            else if (event.key === "m") toggleMute()
            else if (event.key === "f") void desktop?.toggleFullscreen?.()
            else if (event.key === "Escape") onClose?.()
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [toggle, seekBy, changeVolume, toggleMute, desktop, onClose])

    const showStats = React.useMemo(() => getPlayerPreferences().showStats, [])
    const [stats, setStats] = React.useState<string>("")

    React.useEffect(() => {
        if (!showStats) return
        const timer = setInterval(() => {
            const video = videoRef.current
            if (!video) return
            const quality = (video as any).getVideoPlaybackQuality?.()
            const dropped = quality?.droppedVideoFrames ?? 0
            const total = quality?.totalVideoFrames ?? 0
            const level = hlsLevels.find(item => item.index === hlsLevel)
            setStats([
                `${video.videoWidth}x${video.videoHeight}`,
                `rs ${video.readyState}`,
                level ? `${level.height}p` : hlsLevels.length ? "auto" : "progressive",
                `${video.playbackRate}x`,
                `${dropped}/${total} dropped`,
            ].join(" · "))
        }, 1000)
        return () => clearInterval(timer)
    }, [showStats, hlsLevel, hlsLevels])

    return (
        <View style={{ flex: 1, backgroundColor: "#000" }}>
            {/* Chromium's own media element: decode stays inside Windows' media stack, no GPU texture sharing. */}
            {React.createElement("video", {
                ref: (node: HTMLVideoElement | null) => { videoRef.current = node },
                playsInline: true,
                autoPlay,
                style: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", backgroundColor: "#000" },
            })}
            {showStats ? (
                <View style={{ position: "absolute", left: 14, top: 14, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: "rgba(0,0,0,0.6)" }}>
                    <Text style={{ color: "#d7d7de", fontSize: 11, fontVariant: ["tabular-nums"] }}>{stats || "collecting…"}</Text>
                </View>
            ) : null}
            {fallbackNotice ? (
                <View style={{ position: "absolute", top: 14, left: 14, right: 14, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: "rgba(20,20,24,0.92)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }}>
                    <Text style={{ color: DESKTOP.text, fontSize: 12, flex: 1 }} numberOfLines={2}>{fallbackNotice}</Text>
                    {onUseMpv ? (
                        <Pressable accessibilityRole="button" onPress={onUseMpv} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, backgroundColor: DESKTOP.accent }}>
                            <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>Retry embedded</Text>
                        </Pressable>
                    ) : null}
                    {desktop?.openExternalPlayer ? (
                        <Pressable accessibilityRole="button" onPress={() => void desktop.openExternalPlayer?.({ url, ...getExternalPlayerPreference() } as any)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.12)" }}>
                            <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>External</Text>
                        </Pressable>
                    ) : null}
                </View>
            ) : null}
            {buffering && !error ? (
                <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                    <ActivityIndicator color={DESKTOP.accent} />
                </View>
            ) : null}
            {ended && !error ? (
                <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.72)" }}>
                    <Text style={{ color: "#fff", fontSize: 20, fontWeight: "800", marginBottom: 10 }}>Playback finished</Text>
                    <Text style={{ color: "#bbb", marginBottom: 20 }}>{title}{episode ? ` · ${episode}` : ""}</Text>
                    <View style={{ flexDirection: "row", gap: 12 }}>
                        {onNextEpisode ? (
                            <Pressable accessibilityRole="button" onPress={onNextEpisode} style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: DESKTOP.accent }}>
                                <Text style={{ color: "#fff", fontWeight: "700" }}>{nextEpisodeLabel ?? "Next episode"}</Text>
                            </Pressable>
                        ) : null}
                        <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                                setEnded(false)
                                const video = videoRef.current
                                if (!video) return
                                video.currentTime = 0
                                void video.play()
                            }}
                            style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: onNextEpisode ? "rgba(255,255,255,0.12)" : DESKTOP.accent }}
                        >
                            <Text style={{ color: "#fff", fontWeight: "700" }}>Replay</Text>
                        </Pressable>
                        {onClose ? (
                            <Pressable accessibilityRole="button" onPress={onClose} style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                                <Text style={{ color: "#fff", fontWeight: "700" }}>Back to anime</Text>
                            </Pressable>
                        ) : null}
                    </View>
                </View>
            ) : null}
            {error ? (
                <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.78)", padding: 24 }}>
                    <Text style={{ color: "#fff", fontSize: 18, fontWeight: "800", marginBottom: 10 }}>This stream needs another player</Text>
                    <Text style={{ color: "#bbb", maxWidth: 640, textAlign: "center", marginBottom: 16 }}>{error}</Text>
                    <Text style={{ color: "#8b8b98", maxWidth: 640, textAlign: "center", marginBottom: 18 }}>Chromium can decode MP4/H.264, WebM and HLS. MKV and HEVC need mpv.</Text>
                    <View style={{ flexDirection: "row", gap: 12 }}>
                        {onUseMpv ? (
                            <Pressable accessibilityRole="button" onPress={onUseMpv} style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: DESKTOP.accent }}>
                                <Text style={{ color: "#fff", fontWeight: "700" }}>Try embedded mpv</Text>
                            </Pressable>
                        ) : null}
                        {desktop?.openExternalPlayer ? (
                            <Pressable accessibilityRole="button"
                                onPress={() => void desktop.openExternalPlayer?.({ url, ...getExternalPlayerPreference() } as any)}
                                style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}
                            >
                                <Text style={{ color: "#fff", fontWeight: "700" }}>Open in mpv</Text>
                            </Pressable>
                        ) : null}
                    </View>
                </View>
            ) : null}
            {subtitleOpen && subtitleTracks.length > 0 ? (
                <View style={{ position: "absolute", right: 18, bottom: 150, minWidth: 180, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(20,20,24,0.96)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }}>
                    {[{ index: -1, label: "Off" }, ...subtitleTracks].map(track => (
                        <Pressable accessibilityRole="button"
                            key={track.index}
                            onPress={() => {
                                setSubtitleTrack(track.index)
                                setSubtitleOpen(false)
                                const media = videoRef.current
                                if (!media) return
                                for (let index = 0; index < media.textTracks.length; index++) {
                                    media.textTracks[index].mode = index === track.index ? "showing" : "disabled"
                                }
                                if (track.index >= 0 && hlsRef.current) (hlsRef.current as any).subtitleTrack = track.index
                            }}
                            style={{ paddingHorizontal: 14, paddingVertical: 8, backgroundColor: subtitleTrack === track.index ? "rgba(109,92,240,0.28)" : "transparent" }}
                        >
                            <Text style={{ color: "#fff", fontSize: 13 }}>{track.label}</Text>
                        </Pressable>
                    ))}
                </View>
            ) : null}
            {qualityOpen && hlsLevels.length > 1 ? (
                <View style={{ position: "absolute", right: 18, bottom: 96, minWidth: 160, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(20,20,24,0.96)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" }}>
                    {[{ index: -1, height: 0 }, ...hlsLevels].map(level => (
                        <Pressable accessibilityRole="button"
                            key={level.index}
                            onPress={() => {
                                setHlsLevel(level.index)
                                setQualityOpen(false)
                                if (hlsRef.current) hlsRef.current.currentLevel = level.index
                            }}
                            style={{ paddingHorizontal: 14, paddingVertical: 8, backgroundColor: hlsLevel === level.index ? "rgba(109,92,240,0.28)" : "transparent" }}
                        >
                            <Text style={{ color: "#fff", fontSize: 13 }}>{level.index === -1 ? "Auto" : `${level.height}p`}</Text>
                        </Pressable>
                    ))}
                </View>
            ) : null}
            <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 18, backgroundColor: "rgba(0,0,0,0.55)" }}>
                <View
                    onLayout={event => setBarWidth(event.nativeEvent.layout.width)}
                    onPointerDown={(event: any) => {
                        const x = event.nativeEvent.offsetX ?? event.nativeEvent.locationX ?? 0
                        if (barWidth > 0) seekTo(x / barWidth)
                    }}
                    style={{ height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.2)", marginBottom: 12 }}
                >
                    <View style={{ width: `${duration > 0 ? Math.min(100, (position / duration) * 100) : 0}%`, height: 8, borderRadius: 4, backgroundColor: DESKTOP.accent }} />
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    <Pressable accessibilityRole="button" onPress={toggle} style={controlButton}><Text style={{ color: "#fff", fontSize: 16 }}>{paused ? "▶" : "❚❚"}</Text></Pressable>
                    <Pressable accessibilityRole="button" onPress={() => seekBy(-10)} style={controlButton}><Text style={{ color: "#fff", fontSize: 12 }}>-10s</Text></Pressable>
                    <Pressable accessibilityRole="button" onPress={() => seekBy(10)} style={controlButton}><Text style={{ color: "#fff", fontSize: 12 }}>+10s</Text></Pressable>
                    <Text style={{ color: "#fff", fontVariant: ["tabular-nums"], fontSize: 12 }}>{formatTime(position)} / {formatTime(duration)}</Text>
                    <Text style={{ color: "#fff", flex: 1, fontSize: 12 }} numberOfLines={1}>{title}{episode ? ` · ${episode}` : ""}</Text>
                    {subtitleTracks.length > 0 ? (
                        <Pressable accessibilityRole="button" onPress={() => setSubtitleOpen(current => !current)} style={controlButton}>
                            <Text style={{ color: "#fff", fontSize: 12 }}>{subtitleTrack === -1 ? "CC off" : "CC on"}</Text>
                        </Pressable>
                    ) : null}
                    {hlsLevels.length > 1 ? (
                        <Pressable accessibilityRole="button"
                            onPress={() => setQualityOpen(current => !current)}
                            style={controlButton}
                        >
                            <Text style={{ color: "#fff", fontSize: 12 }}>{hlsLevel === -1 ? "Auto" : `${hlsLevels.find(level => level.index === hlsLevel)?.height ?? "?"}p`}</Text>
                        </Pressable>
                    ) : null}
                    <Pressable accessibilityRole="button" onPress={cycleRate} style={controlButton}><Text style={{ color: "#fff", fontSize: 12 }}>{rate}x</Text></Pressable>
                    <Pressable accessibilityRole="button" onPress={() => changeVolume(0.1)} style={controlButton}><Text style={{ color: "#fff", fontSize: 12 }}>Vol+</Text></Pressable>
                    <Pressable accessibilityRole="button" onPress={() => changeVolume(-0.1)} style={controlButton}><Text style={{ color: "#fff", fontSize: 12 }}>Vol-</Text></Pressable>
                    <Pressable accessibilityRole="button" onPress={toggleMute} style={controlButton}><Text style={{ color: "#fff", fontSize: 12 }}>{muted ? "Muted" : "Mute"}</Text></Pressable>
                    <Pressable accessibilityRole="button" onPress={() => void desktop?.toggleFullscreen?.()} style={controlButton}><Text style={{ color: "#fff", fontSize: 12 }}>Fullscreen</Text></Pressable>
                    {onClose ? <Pressable accessibilityRole="button" onPress={onClose} style={controlButton}><Text style={{ color: "#fff", fontSize: 12 }}>Close</Text></Pressable> : null}
                </View>
            </View>
        </View>
    )
}
