import { DesktopDiscoverScreen } from "@/components/desktop/desktop-discover-screen"
import { DesktopLibraryScreen } from "@/components/desktop/desktop-library-screen"
import { DESKTOP } from "@/components/desktop/desktop-theme"
import { DesktopFrame, type DesktopNavKey } from "@/components/desktop/desktop-kit"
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

    if (active === "anime") return <DesktopLibraryScreen onNavigate={setActive} />
    if (active === "discover") return <DesktopDiscoverScreen />
    if (active === "lists") {
        return (
            <DesktopFrame active="lists" onNavigate={setActive}>
                <TVMyListsScreen />
            </DesktopFrame>
        )
    }
    return (
        <DesktopFrame active="settings" onNavigate={setActive}>
            <TVSettingsScreen />
        </DesktopFrame>
    )
}
