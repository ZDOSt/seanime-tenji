/**
 * An episode counts as watched once the end credits are reached, not only at the very end.
 * 80% matches the server's own "Automatically update progress" option (Settings → Episodes) and the
 * playback-manager completion threshold (0.8), so every client agrees on when an episode is done.
 */
export const EPISODE_COMPLETION_THRESHOLD = 0.8

export function isEpisodeComplete(
    positionSeconds: number,
    durationSeconds: number,
    eofReached: boolean = false,
): boolean {
    if (eofReached) return true
    if (!Number.isFinite(positionSeconds) || !Number.isFinite(durationSeconds)) return false
    if (durationSeconds <= 0) return false
    return positionSeconds / durationSeconds >= EPISODE_COMPLETION_THRESHOLD
}
