/**
 * Desktop playback reports watch progress to the server so Continue Watching and AniList progress stay in sync, just
 * like Tenji's player does. Reports are throttled: one every ten seconds while playing, plus one when playback stops.
 */
export const PROGRESS_REPORT_INTERVAL_MS = 10_000

export function shouldReportProgress(lastReportedAt: number, now: number, intervalMs: number = PROGRESS_REPORT_INTERVAL_MS): boolean {
    if (!Number.isFinite(now)) return false
    if (!lastReportedAt) return true
    return now - lastReportedAt >= intervalMs
}

/** Progress is only worth sending when the media is actually known and has advanced. */
export function isReportableProgress(mediaId: number | undefined, episodeNumber: number | undefined, currentTime: number, duration: number): boolean {
    if (!mediaId || !episodeNumber) return false
    if (!Number.isFinite(currentTime) || !Number.isFinite(duration)) return false
    if (currentTime <= 0 || duration <= 0) return false
    return currentTime <= duration + 5
}
