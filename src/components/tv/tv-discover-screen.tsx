import { TVFocusGuideView } from "@/lib/tv-compat"
import type { AL_BaseAnime } from "@/api/generated/types"
import { useServerStatus } from "@/atoms/server.atoms"
import {
    getCurrentSeasonLabel,
    getPreviousSeasonLabel,
    useDiscoverCurrentSeasonAnime,
    useDiscoverMissedSequels,
    useDiscoverPastSeasonAnime,
    useDiscoverRecentlyAired,
    useDiscoverTrendingAnime,
    useDiscoverTrendingMovies,
    useDiscoverUpcomingAnime,
} from "@/components/features/discover/discover-queries"
import { OfflineBanner } from "@/components/shared/offline-banner"
import { TV, TVButton, TVHeroCarousel, type TVHeroItem, TVPageSkeleton, TVPillButton, TVShelf, tvSize } from "@/components/tv"
import { cleanHtml, mediaTitle } from "@/lib/media-metadata"
import { HOME_ROW_LIMIT, type HomeRowSource, toHomeRowRouteParams } from "@/lib/home/home-row-source"
import { useIsServerConnected } from "@/lib/offline"
import { SEARCH_MEDIA_GENRES } from "@/lib/search/search-constants"
import { consumeTVHomeRowFocus, rememberTVHomeRowFocus } from "@/lib/tv/tv-home-focus"
import Ionicons from "@expo/vector-icons/Ionicons"
import { router, useFocusEffect, useIsFocused } from "expo-router"
import * as React from "react"
import { FlatList, Pressable, ScrollView, Text, View } from "react-native"

type Shelf = {
    key: string
    title: string
    media: AL_BaseAnime[]
    /** Rows that can append pages also get a See all tile into the TV grid. */
    source?: HomeRowSource
}

