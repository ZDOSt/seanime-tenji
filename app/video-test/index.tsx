import { DesktopHtml5Player } from "@/components/desktop/desktop-html5-player"
import { isDesktopWeb } from "@/lib/desktop-platform"
import { router } from "expo-router"
import * as React from "react"
import { Text, View } from "react-native"

// Internal diagnostics: proves the Chromium media path on the user's machine without touching their library.
// Reachable at /#/video-test or by adding "?url=<url>" — kept out of the navigation.
const SAMPLE_URL = "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4"

export default function VideoTestScreen() {
    const url = SAMPLE_URL
    if (!isDesktopWeb) {
        return <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Text>Desktop only</Text></View>
    }
    return <DesktopHtml5Player url={url} title="Playback test" onClose={() => router.back()} />
}
