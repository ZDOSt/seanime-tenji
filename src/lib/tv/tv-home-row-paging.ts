import type { AL_BaseAnime } from "@/api/generated/types"

/**
 * Paging rules for the TV "See all" grid.
 *
 * Only the AniList-backed rows can append pages; the library / my-lists / local
 * rows are finite and must never fetch an extra page. The rules live here (and
 * not in the screen) so they can be unit tested without React or a network.
 */

/** Home row kinds whose full-screen grid can append AniList pages. */
export type TVHomeRowPageableKind = "anime-carousel" | "recently-aired"

const PAGEABLE_KINDS: readonly string[] = ["anime-carousel", "recently-aired"]

/** The subset of AniList's `pageInfo` the grid needs. */
export type TVHomeRowPageInfo = {
    currentPage?: number
    hasNextPage?: boolean
}

export type TVHomeRowPageState = {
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

export type TVHomeRowPageExhaustion = Pick<
    TVHomeRowPageState,
    "itemCount" | "requestedPageSize" | "hasNextPage"
>

/** Finite rows (library, my-lists, local, …) never page. */
export function isTVHomeRowPageable(kind: string | undefined): kind is TVHomeRowPageableKind {
    return !!kind && PAGEABLE_KINDS.includes(kind)
}

/**
 * True when the last page proved there is nothing left to append.
 *
 * The API's `hasNextPage` wins when it is present; otherwise a short page means
 * the row ran out (`AniList` returns fewer than `perPage` on the last page).
 */
export function isTVHomeRowPageExhausted(state: TVHomeRowPageExhaustion): boolean {
    if (state.hasNextPage === false) return true
    if (state.itemCount === null) return false
    if (state.requestedPageSize <= 0) return true
    return state.itemCount < state.requestedPageSize
}

/**
 * Whether the grid may request the next page right now.
 *
 * Requires: a pageable kind, a loaded previous page, no request in flight, and
 * room left according to `isTVHomeRowPageExhausted`.
 */
export function canLoadTVHomeRowNextPage(state: TVHomeRowPageState): boolean {
    if (!isTVHomeRowPageable(state.kind)) return false
    if (state.isFetching) return false
    if (state.itemCount === null) return false
    return !isTVHomeRowPageExhausted(state)
}

/**
 * `getNextPageParam` rule for the appended pages query.
 *
 * Returns undefined on the last page. Uses the API's `currentPage` when it is
 * exposed, but never steps backwards from the page that was actually requested.
 */
export function getNextTVHomeRowPageParam(
    lastPage: { itemCount: number, pageInfo?: TVHomeRowPageInfo },
    lastPageParam: number,
    requestedPageSize: number,
): number | undefined {
    const exhausted = isTVHomeRowPageExhausted({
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
 * grid must not render the same card twice.
 */
export function mergeTVHomeRowPages(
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
