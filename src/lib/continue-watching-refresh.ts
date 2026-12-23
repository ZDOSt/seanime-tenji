/**
 * Shared rules for the Continue Watching manual/auto refresh affordances.
 * Pure functions so they can be unit-tested without React Native.
 */

/** Fallback polling interval while the library screen is focused and the app is in the foreground. */
export const CONTINUE_WATCHING_REFRESH_INTERVAL_MS = 60_000

/** How far a touch swipe-right on the Continue Watching row must travel before it refreshes. */
export const CONTINUE_REFRESH_SWIPE_THRESHOLD_PX = 64

/** Minimum pointer travel (px) before mouse movement counts as mouse usage. */
export const DESKTOP_POINTER_MOVEMENT_THRESHOLD_PX = 4

export type DesktopInputMode = "mouse" | "keyboard"

export function shouldTriggerContinueRefreshFromLeft(params: {
    firstCardFocused: boolean
    refreshing: boolean
}): boolean {
    return params.firstCardFocused && !params.refreshing
}

export function shouldShowContinueRefreshHint(params: {
    firstCardFocused: boolean
    refreshing: boolean
    justUpdated: boolean
}): boolean {
    return params.firstCardFocused && !params.refreshing && !params.justUpdated
}

export function shouldShowDesktopRefreshButton(params: {
    inputMode: DesktopInputMode
    firstCardHovered: boolean
    buttonHovered: boolean
    refreshing: boolean
}): boolean {
    return params.inputMode === "mouse" && (params.firstCardHovered || params.buttonHovered) && !params.refreshing
}

export function shouldTriggerSwipeRightRefresh(params: {
    atRowStart: boolean
    deltaX: number
    thresholdPx?: number
}): boolean {
    const threshold = params.thresholdPx ?? CONTINUE_REFRESH_SWIPE_THRESHOLD_PX
    return params.atRowStart && params.deltaX >= threshold
}

export function nextDesktopInputMode(
    current: DesktopInputMode,
    event: { type: "keydown" | "pointermove" | "pointerdown" | "wheel", deltaX?: number, deltaY?: number },
): DesktopInputMode {
    if (event.type === "keydown") return "keyboard"
    if (event.type === "pointermove") {
        const travel = Math.abs(event.deltaX ?? 0) + Math.abs(event.deltaY ?? 0)
        return travel >= DESKTOP_POINTER_MOVEMENT_THRESHOLD_PX ? "mouse" : current
    }
    return "mouse"
}
