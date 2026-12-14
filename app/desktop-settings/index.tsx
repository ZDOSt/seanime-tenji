import { DESKTOP } from "@/components/desktop/desktop-theme"
import { TVSettingsScreen } from "@/components/tv/tv-settings-screen"
import * as React from "react"
import { View } from "react-native"

// Settings as a standalone route. The desktop tab shell normally renders it, but screens outside the tabs (the player)
// need a direct entry point so "Open Settings" always lands somewhere.
export default function DesktopSettingsScreen() {
    return (
        <View style={{ flex: 1, backgroundColor: DESKTOP.background }}>
            <TVSettingsScreen />
        </View>
    )
}
