/**
 * Tenji's player starts the next episode by remembering what kind of stream it was playing and letting the entry
 * screen replay that choice for another episode (auto-select torrent, debrid, online stream...). The desktop player
 * needs the same mapping; keeping it in one pure function makes it testable without a running video.
 */
export type NextEpisodeIntentKind =
    | "torrentstream-auto-select"
    | "debridstream-auto-select"
    | "onlinestream-play"

export type NextEpisodeIntent = {
    kind: NextEpisodeIntentKind
    mediaId: number
    episodeNumber: number
    /** Which entry tab should open so the intent is picked up. */
    entryView: "torrentstream" | "onlinestream"
}

type SourceAction = string | undefined

function isTorrentStreamAction(action: SourceAction): boolean {
    return !!action && action.startsWith("torrentstream-") && action !== "torrentstream-manual"
}

function isDebridStreamAction(action: SourceAction): boolean {
    return !!action && action.startsWith("debridstream-") && action !== "debridstream-manual"
}

/**
 * Returns the intent for the next episode, or null when the source cannot continue (manual picks, local downloads,
 * unknown actions). Mirrors the branches in Tenji's player route.
 */
export function nextEpisodeIntent(
    action: SourceAction,
    mediaId: number,
    nextEpisodeNumber: number | null | undefined,
): NextEpisodeIntent | null {
    if (!mediaId || !nextEpisodeNumber) return null
    if (isTorrentStreamAction(action)) {
        return { kind: "torrentstream-auto-select", mediaId, episodeNumber: nextEpisodeNumber, entryView: "torrentstream" }
    }
    if (isDebridStreamAction(action)) {
        return { kind: "debridstream-auto-select", mediaId, episodeNumber: nextEpisodeNumber, entryView: "torrentstream" }
    }
    if (action === "onlinestream-play") {
        return { kind: "onlinestream-play", mediaId, episodeNumber: nextEpisodeNumber, entryView: "onlinestream" }
    }
    return null
}

/** The next main episode number after `current`, or null when the current one is the last. */
export function nextEpisodeNumberAfter(episodes: { episodeNumber: number, type?: string }[] | undefined, current: number | undefined): number | null {
    if (!episodes?.length || !current) return null
    const numbers = episodes
        .filter(episode => (episode.type ?? "main") === "main")
        .map(episode => episode.episodeNumber)
        .filter(number => Number.isFinite(number) && number > current)
        .sort((a, b) => a - b)
    return numbers.length ? numbers[0] : null
}
