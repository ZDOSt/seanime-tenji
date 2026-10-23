import { buildSeaQuery } from "@/api/client/requests"
import type { AnilistListAnime_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { AL_BaseAnime, AL_ListAnime, AL_ListRecentAnime } from "@/api/generated/types"
import { useServerUrl } from "@/atoms/server.atoms"
import {
    getRecentAnime,
    getRecentlyAiredVariables,
    RECENTLY_AIRED_PAGE_SIZE,
} from "@/components/features/discover/discover-queries"
import { ANIME_CAROUSEL_PAGE_SIZE } from "@/lib/home/anime-carousel-query"
import { DISCOVER_ANIME_PAGE_SIZE } from "@/lib/discover/discover-row-query"
import {
    canLoadHomeRowNextPage,
    getNextHomeRowPageParam,
    mergeHomeRowPages,
    type HomeRowPageInfo,
} from "@/lib/home/home-row-paging"
import { useInfiniteQuery } from "@tanstack/react-query"
import * as React from "react"

/**
 * Extra pages for a home row's "See all" list.
 *
 * Page 1 always comes from the same query the home row used (so opening the
 * list stays a cache hit). This hook only ever fetches page 2 and later, and
 * only after the user actually reaches the bottom of the list — enabling the
 * query is what requests the first extra page, so it must stay lazy.
 */

export type HomeRowPageOne = {
    /** Raw item count of page 1, before client-side filtering; null while loading. */
    itemCount: number | null
    hasNextPage?: boolean
}

export type HomeRowMorePages = {
    /** Appended items, deduplicated across appended pages. */
    items: AL_BaseAnime[]
    canLoadMore: boolean
    isLoadingMore: boolean
    loadMore: () => void
}

type HomeRowFetchedPage = {
    items: AL_BaseAnime[]
    /** Raw items returned, used for the "short page = done" rule. */
    itemCount: number
    pageInfo?: HomeRowPageInfo
}

function useHomeRowMorePages({
    kind,
    queryKey,
    enabled,
    pageSize,
    pageOne,
    fetchPage,
}: {
    kind: string
    queryKey: readonly unknown[]
    enabled: boolean
    pageSize: number
    pageOne: HomeRowPageOne
    fetchPage: (page: number) => Promise<HomeRowFetchedPage>
}): HomeRowMorePages {
    const [armed, setArmed] = React.useState(false)
    const fetchPageRef = React.useRef(fetchPage)
    fetchPageRef.current = fetchPage
    // Synchronous latch: two focus events in the same tick must not both request
    // the same page (React state would still be stale). Cleared once the query
    // settles.
    const requestedPageRef = React.useRef<number | null>(null)

    const canStart = enabled && canLoadHomeRowNextPage({
        kind,
        itemCount: pageOne.itemCount,
        requestedPageSize: pageSize,
        hasNextPage: pageOne.hasNextPage,
        isFetching: false,
    })

    const query = useInfiniteQuery({
        queryKey,
        enabled: canStart && armed,
        initialPageParam: 2,
        queryFn: ({ pageParam }) => fetchPageRef.current(pageParam),
        getNextPageParam: (lastPage, _allPages, lastPageParam) => getNextHomeRowPageParam(
            lastPage,
            lastPageParam,
            pageSize,
        ),
    })

    const items = React.useMemo(
        () => mergeHomeRowPages(query.data?.pages.map(page => page.items) ?? []),
        [query.data?.pages],
    )

    React.useEffect(() => {
        if (!query.isFetching) requestedPageRef.current = null
    }, [query.dataUpdatedAt, query.isError, query.isFetching])

    const canLoadMore = canStart
        && !query.isFetching
        && (!armed || query.hasNextPage || query.isError)

    const { fetchNextPage, refetch } = query
    const pagesLoaded = query.data?.pages.length ?? 0

    const loadMore = React.useCallback(() => {
        if (!canLoadMore) return

        if (!armed) {
            requestedPageRef.current = 2
            setArmed(true)
            return
        }

        const nextPage = 2 + pagesLoaded
        if (requestedPageRef.current === nextPage) return
        requestedPageRef.current = nextPage

        if (query.isError) {
            void refetch()
            return
        }
        void fetchNextPage()
    }, [armed, canLoadMore, fetchNextPage, pagesLoaded, query.isError, refetch])

    return {
        items,
        canLoadMore,
        isLoadingMore: armed && query.isFetching,
        loadMore,
    }
}

/** Extra `anime-carousel` pages, built from the row's page-1 variables. */
export function useAnimeCarouselMorePages(
    variables: AnilistListAnime_Variables | undefined,
    pageOne: HomeRowPageOne,
    enabled: boolean,
): HomeRowMorePages {
    const serverUrl = useServerUrl()
    const fetchPage = React.useCallback(async (page: number): Promise<HomeRowFetchedPage> => {
        if (!variables) return { items: [], itemCount: 0 }

        const result = await buildSeaQuery<AL_ListAnime>({
            serverUrl,
            endpoint: API_ENDPOINTS.ANILIST.AnilistListAnime.endpoint,
            method: API_ENDPOINTS.ANILIST.AnilistListAnime.methods[0],
            data: { ...variables, page },
        })
        const media = result?.Page?.media ?? []

        return {
            items: media.filter(Boolean) as AL_BaseAnime[],
            itemCount: media.length,
            pageInfo: result?.Page?.pageInfo,
        }
    }, [serverUrl, variables])

    return useHomeRowMorePages({
        kind: "anime-carousel",
        queryKey: ["home-row-more", "anime-carousel", variables, serverUrl],
        enabled: enabled && !!variables && !!serverUrl,
        pageSize: ANIME_CAROUSEL_PAGE_SIZE,
        pageOne,
        fetchPage,
    })
}

/**
 * Extra `recently-aired` pages.
 *
 * `now` must be the timestamp page 1 used, otherwise the airing window would
 * shift between pages.
 */
export function useRecentlyAiredMorePages(
    now: number | undefined,
    pageOne: HomeRowPageOne,
    enabled: boolean,
): HomeRowMorePages {
    const serverUrl = useServerUrl()
    const fetchPage = React.useCallback(async (page: number): Promise<HomeRowFetchedPage> => {
        if (!now) return { items: [], itemCount: 0 }

        const result = await buildSeaQuery<AL_ListRecentAnime>({
            serverUrl,
            endpoint: API_ENDPOINTS.ANILIST.AnilistListRecentAiringAnime.endpoint,
            method: API_ENDPOINTS.ANILIST.AnilistListRecentAiringAnime.methods[0],
            data: getRecentlyAiredVariables(now, page),
        })
        const schedules = result?.Page?.airingSchedules ?? []

        return {
            items: getRecentAnime(schedules),
            itemCount: schedules.length,
            pageInfo: result?.Page?.pageInfo,
        }
    }, [now, serverUrl])

    return useHomeRowMorePages({
        kind: "recently-aired",
        queryKey: ["home-row-more", "recently-aired", now, serverUrl],
        enabled: enabled && !!now && !!serverUrl,
        pageSize: RECENTLY_AIRED_PAGE_SIZE,
        pageOne,
        fetchPage,
    })
}

/**
 * Extra pages for a Discover row.
 *
 * Every pageable Discover row is the same `AnilistListAnime` query — only its
 * variables differ — so one hook covers them all. `kind` still goes through the
 * shared pageable check, so a Discover row that is ever added without updating
 * the paging rules cannot append pages by accident.
 */
export function useDiscoverAnimeListMorePages(
    kind: string,
    variables: AnilistListAnime_Variables | undefined,
    pageOne: HomeRowPageOne,
    enabled: boolean,
): HomeRowMorePages {
    const serverUrl = useServerUrl()
    const fetchPage = React.useCallback(async (page: number): Promise<HomeRowFetchedPage> => {
        if (!variables) return { items: [], itemCount: 0 }

        const result = await buildSeaQuery<AL_ListAnime>({
            serverUrl,
            endpoint: API_ENDPOINTS.ANILIST.AnilistListAnime.endpoint,
            method: API_ENDPOINTS.ANILIST.AnilistListAnime.methods[0],
            // Only the page changes; sort/status/season/genre stay page 1's.
            data: { ...variables, page },
        })
        const media = result?.Page?.media ?? []

        return {
            items: media.filter(Boolean) as AL_BaseAnime[],
            itemCount: media.length,
            pageInfo: result?.Page?.pageInfo,
        }
    }, [serverUrl, variables])

    return useHomeRowMorePages({
        kind,
        queryKey: ["home-row-more", "discover-anime", kind, variables, serverUrl],
        enabled: enabled && !!variables && !!serverUrl,
        pageSize: DISCOVER_ANIME_PAGE_SIZE,
        pageOne,
        fetchPage,
    })
}
