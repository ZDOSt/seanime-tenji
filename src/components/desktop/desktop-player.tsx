import { DesktopHtml5Player } from "@/components/desktop/desktop-html5-player"
import { DesktopMpvPlayer } from "@/components/desktop/desktop-mpv-player"
import { DESKTOP } from "@/components/desktop/desktop-theme"
import { useGetContinuityWatchHistoryItem, useUpdateContinuityWatchHistoryItem } from "@/api/hooks/continuity.hooks"
import { choosePlaybackEngine } from "@/lib/player/engine-choice"
import { getExternalPlayerPreference, getPlayerPreferences } from "@/lib/player/player-preferences"
import { nextEpisodeIntent, nextEpisodeNumberAfter } from "@/lib/player/next-episode-intent"
import { isReportableProgress, shouldReportProgress } from "@/lib/player/progress-reporter"
import { useActivePlaybackSource } from "@/lib/player/session"
import { animeEntryPlaybackIntentAtom, createAnimeEntryPlaybackIntent } from "@/atoms/anime-entry.atoms"
import { router } from "expo-router"
import { useSetAtom } from "jotai"
import * as React from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"

type PlayerMode = "native" | "external" | "embedded" | "external-failed"

/**
 * Picks the playback engine the way a Windows app should:
 * - MP4/WebM/HLS: the Chromium media stack in-window (no GPU texture sharing, cannot fail like an external renderer).
 * - MKV/HEVC/header-gated streams: the bundled mpv.exe in its own window immediately. That is the path Tenji users get
 *   from the external player, and on Windows it is the reliable one; the embedded libmpv stays available as an option
 *   ("Try in-window player") for machines where it works.
 */
