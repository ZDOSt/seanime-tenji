import { atom } from "jotai"

export type DesktopNavRequest = "anime" | "discover" | "lists" | "settings"

/**
 * A route outside the desktop tab shell (e.g. the player screen) can ask it to open on a specific tab. The player sets
 * this then pushes the tabs route; DesktopRouter consumes it on mount so the push lands on the requested screen.
 */
export const desktopNavRequestAtom = atom<DesktopNavRequest | null>(null)
