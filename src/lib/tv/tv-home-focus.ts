/**
 * Remembers which home row's "See all" tile was pressed, so returning from the
 * full-screen row grid can put the D-pad focus back on that tile.
 *
 * Module-level (like `lib/ui/list-memory`) because the home screen can be
 * re-rendered/remounted while the grid is open, and because only one row is
 * ever being restored. A single pending entry is intentional: navigating to a
 * row replaces any older one.
 */
export const TV_HOME_FOCUS_TTL_MS = 30 * 60 * 1000

type PendingTVHomeFocus = {
    rowKey: string
    at: number
}

let pending: PendingTVHomeFocus | null = null

export function rememberTVHomeRowFocus(rowKey: string, now = Date.now()): void {
    pending = { rowKey, at: now }
}

export function consumeTVHomeRowFocus(now = Date.now()): string | null {
    const entry = pending
    pending = null
    if (!entry) return null
    if (now - entry.at > TV_HOME_FOCUS_TTL_MS) return null
    return entry.rowKey
}

/** Clears the pending focus — used by tests only. */
export function __resetTVHomeFocus(): void {
    pending = null
}
