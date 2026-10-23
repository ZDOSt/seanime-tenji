import type { AnilistListAnime_Variables } from "@/api/generated/endpoint.types"
import type { AL_BaseAnime } from "@/api/generated/types"
import { useAnilistListAnime, useAnilistListMissedSequels, useGetRawAnimeCollection } from "@/api/hooks/anilist.hooks"
import { useGetHomeItems } from "@/api/hooks/status.hooks"
import { useDiscoverRecentlyAired } from "@/components/features/discover/discover-queries"
import { useAnimeLibraryCollection } from "@/hooks/use-anime-library-collection"
import { getAnimeCarouselVariables } from "@/lib/home/anime-carousel-query"
import { normalizeTVHomeItems } from "@/lib/home/home-items"
import { useServerLocalAnimeRecords } from "@/lib/offline"
import { buildServerLocalHomeRow } from "@/lib/offline/server-local-row"
import { mergeTVHomeRowPages } from "@/lib/tv/tv-home-row-paging"
import { selectMyListMedia } from "@/lib/tv/tv-home-row-media"
import type { TVHomeRowSource } from "@/lib/tv/tv-home-row-source"
import type { TVMediaMeta } from "@/lib/tv/tv-media-meta"
import {
    useAnimeCarouselMorePages,
    useRecentlyAiredMorePages,
    type TVHomeRowMorePages,
    type TVHomeRowPageOne,
} from "@/hooks/use-tv-home-row-pages"
import * as React from "react"

const EMPTY_MEDIA: AL_BaseAnime[] = []
const EMPTY_CAROUSEL_VARIABLES: AnilistListAnime_Variables = {}
const EMPTY_LOCAL_ROW: ReturnType<typeof buildServerLocalHomeRow> = {
    media: EMPTY_MEDIA,
    badgeById: new Map(),
    metaById: new Map(),
}

const NOOP = () => undefined
const EMPTY_MORE: TVHomeRowMorePages = {
    items: EMPTY_MEDIA,
    canLoadMore: false,
    isLoadingMore: false,
    loadMore: NOOP,
}

export type TVHomeRowMedia = {
    media: AL_BaseAnime[]
    isLoading: boolean
    /** Whether the grid may append another page right now. */
    canLoadMore: boolean
    isLoadingMore: boolean
    /** Requests the next page; a no-op for finite rows. */
    loadMore: () => void
    badgeById?: ReadonlyMap<number, string>
    metaById?: ReadonlyMap<number, TVMediaMeta>
}

/**
 * Rebuilds one TV home row's complete media list from the row source.
 *
 * Every underlying query is the same hook the home screen uses; only the one
 * matching the source is enabled, so opening a grid refetches at most that
 * row's own data (and usually reuses the home screen's cache).
 */
