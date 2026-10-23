import type {
    Anime_EntryLibraryData,
    Anime_EntryListData,
    Anime_NakamaEntryLibraryData,
} from "@/api/generated/types"

/**
 * Extra per-entry progress data that is not available from the AniList atoms,
 * used by the local "On Seanime Server" row.
 */
export type TVMediaMeta = {
    listData?: Anime_EntryListData
    libraryData?: Anime_EntryLibraryData
    nakamaLibraryData?: Anime_NakamaEntryLibraryData
}
