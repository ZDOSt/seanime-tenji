import { DesktopHtml5Player } from "@/components/desktop/desktop-html5-player"
import { DesktopMpvPlayer } from "@/components/desktop/desktop-mpv-player"
import { choosePlaybackEngine } from "@/lib/player/engine-choice"
import { useActivePlaybackSource } from "@/lib/player/session"
import * as React from "react"
import { ActivityIndicator, View } from "react-native"

/**
 * Picks the playback engine the way a Windows app should: the Chromium media stack (Media Foundation / hardware
 * decode) whenever it can decode the stream, because it needs no GPU texture sharing; libmpv only for the containers
 * Chromium cannot read (MKV/HEVC) or when the stream needs custom headers the media element cannot send.
 */
export function DesktopPlayer() {
    const source = useActivePlaybackSource()
    const [engine, setEngine] = React.useState<"native" | "mpv">("native")

    const nativeCapable = React.useMemo(
        () => (source ? choosePlaybackEngine({ url: source.url, mimeType: source.mimeType, headers: source.headers }) === "native" : false),
        [source?.url, source?.mimeType, source?.headers],
    )

    React.useEffect(() => {
        setEngine(nativeCapable ? "native" : "mpv")
    }, [source?.id, nativeCapable])

    if (!source) {
        return (
            <View style={{ flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}>
                <ActivityIndicator color="#6d5cf0" />
            </View>
        )
    }

    if (engine === "native") {
        return (
            <DesktopHtml5Player
                url={source.url}
                title={source.media ? (source.media.title?.userPreferred || source.media.title?.romaji || "") : ""}
                episode={source.episodeNumber ? `Episode ${source.episodeNumber}` : undefined}
                onUseMpv={() => setEngine("mpv")}
                mediaId={source.mediaId}
                episodeNumber={source.episodeNumber}
            />
        )
    }
    return <DesktopMpvPlayer />
}
