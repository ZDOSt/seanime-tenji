import { Platform } from "react-native"

/**
 * The desktop build compiles to web but is meant to show the TV interface: a single focused card, directional
 * navigation with arrow keys and mouse hover, Enter to select. react-native-web reports neither isTV nor isTVOS,
 * so every route-level "should this be the TV experience" decision goes through this flag instead of Platform.isTV.
 */
export const isTVInterface = Platform.isTV || Platform.OS === "web"

/** True when the app is the desktop build: web output hosted by the Electron shell. */
export const isDesktopWeb = Platform.OS === "web"