export function DesktopPlayer() {
    const source = useActivePlaybackSource()
    const nativeCapable = React.useMemo(
        () => (source ? choosePlaybackEngine({ url: source.url, mimeType: source.mimeType, headers: source.headers }) === "native" : false),
        [source?.url, source?.mimeType, source?.headers],
    )
    // Tenji plays inside the app with the embedded mpv player; that is the default here too. The external player is
    // opt-in (preference or an explicit button), never the automatic choice.
    const preferredMode = React.useMemo<PlayerMode>(
        () => (getPlayerPreferences().desktopPlayerMode === "external" ? "external" : "embedded"),
        [],
    )
    const [mode, setMode] = React.useState<PlayerMode>(preferredMode)
    const [fallbackNotice, setFallbackNotice] = React.useState<string | null>(null)
    const autoLaunchExternal = React.useRef(preferredMode === "external")
    const [externalState, setExternalState] = React.useState<"idle" | "launching" | "started" | "failed">("idle")
    const [externalEnded, setExternalEnded] = React.useState(false)
    const [externalError, setExternalError] = React.useState<string | null>(null)
    const launchedForSource = React.useRef<string | null>(null)
    const { data: watchHistory } = useGetContinuityWatchHistoryItem(source?.mediaId)
    const { mutate: updateWatchHistory } = useUpdateContinuityWatchHistoryItem({ muteError: true })
    const externalProgress = React.useRef({ position: 0, duration: 0, lastReport: 0 })

    // Resume in the external player from the position the server already knows for this episode.
    const resumeAt = React.useMemo(() => {
        const item = watchHistory?.item
        if (!item || !source) return 0
        if (item.episodeNumber !== source.episodeNumber) return 0
        if (!item.currentTime || !item.duration) return 0
        if (item.currentTime / item.duration > 0.9) return 0
        return item.currentTime
    }, [watchHistory?.item, source?.episodeNumber])

    React.useEffect(() => {
        if (mode !== "external") return
        const desktop = (window as any).seanimeDesktop as { onExternalMpv?: (cb: (event: { name: string, value: unknown }) => void) => () => void } | undefined
        if (!desktop?.onExternalMpv) return
        return desktop.onExternalMpv(event => {
            if (event.name === "eof-reached" && event.value === true) {
                setExternalEnded(true)
            }
            if (event.name === "time-pos" && typeof event.value === "number") {
                externalProgress.current.position = event.value
            } else if (event.name === "duration" && typeof event.value === "number") {
                externalProgress.current.duration = event.value
            }
            const { position, duration } = externalProgress.current
            if (!isReportableProgress(source?.mediaId, source?.episodeNumber, position, duration)) return
            if (!shouldReportProgress(externalProgress.current.lastReport, Date.now())) return
            externalProgress.current.lastReport = Date.now()
            updateWatchHistory({
                options: { mediaId: Number(source?.mediaId), episodeNumber: Number(source?.episodeNumber), currentTime: position, duration, kind: "external_player", ...({ show: source?.media ? JSON.stringify(source.media) : undefined } as any) } as any,
            })
        })
    }, [mode, source?.mediaId, source?.episodeNumber, updateWatchHistory])

    const headers = React.useMemo(() => {
        if (!source?.headers || Object.keys(source.headers).length === 0) return undefined
        return Object.entries(source.headers).map(([key, value]) => `${key}: ${value}`).join(",")
    }, [source?.headers])

    const nextEpisodeNumber = React.useMemo(
        () => nextEpisodeNumberAfter(source?.episodes as { episodeNumber: number, type?: string }[] | undefined, source?.episodeNumber),
        [source?.episodes, source?.episodeNumber],
    )
    const nextIntent = React.useMemo(
        () => (source ? nextEpisodeIntent(source.nextEpisodeAction, source.mediaId, nextEpisodeNumber) : null),
        [source?.nextEpisodeAction, source?.mediaId, nextEpisodeNumber],
    )
    const setPlaybackIntent = useSetAtom(animeEntryPlaybackIntentAtom)

    const openExternal = React.useCallback(async () => {
        if (!source?.url) return
        const desktop = (window as any).seanimeDesktop as { openExternalPlayer?: (payload: { url: string, headers?: string, startAt?: number }) => Promise<{ ok?: boolean, error?: string }> } | undefined
        if (!desktop?.openExternalPlayer) {
            setExternalState("failed")
            setExternalError("The desktop shell is not available")
            return
        }
        setExternalState("launching")
        setExternalError(null)
        setExternalEnded(false)
        const result = await desktop.openExternalPlayer({ url: source.url, headers, startAt: resumeAt, ...getExternalPlayerPreference() } as any)
        if (result?.ok) setExternalState("started")
        else {
            setExternalState("failed")
            setExternalError(result?.error ?? "mpv could not be started")
        }
    }, [source?.url, headers, resumeAt])

    React.useEffect(() => {
        setMode(preferredMode)
        autoLaunchExternal.current = preferredMode === "external"
        setExternalState("idle")
        setExternalError(null)
        setExternalEnded(false)
        launchedForSource.current = null
    }, [source?.id, preferredMode])

    const handleEmbeddedFatal = React.useCallback((message: string) => {
        // The in-app player could not create its surface on this machine. Prefer another in-app engine when the stream
        // allows it; otherwise fall to the external offer rather than a dead end.
        setExternalError(message)
        autoLaunchExternal.current = false
        if (nativeCapable) {
            setFallbackNotice(`The embedded player could not start (${message}). Using the in-app native player instead.`)
            setMode("native")
        } else {
            setMode("external-failed")
        }
    }, [nativeCapable])

    React.useEffect(() => {
        if (mode !== "external" || !source?.url) return
        if (!autoLaunchExternal.current) return
        if (launchedForSource.current === source.id) return
        launchedForSource.current = source.id
        void openExternal()
    }, [mode, source?.id, source?.url, openExternal])

    if (!source) {
        return (
            <View style={{ flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}>
                <ActivityIndicator color={DESKTOP.accent} />
            </View>
        )
    }

    if (mode === "embedded") {
        return (
            <DesktopMpvPlayer
                onFatal={handleEmbeddedFatal}
                onRequestExternal={() => {
                    autoLaunchExternal.current = true
                    setMode("external")
                }}
            />
        )
    }

    if (mode === "native") {
        return (
            <DesktopHtml5Player
                url={source.url}
                title={source.media ? (source.media.title?.userPreferred || source.media.title?.romaji || "") : ""}
                episode={source.episodeNumber ? `Episode ${source.episodeNumber}` : undefined}
                onUseMpv={() => setMode("embedded")}
                mediaId={source.mediaId}
                episodeNumber={source.episodeNumber}
                media={source.media}
                fallbackNotice={fallbackNotice}
                onNextEpisode={nextIntent ? () => {
                    setPlaybackIntent(createAnimeEntryPlaybackIntent({
                        kind: nextIntent.kind,
                        mediaId: nextIntent.mediaId,
                        episodeNumber: nextIntent.episodeNumber,
                    }))
                    router.replace({ pathname: "/(app)/entry/anime/[id]", params: { id: String(nextIntent.mediaId), initialView: nextIntent.entryView } } as any)
                } : undefined}
                nextEpisodeLabel={nextEpisodeNumber ? `Next episode ${nextEpisodeNumber}` : undefined}
                onClose={() => router.back()}
            />
        )
    }



    return (
        <View style={{ flex: 1, backgroundColor: "#050506", alignItems: "center", justifyContent: "center", padding: 32, gap: 14 }}>
            <Text style={{ color: DESKTOP.text, fontSize: 26, fontWeight: "800", textAlign: "center" }}>
                {mode === "external-failed" ? "In-app playback failed" : externalState === "failed" ? "mpv could not be started" : "Playing in mpv"}
            </Text>
            <Text style={{ color: DESKTOP.textMuted, textAlign: "center", maxWidth: 620 }}>
                {mode === "external-failed"
                    ? `${externalError ?? "The embedded player did not start"} — you can play this stream in the external player instead.`
                    : externalState === "failed"
                        ? externalError ?? "The bundled player did not start. Check the logs or try the in-window player."
                        : "Playing in the external mpv window. Close it to come back to the app."}
            </Text>
            {externalState === "launching" ? <ActivityIndicator color={DESKTOP.accent} /> : null}
            {externalEnded ? (
                <View style={{ gap: 10, marginTop: 6 }}>
                    <Text style={{ color: DESKTOP.text, fontWeight: "800", textAlign: "center" }}>Playback finished</Text>
                    {nextIntent ? (
                        <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                                setPlaybackIntent(createAnimeEntryPlaybackIntent({
                                    kind: nextIntent.kind,
                                    mediaId: nextIntent.mediaId,
                                    episodeNumber: nextIntent.episodeNumber,
                                }))
                                router.replace({ pathname: "/(app)/entry/anime/[id]", params: { id: String(nextIntent.mediaId), initialView: nextIntent.entryView } } as any)
                            }}
                            style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: DESKTOP.accent }}
                        >
                            <Text style={{ color: "#fff", fontWeight: "700" }}>{`Next episode${nextEpisodeNumber ? ` ${nextEpisodeNumber}` : ""}`}</Text>
                        </Pressable>
                    ) : null}
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => void openExternal()}
                        style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}
                    >
                        <Text style={{ color: "#fff", fontWeight: "700" }}>Replay</Text>
                    </Pressable>
                </View>
            ) : null}
            <View style={{ flexDirection: "row", gap: 12, marginTop: 8 }}>
                <Pressable accessibilityRole="button" onPress={() => void openExternal()} style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: DESKTOP.accent }}>
                    <Text style={{ color: "#fff", fontWeight: "700" }}>{externalState === "failed" || mode === "external-failed" ? "Play in external mpv" : "Open mpv again"}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setMode("embedded")} style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                    <Text style={{ color: "#fff", fontWeight: "700" }}>Retry in-app player</Text>
                </Pressable>
                <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                        void (window as any).seanimeDesktop?.closeExternalPlayer?.()
                        router.back()
                    }}
                    style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}
                >
                    <Text style={{ color: "#fff", fontWeight: "700" }}>Close</Text>
                </Pressable>
            </View>
        </View>
    )
}
