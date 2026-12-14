import { DesktopLibraryScreen } from "@/components/desktop/desktop-library-screen"
import { DESKTOP } from "@/components/desktop/desktop-theme"
import { DesktopTopBar, type DesktopNavKey } from "@/components/desktop/desktop-kit"
import { TVDiscoverScreen } from "@/components/tv/tv-discover-screen"
import { TVMyListsScreen } from "@/components/tv/tv-my-lists-screen"
import { TVSettingsScreen } from "@/components/tv/tv-settings-screen"
import { desktopNavRequestAtom } from "@/atoms/desktop-nav.atoms"
import { useAtom } from "jotai"
import { usePathname } from "expo-router"
import * as React from "react"
import { View } from "react-native"

/**
 * Desktop shell router. The tab navigator is a phone/TV concept and does not lay out under react-native-web, so the
 * desktop build switches its screens here instead. Discover, My Lists and Settings reuse Tenji's TV screens — they
 * carry their own scroll containers and data hooks — under the desktop top bar.
 */
function navKeyFromPath(pathname: string): DesktopNavKey | null {
    if (pathname.includes("/discover")) return "discover"
    if (pathname.includes("/my-lists")) return "lists"
    if (pathname.includes("/profile") || pathname.includes("/settings")) return "settings"
    if (pathname.includes("/library") || pathname === "/" || pathname === "") return "anime"
    return null
}

export function DesktopRouter() {
    const [navRequest, setNavRequest] = useAtom(desktopNavRequestAtom)
    const [active, setActive] = React.useState<DesktopNavKey>(navRequest ?? "anime")
    const pathname = usePathname()

    React.useEffect(() => {
        if (navRequest) {
            setActive(navRequest)
            setNavRequest(null)
        }
    }, [navRequest, setNavRequest])

    // Routes can target a tab from outside this screen (e.g. the player's "Open Settings"): follow the URL so those
    // pushes land on the right screen instead of being ignored by the local state.
    React.useEffect(() => {
        const fromPath = navKeyFromPath(pathname ?? "")
        if (fromPath) setActive(fromPath)
    }, [pathname])

    let content: React.ReactNode
    if (active === "anime") {
        content = <DesktopLibraryScreen onNavigate={setActive} />
    } else if (active === "discover") {
        content = <TVDiscoverScreen />
    } else if (active === "lists") {
        content = <TVMyListsScreen />
    } else {
        content = <TVSettingsScreen />
    }

    return (
        <View style={{ flex: 1, backgroundColor: DESKTOP.background }}>
            {active === "anime" ? null : <DesktopTopBar active={active} onNavigate={setActive} />}
            <View style={{ flex: 1 }}>{content}</View>
        </View>
    )
}
