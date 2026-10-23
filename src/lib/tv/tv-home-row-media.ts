import type { AL_AnimeCollection, AL_BaseAnime } from "@/api/generated/types"
import type { TVHomeRowSource } from "@/lib/tv/tv-home-row-source"

/**
 * Select the media for one "My lists" row from the raw AniList collection.
 *
 * The TV home builds one shelf per status (or per custom list), and the
 * full-screen grid re-runs the same selection from its route params, so both
 * paths share this function.
 */
export function selectMyListMedia(
    collection: AL_AnimeCollection | undefined,
    source: Pick<TVHomeRowSource, "status" | "customListName">,
): AL_BaseAnime[] {
    const lists = collection?.MediaListCollection?.lists ?? []

    if (source.customListName) {
        const custom = lists.find(list => list.name?.trim() === source.customListName)
        return custom?.entries?.flatMap(entry => entry.media ? [entry.media] : []) ?? []
    }

    if (!source.status) return []

    const list = lists.find(list => !list.isCustomList && list.status === source.status)
    return list?.entries?.flatMap(entry => entry.media ? [entry.media] : []) ?? []
}
