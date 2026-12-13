/**
 * mpv exposes chapters through the `chapter-list` property. Tenji's player uses them to mark the seek bar (its
 * control bar draws one segment per chapter), so the desktop player parses the same structure and draws the same
 * markers. Malformed entries are dropped: a broken chapter list must never make the seek bar unusable.
 */
export type MpvChapter = {
    index: number
    title: string | null
    start: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null
}

export function parseMpvChapters(raw: unknown): MpvChapter[] {
    if (!Array.isArray(raw)) return []
    const chapters: MpvChapter[] = []
    raw.forEach((item, index) => {
        if (!isRecord(item)) return
        const start = typeof item.time === "number" ? item.time : Number(item.time)
        if (!Number.isFinite(start) || start < 0) return
        const title = typeof item.title === "string" && item.title.trim().length > 0 ? item.title.trim() : null
        chapters.push({ index, title, start })
    })
    return chapters.sort((a, b) => a.start - b.start)
}

/** Marker positions (0..1) for the chapter starts, skipping the redundant marker at 0. */
export function chapterMarkers(chapters: MpvChapter[], duration: number): number[] {
    if (!Number.isFinite(duration) || duration <= 0) return []
    return chapters
        .map(chapter => chapter.start / duration)
        .filter(fraction => fraction > 0.001 && fraction < 0.999)
}