export function TVDiscoverScreen() {
    const isFocused = useIsFocused()
    const isConnected = useIsServerConnected()
    const serverStatus = useServerStatus()
    const [genre, setGenre] = React.useState<string | null>(null)
    const [searchButton, setSearchButton] = React.useState<React.ElementRef<typeof Pressable> | null>(null)
    const [restoredShelfKey, setRestoredShelfKey] = React.useState<string | null>(null)
    const clearRestoredShelfKey = React.useCallback(() => setRestoredShelfKey(null), [])
    const trending = useDiscoverTrendingAnime(true, genre ? [genre] : undefined)
    const current = useDiscoverCurrentSeasonAnime()
    const recent = useDiscoverRecentlyAired()
    const past = useDiscoverPastSeasonAnime()
    const upcoming = useDiscoverUpcomingAnime()
    const movies = useDiscoverTrendingMovies()
    const missed = useDiscoverMissedSequels()
    const hideScore = serverStatus?.settings?.anilist?.hideAudienceScore ?? false

    useFocusEffect(React.useCallback(() => {
        // Back from a full-screen row: put the D-pad focus back on the See all
        // tile the user pressed, matching the TV home and library screens.
        const shelfKey = consumeTVHomeRowFocus()
        if (shelfKey) setRestoredShelfKey(shelfKey)
    }, []))

    // If the shelf's data never reaches the screen (or the row now fits
    // without a See all tile), do not keep a stale restore target forever.
    React.useEffect(() => {
        if (!restoredShelfKey) return
        const timer = setTimeout(clearRestoredShelfKey, 4000)
        return () => clearTimeout(timer)
    }, [clearRestoredShelfKey, restoredShelfKey])

    const openShelf = React.useCallback((source: HomeRowSource, shelfKey: string) => {
        rememberTVHomeRowFocus(shelfKey)
        router.push({
            pathname: "/(app)/(media)/tv-home-row",
            params: toHomeRowRouteParams(source),
        })
    }, [])

    const trendingMedia = React.useMemo(() => trending.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] ?? [], [trending.data?.Page?.media])

    const heroItems = React.useMemo<TVHeroItem[]>(() => (
        trendingMedia
            .filter(media => !!media.bannerImage)
            .slice(0, 12)
            .map(media => ({
                key: String(media.id),
                image: media.bannerImage
                    ?? media.coverImage?.extraLarge
                    ?? media.coverImage?.large,
                kicker: "Trending right now",
                title: mediaTitle(media),
                meta: [
                    media.seasonYear,
                    media.format?.replaceAll("_", " "),
                    media.genres?.slice(0, 3).join("  ·  "),
                ].filter(Boolean).join("  ·  "),
                description: cleanHtml(media.description),
                score: hideScore ? undefined : media.meanScore,
                actionLabel: "Open anime",
                onAction: () => router.push(`/(app)/entry/anime/${media.id}`),
            }))
    ), [hideScore, trendingMedia])

    const shelves = React.useMemo<Shelf[]>(() => ([
        {
            key: "trending",
            title: "Trending right now",
            media: trendingMedia,
            source: {
                kind: "discover-trending",
                title: "Trending right now",
                ...(genre ? { genre } : {}),
            },
        },
        {
            key: "recent",
            title: "Aired recently",
            media: recent.media,
            source: {
                kind: "recently-aired",
                title: "Aired recently",
                now: recent.now,
            },
        },
        {
            key: "season",
            title: `Top of ${getCurrentSeasonLabel()}`,
            media: current.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] ?? [],
            source: {
                kind: "discover-current-season",
                title: `Top of ${getCurrentSeasonLabel()}`,
            },
        },
        {
            key: "past-season",
            title: `Best of ${getPreviousSeasonLabel()}`,
            media: past.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] ?? [],
            source: {
                kind: "discover-past-season",
                title: `Best of ${getPreviousSeasonLabel()}`,
            },
        },
        {
            key: "upcoming",
            title: "Coming soon",
            media: upcoming.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] ?? [],
            source: {
                kind: "discover-upcoming",
                title: "Coming soon",
            },
        },
        {
            key: "movies",
            title: "Trending movies",
            media: movies.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] ?? [],
            source: {
                kind: "discover-movies",
                title: "Trending movies",
            },
        },
        {
            key: "missed",
            title: "You might have missed",
            media: missed.data ?? [],
            // `AnilistListMissedSequels` is a plain array (no paging), so this
            // shelf keeps showing its items without a See all tile.
        },
    ] satisfies Shelf[]).filter(shelf => shelf.media.length > 0), [
        current.data?.Page?.media,
        genre,
        missed.data,
        movies.data?.Page?.media,
        past.data?.Page?.media,
        recent.media,
        recent.now,
        trendingMedia,
        upcoming.data?.Page?.media,
    ])

    const genreOptions = React.useMemo(() => [null, ...SEARCH_MEDIA_GENRES], [])

    if (!isConnected) {
        return (
            <View style={{ flex: 1, backgroundColor: "#0a0a0a" }}>
                <OfflineBanner />
                <View
                    style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        gap: tvSize(10),
                        paddingHorizontal: TV.gutter,
                    }}
                >
                    <Ionicons name="cloud-offline-outline" size={tvSize(48)} color="rgba(255,255,255,0.2)" />
                    <Text className="font-semibold text-white/45" style={{ fontSize: tvSize(22) }}>
                        Connect to your server to discover content
                    </Text>
                </View>
            </View>
        )
    }

    if (trending.isLoading && heroItems.length === 0 && shelves.length === 0) {
        return <TVPageSkeleton hero />
    }

    return (
        <ScrollView
            className="flex-1 bg-background"
            fadingEdgeLength={{ start: TV.navInset + tvSize(18), end: 0 }}
            contentContainerStyle={{ paddingBottom: tvSize(80), gap: TV.sectionGap }}
            showsVerticalScrollIndicator={false}
        >
            <TVHeroCarousel
                items={heroItems}
                active={isFocused}
                preferred
                loading={trending.isLoading || trending.isFetching}
            />

            <View style={{ gap: tvSize(14) }}>
                <TVFocusGuideView
                    autoFocus={isFocused}
                    destinations={searchButton ? [searchButton] : undefined}
                    style={{
                        paddingHorizontal: TV.gutter,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                    }}
                >
                    <View>
                        <Text className="font-bold text-white" style={{ marginTop: tvSize(3), fontSize: tvSize(28) }}>
                            Genre
                        </Text>
                    </View>
                    <TVButton
                        ref={setSearchButton}
                        label="Search anime"
                        variant="secondary"
                        size="compact"
                        icon={<Ionicons name="search" size={tvSize(20)} color="white" />}
                        onPress={() => router.push({
                            pathname: "/(app)/(tabs)/discover/search",
                            params: { type: "anime" },
                        })}
                    />
                </TVFocusGuideView>
                <TVFocusGuideView trapFocusLeft trapFocusRight>
                    <FlatList
                        horizontal
                        data={genreOptions}
                        keyExtractor={item => item ?? "all"}
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{
                            paddingHorizontal: TV.gutter,
                            paddingTop: tvSize(8),
                            paddingBottom: tvSize(10),
                            gap: tvSize(10),
                        }}
                        renderItem={({ item, index }) => (
                            <TVPillButton
                                label={item ?? "All"}
                                active={genre === item}
                                preferred={heroItems.length === 0 && index === 0}
                                onPress={() => setGenre(item)}
                            />
                        )}
                    />
                </TVFocusGuideView>
            </View>

            {shelves.map((shelf, index) => {
                const source = shelf.source
                return (
                    <TVShelf
                        key={shelf.key}
                        title={shelf.title}
                        media={shelf.media}
                        showAudienceScore
                        first={heroItems.length === 0 && index === 0}
                        limit={source ? HOME_ROW_LIMIT : undefined}
                        seeAll={source ? {
                            total: shelf.media.length,
                            onPress: () => openShelf(source, shelf.key),
                            restoreFocus: restoredShelfKey === shelf.key,
                            onRestoreFocus: clearRestoredShelfKey,
                        } : undefined}
                    />
                )
            })}
        </ScrollView>
    )
}
