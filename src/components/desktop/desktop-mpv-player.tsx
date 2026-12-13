import { DESKTOP } from "@/components/desktop/desktop-theme"
import { useActivePlaybackSource } from "@/lib/player/session"
import { MpvPrismVideo, useMpvPrismEvent, useMpvPrismPlayer } from "@mpv-prism/react"
import { router } from "expo-router"
import * as React from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"

/**
 * Desktop playback: the same libmpv engine Tenji uses on Android, rendered into the window by mpv-prism instead of
 * an Android view. Controls are mouse/keyboard first (space, arrows, escape) with a slim overlay for the rest.
 */
export function DesktopMpvPlayer() {
    const source = useActivePlaybackSource()
    const player = useMpvPrismPlayer({
        destroyOnUnmount: true,
        mpv: {
            options: {
                "keep-open": "no",
                "hwdec": "auto-safe",
            },
        },
    })
    const [position, setPosition] = React.useState(0)
    const [duration, setDuration] = React.useState(0)
    const [paused, setPaused] = React.useState(true)
    const [error, setError] = React.useState<string | null>(null)
    const [timedOut, setTimedOut] = React.useState(false)
    const desktop = typeof window !== "undefined" ? (window as any).seanimeDesktop as { openLogs?: () => Promise<unknown> } | undefined : undefined

    React.useEffect(() => {
        if (player) return
        const timer = setTimeout(() => setTimedOut(true), 12000)
        return () => clearTimeout(timer)
    }, [player])
    const [showControls, setShowControls] = React.useState(true)
    const hideTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    const loadedRef = React.useRef<string | null>(null)

    useMpvPrismEvent(player, "position", event => setPosition(event.position ?? 0))
    useMpvPrismEvent(player, "duration", event => setDuration(event.duration ?? 0))
    useMpvPrismEvent(player, "paused", event => setPaused(event.paused ?? true))
    useMpvPrismEvent(player, "error", event => setError(event.message ?? "Playback failed"))

    React.useEffect(() => {
        if (!player || !source?.url || loadedRef.current === source.id) return
        loadedRef.current = source.id
        void (async () => {
            try {
                if (source.headers && Object.keys(source.headers).length) {
                    const value = Object.entries(source.headers).map(([key, v]) => `${key}: ${v}`).join(",")
                    await player.setProperty("http-header-fields", value)
                }
                await player.load(source.url)
                await player.play()
            } catch (e) {
                setError(e instanceof Error ? e.message : String(e))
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
            else if (event.key === "f") void player?.command(["cycle", "fullscreen"])
            else if (event.key === "Escape") close()
            setShowControls(true)
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
    }, [togglePlayback, seekBy, close, player])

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
                            <Pressable onPress={() => window.location.reload()} style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: DESKTOP.accent }}>
                                <Text style={{ color: "#fff", fontWeight: "700" }}>Retry</Text>
                            </Pressable>
                            {desktop?.openLogs ? (
                                <Pressable onPress={() => void desktop.openLogs?.()} style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                                    <Text style={{ color: "#fff", fontWeight: "700" }}>Open logs</Text>
                                </Pressable>
                            ) : null}
                        </View>
                    </View>
                ) : null}
                {showControls ? (
                    <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 24, backgroundColor: "rgba(0,0,0,0.55)" }}>
                        <Pressable onPress={() => setShowControls(true)} style={{ height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.2)", marginBottom: 14 }}>
                            <View style={{ width: `${duration > 0 ? Math.min(100, (position / duration) * 100) : 0}%`, height: 6, borderRadius: 3, backgroundColor: DESKTOP.accent }} />
                        </Pressable>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
                            <Pressable onPress={togglePlayback}>
                                <Text style={{ color: "#fff", fontSize: 20 }}>{paused ? "▶" : "❚❚"}</Text>
                            </Pressable>
                            <Text style={{ color: "#fff", fontVariant: ["tabular-nums"] }}>{format(position)} / {format(duration)}</Text>
                            <Text style={{ color: "#fff", flex: 1 }} numberOfLines={1}>{title}{episode ? ` · ${episode}` : ""}</Text>
                            <Pressable onPress={close}>
                                <Text style={{ color: "#fff", fontSize: 16 }}>Close</Text>
                            </Pressable>
                        </View>
                    </View>
                ) : null}
            </View>
        </View>
    )
}
