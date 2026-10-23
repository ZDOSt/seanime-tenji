import type { AL_BaseAnime } from "@/api/generated/types"

/**
 * Paging rules for a home row's full-screen "See all" list.
 *
 * Only the AniList-backed rows can append pages; the library / my-lists / local
 * rows are finite and must never fetch an extra page. The rules live here (and
 * not in the screens) so they can be unit tested without React or a network.
 *
 * Shared by the phone list and the TV grid.
 */

/** Home row kinds whose full-screen list can append AniList pages. */
export type HomeRowPageableKind =
    | "anime-carousel"
    | "recently-aired"
    | "discover-trending"
    | "discover-current-season"
    | "discover-past-season"
    | "discover-upcoming"
    | "discover-movies"

const PAGEABLE_KINDS: readonly string[] = [
    "anime-carousel",
    "recently-aired",
    "discover-trending",
    "discover-current-season",
    "discover-past-season",
    "discover-upcoming",
    "discover-movies",
]

/** The subset of AniList's `pageInfo` the list needs. */
export type HomeRowPageInfo = {
    currentPage?: number
    hasNextPage?: boolean
}

export type HomeRowPageState = {
    kind: string | undefined
    /** Raw items in the last fetched page, before any client-side filtering. */
    itemCount: number | null
    /** The `perPage` that page was requested with. */
    requestedPageSize: number
    /** The API's `pageInfo.hasNextPage`, when the response exposes one. */
    hasNextPage?: boolean
    /** A page request is already in flight. */
    isFetching: boolean
}

export type HomeRowPageExhaustion = Pick<
    HomeRowPageState,
    "itemCount" | "requestedPageSize" | "hasNextPage"
>

/** Finite rows (library, my-lists, local, …) never page. */
export function isHomeRowPageable(kind: string | undefined): kind is HomeRowPageableKind {
    return !!kind && PAGEABLE_KINDS.includes(kind)
}

/**
 * True when the last page proved there is nothing left to append.
 *
 * The API's `hasNextPage` wins when it is present; otherwise a short page means
 * the row ran out (`AniList` returns fewer than `perPage` on the last page).
 */
export function isHomeRowPageExhausted(state: HomeRowPageExhaustion): boolean {
    if (state.hasNextPage === false) return true
    if (state.itemCount === null) return false
    if (state.requestedPageSize <= 0) return true
    return state.itemCount < state.requestedPageSize
}

/**
 * Whether the list may request the next page right now.
 *
 * Requires: a pageable kind, a loaded previous page, no request in flight, and
 * room left according to `isHomeRowPageExhausted`.
 */
export function canLoadHomeRowNextPage(state: HomeRowPageState): boolean {
    if (!isHomeRowPageable(state.kind)) return false
    if (state.isFetching) return false
    if (state.itemCount === null) return false
    return !isHomeRowPageExhausted(state)
}

/**
 * `getNextPageParam` rule for the appended pages query.
 *
 * Returns undefined on the last page. Uses the API's `currentPage` when it is
 * exposed, but never steps backwards from the page that was actually requested.
 */
export function getNextHomeRowPageParam(
    lastPage: { itemCount: number, pageInfo?: HomeRowPageInfo },
    lastPageParam: number,
    requestedPageSize: number,
): number | undefined {
    const exhausted = isHomeRowPageExhausted({
        itemCount: lastPage.itemCount,
        requestedPageSize,
        hasNextPage: lastPage.pageInfo?.hasNextPage,
    })
    if (exhausted) return undefined

    const currentPage = lastPage.pageInfo?.currentPage
    const base = typeof currentPage === "number" && Number.isFinite(currentPage)
        ? Math.max(currentPage, lastPageParam)
        : lastPageParam
    return base + 1
}

/**
 * Appends fetched pages into one list, keeping the first occurrence of each id.
 *
 * Paging can overlap when the underlying list shifts between requests, so the
 * list must not render the same card twice.
 */
export function mergeHomeRowPages(
    pages: ReadonlyArray<ReadonlyArray<AL_BaseAnime | null | undefined> | null | undefined>,
): AL_BaseAnime[] {
    const seen = new Set<number>()
    const merged: AL_BaseAnime[] = []

    for (const page of pages) {
        if (!page) continue
        for (const item of page) {
            if (!item || seen.has(item.id)) continue
            seen.add(item.id)
            merged.push(item)
        }
    }

    return merged
}
