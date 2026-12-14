import { DesktopHtml5Player } from "@/components/desktop/desktop-html5-player"
import { isDesktopWeb } from "@/lib/desktop-platform"
import { router, useLocalSearchParams } from "expo-router"
import * as React from "react"
import { Text, View } from "react-native"

// Internal diagnostics: proves the Chromium media path on the user's machine without touching their library.
// Reachable at /#/video-test or by adding "?url=<url>" — kept out of the navigation.
const SAMPLE_MP4 = "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4"
const SAMPLE_HLS = "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"

export default function VideoTestScreen() {
    const params = useLocalSearchParams<{ url?: string, title?: string }>()
    const url = typeof params.url === "string" && params.url.startsWith("https://") ? params.url : SAMPLE_MP4
    const sampleTitle = typeof params.title === "string" ? params.title : url === SAMPLE_HLS ? "HLS playback test" : "Playback test"
    if (!isDesktopWeb) {
        return <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Text>Desktop only</Text></View>
    }
    return <DesktopHtml5Player url={url} title={sampleTitle} onClose={() => router.back()} />
}
