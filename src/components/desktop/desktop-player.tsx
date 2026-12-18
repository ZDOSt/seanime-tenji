import { useUpdateAnimeEntryProgress } from "@/api/hooks/anime_entries.hooks"
import { useGetContinuityWatchHistoryItem, useUpdateContinuityWatchHistoryItem } from "@/api/hooks/continuity.hooks"
import { DESKTOP } from "@/components/desktop/desktop-theme"
import { DesktopMpvPlayer } from "@/components/desktop/desktop-mpv-player"
import { animeEntryPlaybackIntentAtom, createAnimeEntryPlaybackIntent } from "@/atoms/anime-entry.atoms"
import { desktopNavRequestAtom } from "@/atoms/desktop-nav.atoms"
import { nextEpisodeIntent, nextEpisodeNumberAfter } from "@/lib/player/next-episode-intent"
import { getPlayerPreferences } from "@/lib/player/player-preferences"
import { isReportableProgress, shouldReportProgress } from "@/lib/player/progress-reporter"
import { isEpisodeComplete } from "@/lib/player/episode-completion"
import { useActivePlaybackSource } from "@/lib/player/session"
import { router } from "expo-router"
import { useSetAtom } from "jotai"
import * as React from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"

type DesktopBridge = {
    launchPlayer?: (payload: { player: string, executable: string, url: string, headers?: string, startAt?: number, mediaId?: number, episodeNumber?: number, audioLanguage?: string, subtitleLanguage?: string }) => Promise<{ ok?: boolean, tracking?: string, error?: string }>
    closePlayer?: () => Promise<unknown>
    onPlayerEvent?: (callback: (event: { position?: number, duration?: number, paused?: boolean, ended?: boolean, tracking?: boolean, mode?: string }) => void) => () => void
    log?: (level: string, message: string) => Promise<unknown>
    getTracks?: () => Promise<{ ok: boolean, supported: boolean, switching?: boolean, reason?: string, audio?: DesktopTrack[], subtitles?: DesktopTrack[] }>
    setTrack?: (kind: "audio" | "sub", id: number | null) => Promise<{ ok: boolean, error?: string }>
}

type DesktopTrack = { id: number, label: string, lang?: string, selected?: boolean }

function trackLabel(tracks: DesktopTrack[], fallback = "—"): string {
    const selected = tracks.find(track => track.selected)
    if (!selected) return fallback
    return selected.lang ? `${selected.label} (${selected.lang})` : selected.label
}

/**
 * The desktop app no longer ships a player. It launches the player chosen in Settings and watches it so Continue
 * Watching and resume keep working: mpv via its JSON IPC pipe, VLC via its HTTP interface, MPC-HC via its web
 * interface. "Other" players are launched without tracking.
 */