export function useTVHomeRowMedia(source: TVHomeRowSource | null): TVHomeRowMedia {
    const kind = source?.kind
    const status = source?.status
    const customListName = source?.customListName
    const homeItemId = source?.homeItemId

    const library = useAnimeLibraryCollection({ enabled: kind === "library" })
    const rawList = useGetRawAnimeCollection(kind === "my-list")
    const localRecords = useServerLocalAnimeRecords()
    const recentlyAired = useDiscoverRecentlyAired(kind === "recently-aired")
    const missedSequels = useAnilistListMissedSequels(kind === "missed-sequels")
    const homeItemsQuery = useGetHomeItems({ enabled: kind === "anime-carousel" })

    const localRow = React.useMemo(
        () => kind === "local" ? buildServerLocalHomeRow(localRecords) : EMPTY_LOCAL_ROW,
        [kind, localRecords],
    )

    const carouselItem = React.useMemo(() => {
        if (kind !== "anime-carousel" || !homeItemId) return undefined
        return normalizeTVHomeItems(homeItemsQuery.data).find(item => item.id === homeItemId)
    }, [homeItemId, homeItemsQuery.data, kind])

    const carouselVariables = React.useMemo(
        () => carouselItem ? getAnimeCarouselVariables(carouselItem) : undefined,
        [carouselItem],
    )

    const carousel = useAnilistListAnime(
        carouselVariables ?? EMPTY_CAROUSEL_VARIABLES,
        kind === "anime-carousel" && !!carouselVariables,
    )

    const libraryMedia = React.useMemo(() => {
        if (kind !== "library" || !status) return EMPTY_MEDIA
        const list = library.libraryCollectionList.find(entry => entry?.type === status)
        return list?.entries?.flatMap(entry => entry.media ? [entry.media] : []) ?? EMPTY_MEDIA
    }, [kind, library.libraryCollectionList, status])

    const myListMedia = React.useMemo(() => {
        if (kind !== "my-list" || (!status && !customListName)) return EMPTY_MEDIA
        return selectMyListMedia(rawList.data, { status, customListName })
    }, [customListName, kind, rawList.data, status])

    const missedMedia = React.useMemo(() => (
        (missedSequels.data ?? EMPTY_MEDIA).filter(Boolean)
    ), [missedSequels.data])

    const carouselMedia = React.useMemo(() => (
        carousel.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] ?? EMPTY_MEDIA
    ), [carousel.data?.Page?.media])

    // Page 1 stays the home row's query; these hooks only append pages after it.
    const carouselPageOne = React.useMemo<TVHomeRowPageOne>(() => ({
        itemCount: carousel.data?.Page?.media?.length ?? null,
        hasNextPage: carousel.data?.Page?.pageInfo?.hasNextPage,
    }), [carousel.data])

    const carouselMore = useAnimeCarouselMorePages(
        carouselVariables,
        carouselPageOne,
        kind === "anime-carousel",
    )

    const recentlyAiredPageOne = React.useMemo<TVHomeRowPageOne>(() => ({
        itemCount: recentlyAired.data?.Page?.airingSchedules?.length ?? null,
        hasNextPage: recentlyAired.data?.Page?.pageInfo?.hasNextPage,
    }), [recentlyAired.data])

    const recentlyAiredMore = useRecentlyAiredMorePages(
        recentlyAired.now,
        recentlyAiredPageOne,
        kind === "recently-aired",
    )

    const carouselPagedMedia = React.useMemo(
        () => mergeTVHomeRowPages([carouselMedia, carouselMore.items]),
        [carouselMedia, carouselMore.items],
    )

    const recentlyAiredPagedMedia = React.useMemo(
        () => mergeTVHomeRowPages([recentlyAired.media, recentlyAiredMore.items]),
        [recentlyAired.media, recentlyAiredMore.items],
    )

    const media = kind === "library"
        ? libraryMedia
        : kind === "my-list"
            ? myListMedia
            : kind === "local"
                ? localRow.media
                : kind === "recently-aired"
                    ? recentlyAiredPagedMedia
                    : kind === "missed-sequels"
                        ? missedMedia
                        : kind === "anime-carousel"
                            ? carouselPagedMedia
                            : EMPTY_MEDIA

    const isLoading = kind === "library"
        ? library.isLoading
        : kind === "my-list"
            ? rawList.isLoading
            : kind === "recently-aired"
                ? recentlyAired.isLoading
                : kind === "missed-sequels"
                    ? missedSequels.isLoading
                    : kind === "anime-carousel"
                        ? homeItemsQuery.isLoading || carousel.isLoading
                        : false

    const more = kind === "anime-carousel"
        ? carouselMore
        : kind === "recently-aired"
            ? recentlyAiredMore
            : EMPTY_MORE

    return {
        media,
        isLoading,
        canLoadMore: more.canLoadMore,
        isLoadingMore: more.isLoadingMore,
        loadMore: more.loadMore,
        badgeById: kind === "local" ? localRow.badgeById : undefined,
        metaById: kind === "local" ? localRow.metaById : undefined,
    }
}
