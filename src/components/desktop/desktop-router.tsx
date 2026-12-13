import { DesktopLibraryScreen } from "@/components/desktop/desktop-library-screen"
import { DESKTOP } from "@/components/desktop/desktop-theme"
import { DesktopPage, DesktopSectionHeader, type DesktopNavKey } from "@/components/desktop/desktop-kit"
import * as React from "react"
import { Text, View } from "react-native"

/**
 * Desktop shell router. The tab navigator is a phone/TV concept and does not lay out under react-native-web, so the
 * desktop build switches its screens here instead. Entry pages and the player remain real expo-router routes and are
 * pushed on top of this shell.
 */
export function DesktopRouter() {
    const [active, setActive] = React.useState<DesktopNavKey>("anime")

    if (active === "anime") {
        return <DesktopLibraryScreen onNavigate={setActive} />
    }

    return (
        <DesktopPage active={active} onNavigate={setActive}>
            <DesktopSectionHeader title={active === "discover" ? "Discover" : active === "lists" ? "My Lists" : "Settings"} />
            <View style={{ paddingHorizontal: DESKTOP.gutter }}>
                <Text style={{ color: DESKTOP.textMuted, fontSize: 14 }}>
                    This section is the next screen to port.
                </Text>
            </View>
        </DesktopPage>
    )
}
