/**
 * mpv reports its streams through the `track-list` property. These helpers turn that raw structure into the two lists
 * the desktop player needs (audio and subtitles) and give each one a stable label, so the UI can offer real names
 * ("Japanese", "English Signs & Songs") instead of cycling blindly.
 */
export type MpvTrackKind = "audio" | "sub"

export type MpvTrack = {
    id: number
    kind: MpvTrackKind
    label: string
    lang: string | null
    selected: boolean
    external: boolean
    codec: string | null
}

type RawTrack = {
    id?: unknown
    type?: unknown
    title?: unknown
    lang?: unknown
    selected?: unknown
    external?: unknown
    external_filename?: unknown
    codec?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null
}

function readString(value: unknown): string | null {
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : null
}

export function trackLabel(input: { title?: string | null, lang?: string | null, id: number, external?: boolean, externalFilename?: string | null }): string {
    const title = readString(input.title ?? null)
    const lang = readString(input.lang ?? null)
    if (title) return title
    if (lang) return lang.toUpperCase()
    if (input.external) return input.externalFilename ? `External · ${input.externalFilename.split(/[\\/]/).pop()}` : "External"
    return `Track ${input.id}`
}

/** Parses mpv's `track-list` property. Unknown or malformed entries are dropped rather than crashing the player. */
export function parseMpvTrackList(raw: unknown): MpvTrack[] {
    if (!Array.isArray(raw)) return []
    const tracks: MpvTrack[] = []
    for (const item of raw) {
        if (!isRecord(item)) continue
        const entry = item as RawTrack
        const kind = entry.type === "audio" ? "audio" : entry.type === "sub" ? "sub" : null
        if (!kind) continue
        const id = typeof entry.id === "number" ? entry.id : Number(entry.id)
        if (!Number.isFinite(id)) continue
        tracks.push({
            id,
            kind,
            label: trackLabel({
                title: readString(entry.title),
                lang: readString(entry.lang),
                id,
                external: entry.external === true,
                externalFilename: readString(entry.external_filename),
            }),
            lang: readString(entry.lang),
            selected: entry.selected === true,
            external: entry.external === true,
            codec: readString(entry.codec),
        })
    }
    return tracks
}

/** The value mpv expects when a track is picked, or "no" to turn subtitles off. */
export function mpvTrackPropertyValue(id: number | null): number | "no" {
    return id === null ? "no" : id
}