export function DesktopPlayer() {
    const source = useActivePlaybackSource()
    const desktop = typeof window !== "undefined" ? (window as any).seanimeDesktop as DesktopBridge | undefined : undefined
    const prefs = React.useMemo(() => getPlayerPreferences(), [])
    const [useExternal, setUseExternal] = React.useState(false)
    const configured = prefs.mediaPlayer !== "builtin"
    const executable = configured
        ? prefs.mediaPlayerPaths?.[prefs.mediaPlayer as "vlc" | "mpc-hc" | "mpv" | "other"] ?? ""
        : ""

    const { data: watchHistory } = useGetContinuityWatchHistoryItem(source?.mediaId)
    const { mutate: updateWatchHistory } = useUpdateContinuityWatchHistoryItem({ muteError: true })
    const { mutate: updateAnimeProgress } = useUpdateAnimeEntryProgress(source?.mediaId, source?.episodeNumber ?? 0, false)
    const completionSyncedFor = React.useRef<string | null>(null)
    const setPlaybackIntent = useSetAtom(animeEntryPlaybackIntentAtom)
    const setDesktopNavRequest = useSetAtom(desktopNavRequestAtom)
    const openSettings = React.useCallback(() => {
        setDesktopNavRequest("settings")
        router.push("/desktop-settings")
    }, [setDesktopNavRequest])

    const [launchState, setLaunchState] = React.useState<"idle" | "launching" | "started" | "failed">("idle")
    const [launchError, setLaunchError] = React.useState<string | null>(null)
    const [tracking, setTracking] = React.useState<"pending" | "on" | "off">("pending")
    const [trackingMode, setTrackingMode] = React.useState<string | null>(null)
    const [ended, setEnded] = React.useState(false)
    const [tracks, setTracks] = React.useState<{ supported: boolean, switching: boolean, reason?: string, audio: DesktopTrack[], subtitles: DesktopTrack[] }>({ supported: false, switching: false, audio: [], subtitles: [] })
    const [trackMenu, setTrackMenu] = React.useState<"language" | null>(null)
    const progress = React.useRef({ position: 0, duration: 0, lastReport: 0 })

    const resumeAt = React.useMemo(() => {
        const item = watchHistory?.item
        if (!item || !source) return 0
        if (item.episodeNumber !== source.episodeNumber) return 0
        if (!item.currentTime || !item.duration) return 0
        if (item.currentTime / item.duration > 0.9) return 0
        return item.currentTime
    }, [watchHistory?.item, source?.episodeNumber])

    const nextEpisodeNumber = React.useMemo(
        () => nextEpisodeNumberAfter(source?.episodes as { episodeNumber: number, type?: string }[] | undefined, source?.episodeNumber),
        [source?.episodes, source?.episodeNumber],
    )
    const nextIntent = React.useMemo(
        () => (source ? nextEpisodeIntent(source.nextEpisodeAction, source.mediaId, nextEpisodeNumber) : null),
        [source?.nextEpisodeAction, source?.mediaId, nextEpisodeNumber],
    )

    const refreshTracks = React.useCallback(async () => {
        const result = await desktop?.getTracks?.()
        if (!result) return
        setTracks({
            supported: Boolean(result.supported),
            switching: result.switching !== false,
            reason: result.reason,
            audio: result.audio ?? [],
            subtitles: result.subtitles ?? [],
        })
    }, [desktop])

    React.useEffect(() => {
        if (launchState !== "started") return
        let attempts = 0
        const timer = setInterval(() => {
            attempts++
            void refreshTracks()
            if (attempts > 8) clearInterval(timer)
        }, 1500)
        void refreshTracks()
        return () => clearInterval(timer)
    }, [launchState, refreshTracks])

    const chooseTrack = React.useCallback(async (kind: "audio" | "sub", id: number | null) => {
        setTrackMenu(null)
        if (!tracks.switching) return
        await desktop?.setTrack?.(kind, id)
        setTimeout(() => void refreshTracks(), 500)
    }, [desktop, refreshTracks, tracks.switching])

    const openExternal = React.useCallback(async () => {
        if (!source?.url || !configured || !executable) return
        if (!desktop?.launchPlayer) {
            setLaunchState("failed")
            setLaunchError("The desktop shell is not available")
            return
        }
        setLaunchState("launching")
        setLaunchError(null)
        setTracking("pending")
        setEnded(false)
        const headers = source.headers && Object.keys(source.headers).length
            ? Object.entries(source.headers).map(([key, value]) => `${key}: ${value}`).join(",")
            : undefined
        const result = await desktop.launchPlayer({
            player: prefs.mediaPlayer,
            executable,
            url: source.url,
            headers,
            startAt: resumeAt,
            mediaId: source.mediaId,
            episodeNumber: source.episodeNumber,
            audioLanguage: prefs.preferredAudioLanguages,
            subtitleLanguage: prefs.preferredSubtitleLanguages,
        })
        if (result?.ok) {
            setLaunchState("started")
            void desktop.log?.("player", `launched ${prefs.mediaPlayer} tracking=${result.tracking ?? "?"}`)
        } else {
            setLaunchState("failed")
            setLaunchError(result?.error ?? "the player could not be started")
        }
    }, [source?.url, source?.headers, source?.mediaId, source?.episodeNumber, configured, executable, desktop, prefs.mediaPlayer, resumeAt])

    const launchedForSource = React.useRef<string | null>(null)
    React.useEffect(() => {
        if (!configured || !source?.url || launchedForSource.current === source.id) return
        launchedForSource.current = source.id
        void openExternal()
    }, [configured, source?.id, source?.url, openExternal])

    React.useEffect(() => {
        if (!desktop?.onPlayerEvent) return
        return desktop.onPlayerEvent(event => {
            if (event.tracking === true) { setTracking("on"); if (event.mode) setTrackingMode(event.mode) }
            else if (event.tracking === false) setTracking("off")
            if (typeof event.position === "number") progress.current.position = event.position
            if (typeof event.duration === "number") progress.current.duration = event.duration
            if (event.ended === true) setEnded(true)
            const { position, duration } = progress.current
            if (source && completionSyncedFor.current !== source.id && isEpisodeComplete(position, duration, event.ended === true)) {
                completionSyncedFor.current = source.id
                updateAnimeProgress({
                    mediaId: source.mediaId,
                    malId: source.media?.idMal,
                    episodeNumber: source.episodeNumber,
                    totalEpisodes: source.media?.episodes || 0,
                })
            }
            if (!isReportableProgress(source?.mediaId, source?.episodeNumber, position, duration)) return
            if (!shouldReportProgress(progress.current.lastReport, Date.now())) return
            progress.current.lastReport = Date.now()
            updateWatchHistory({
                options: {
                    mediaId: Number(source?.mediaId),
                    episodeNumber: Number(source?.episodeNumber),
                    currentTime: position,
                    duration,
                    kind: "external_player",
                    ...({ show: source?.media ? JSON.stringify(source.media) : undefined } as any),
                } as any,
            })
        })
    }, [desktop, source, updateAnimeProgress, updateWatchHistory])


    // Built-in player is the default: libmpv rendered in the app window through mpv-prism.
    if (!useExternal && prefs.mediaPlayer === "builtin") {
        return <DesktopMpvPlayer onRequestExternal={() => setUseExternal(true)} />
    }

    if (!source) {
        return <View style={{ flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={DESKTOP.accent} /></View>
    }

    if (!configured || !executable) {
        return (
            <View style={{ flex: 1, backgroundColor: "#050506", alignItems: "center", justifyContent: "center", padding: 32, gap: 14 }}>
                <Text style={{ color: DESKTOP.text, fontSize: 24, fontWeight: "800", textAlign: "center" }}>No media player configured</Text>
                <Text style={{ color: DESKTOP.textMuted, textAlign: "center", maxWidth: 620 }}>
                    This app does not play video itself. Choose the media player it should use (VLC, MPC-HC, mpv or another program)
                    and its location in Settings → Media Player.
                </Text>
                <View style={{ flexDirection: "row", gap: 12, marginTop: 8 }}>
                    <Pressable accessibilityRole="button" onPress={openSettings} style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: DESKTOP.accent }}>
                        <Text style={{ color: "#fff", fontWeight: "700" }}>Open Settings</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                        <Text style={{ color: "#fff", fontWeight: "700" }}>Back</Text>
                    </Pressable>
                </View>
            </View>
        )
    }

    const trackingLabel = tracking === "on"
        ? `Tracking active (${trackingMode ?? "adapter"})`
        : tracking === "off"
            ? "Tracking unavailable — progress will not update"
            : "Connecting to the player…"

    return (
        <View style={{ flex: 1, backgroundColor: "#050506", alignItems: "center", justifyContent: "center", padding: 32, gap: 14 }}>
            <Text style={{ color: DESKTOP.text, fontSize: 26, fontWeight: "800", textAlign: "center" }}>
                {ended ? "Playback finished" : launchState === "failed" ? "The player could not be started" : `Playing in ${prefs.mediaPlayer.toUpperCase()}`}
            </Text>
            <Text style={{ color: DESKTOP.textMuted, textAlign: "center", maxWidth: 640 }}>
                {launchState === "failed"
                    ? launchError ?? "Check the player path in Settings → Media Player."
                    : `${source.media?.title?.userPreferred ?? source.media?.title?.romaji ?? ""}${source.episodeNumber ? ` · Episode ${source.episodeNumber}` : ""}`}
            </Text>
            <Text style={{ color: tracking === "off" ? "#f0a35e" : DESKTOP.textMuted, textAlign: "center" }}>{trackingLabel}</Text>
            <Text style={{ color: DESKTOP.textFaint, textAlign: "center", fontSize: 12, maxWidth: 720 }}>
                {prefs.mediaPlayer === "vlc"
                    ? "Audio / subtitles: VLC menus Audio and Subtitles, or B cycles audio and V cycles subtitles."
                    : prefs.mediaPlayer === "mpc-hc"
                        ? "Audio / subtitles: right-click → Audio / Subtitles, or use A and S."
                        : prefs.mediaPlayer === "mpv"
                            ? "Audio / subtitles: # cycles audio tracks, J cycles subtitle tracks."
                            : "Track selection depends on your player."}
            </Text>
            {tracks.supported ? (
                <View style={{ alignItems: "center", gap: 6 }}>
                    <Pressable accessibilityRole="button" onPress={() => setTrackMenu(trackMenu ? null : "language")} style={{ paddingHorizontal: 20, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                        <Text style={{ color: "#fff", fontWeight: "700" }}>Language</Text>
                    </Pressable>
                    <Text style={{ color: DESKTOP.textMuted, fontSize: 12 }}>
                        {`Audio: ${trackLabel(tracks.audio)} · Subtitles: ${trackLabel(tracks.subtitles, "off")}`}
                    </Text>
                </View>
            ) : null}
            {trackMenu ? (
                <View style={{ position: "absolute", left: 40, right: 40, bottom: 90, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#141416", paddingVertical: 8, maxWidth: 760, alignSelf: "center", width: "100%" }}>
                    <Text style={{ color: DESKTOP.textMuted, fontSize: 12, fontWeight: "700", paddingHorizontal: 18, paddingTop: 8 }}>AUDIO</Text>
                    {tracks.audio.map(track => (
                        <Pressable key={`audio-${track.id}`} accessibilityRole="button" onPress={() => void chooseTrack("audio", track.id)} style={{ paddingHorizontal: 18, paddingVertical: 10 }}>
                            <Text style={{ color: track.selected ? DESKTOP.accent : DESKTOP.text }}>{`${track.label}${track.lang ? ` (${track.lang})` : ""}${track.selected ? "  ✓" : ""}`}</Text>
                        </Pressable>
                    ))}
                    {tracks.audio.length === 0 ? <Text style={{ color: DESKTOP.textMuted, paddingHorizontal: 18, paddingVertical: 8 }}>No audio tracks reported yet.</Text> : null}
                    <Text style={{ color: DESKTOP.textMuted, fontSize: 12, fontWeight: "700", paddingHorizontal: 18, paddingTop: 12 }}>SUBTITLES</Text>
                    <Pressable accessibilityRole="button" onPress={() => void chooseTrack("sub", null)} style={{ paddingHorizontal: 18, paddingVertical: 10 }}>
                        <Text style={{ color: !tracks.subtitles.some(track => track.selected) ? DESKTOP.accent : DESKTOP.text }}>{`Off${!tracks.subtitles.some(track => track.selected) ? "  ✓" : ""}`}</Text>
                    </Pressable>
                    {tracks.subtitles.map(track => (
                        <Pressable key={`sub-${track.id}`} accessibilityRole="button" onPress={() => void chooseTrack("sub", track.id)} style={{ paddingHorizontal: 18, paddingVertical: 10 }}>
                            <Text style={{ color: track.selected ? DESKTOP.accent : DESKTOP.text }}>{`${track.label}${track.lang ? ` (${track.lang})` : ""}${track.selected ? "  ✓" : ""}`}</Text>
                        </Pressable>
                    ))}
                    {tracks.subtitles.length === 0 ? <Text style={{ color: DESKTOP.textMuted, paddingHorizontal: 18, paddingVertical: 8 }}>No subtitle tracks reported yet.</Text> : null}
                    {!tracks.switching ? (
                        <Text style={{ color: "#f0a35e", fontSize: 12, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 6 }}>
                            {tracks.reason ?? "This player does not accept track changes from the app — use its own menu."}
                        </Text>
                    ) : null}
                </View>
            ) : null}
            {launchState === "launching" ? <ActivityIndicator color={DESKTOP.accent} /> : null}
            <View style={{ flexDirection: "row", gap: 12, marginTop: 8, flexWrap: "wrap", justifyContent: "center" }}>
                {nextIntent && ended ? (
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                            setPlaybackIntent(createAnimeEntryPlaybackIntent({ kind: nextIntent.kind, mediaId: nextIntent.mediaId, episodeNumber: nextIntent.episodeNumber }))
                            router.replace({ pathname: "/(app)/entry/anime/[id]", params: { id: String(nextIntent.mediaId), initialView: nextIntent.entryView } } as any)
                        }}
                        style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: DESKTOP.accent }}
                    >
                        <Text style={{ color: "#fff", fontWeight: "700" }}>{`Next episode${nextEpisodeNumber ? ` ${nextEpisodeNumber}` : ""}`}</Text>
                    </Pressable>
                ) : null}
                <Pressable accessibilityRole="button" onPress={() => void openExternal()} style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: ended || launchState === "failed" ? DESKTOP.accent : "rgba(255,255,255,0.12)" }}>
                    <Text style={{ color: "#fff", fontWeight: "700" }}>{ended ? "Replay" : "Open player again"}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={openSettings} style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                    <Text style={{ color: "#fff", fontWeight: "700" }}>Change player</Text>
                </Pressable>
                <Pressable
                    accessibilityRole="button"
                    onPress={() => { void desktop?.closePlayer?.(); router.back() }}
                    style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}
                >
                    <Text style={{ color: "#fff", fontWeight: "700" }}>Close</Text>
                </Pressable>
            </View>
        </View>
    )
}
