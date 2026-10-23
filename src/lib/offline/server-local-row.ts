import type { AL_BaseAnime } from "@/api/generated/types"
import {
    getServerLocalEpisodeCount,
    parseServerLocalAnimeEntry,
    type ServerLocalAnimeRecord,
} from "@/lib/offline/server-local-store"
import type { TVMediaMeta } from "@/lib/tv/tv-media-meta"

export type ServerLocalHomeRow = {
    media: AL_BaseAnime[]
    badgeById: ReadonlyMap<number, string>
    metaById: ReadonlyMap<number, TVMediaMeta>
}

/**
 * Turn the on-device server-local snapshots into the TV card data for the
 * "On Seanime Server" row. Shared by the home row and the full-screen grid so
 * both show the same badge/progress information.
 */
export function buildServerLocalHomeRow(records: ReadonlyArray<ServerLocalAnimeRecord>): ServerLocalHomeRow {
    const media: AL_BaseAnime[] = []
    const badgeById = new Map<number, string>()
    const metaById = new Map<number, TVMediaMeta>()

    for (const record of records) {
        const entry = parseServerLocalAnimeEntry(record)
        if (!entry?.media) continue

        media.push(entry.media)
        badgeById.set(record.mediaId, `Server · ${getServerLocalEpisodeCount(record)}`)
        metaById.set(record.mediaId, {
            listData: entry.listData,
            libraryData: entry.libraryData,
            nakamaLibraryData: entry.nakamaLibraryData,
        })
    }

    return { media, badgeById, metaById }
}
