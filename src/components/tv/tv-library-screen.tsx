import { TVFocusGuideView, useTVEventHandler } from "@/lib/tv-compat"
import type {
    AL_AnimeCollection,
    AL_BaseAnime,
    Continuity_WatchHistory,
    Models_HomeItem,
} from "@/api/generated/types"
import { useAnilistListAnime, useAnilistListMissedSequels, useGetRawAnimeCollection } from "@/api/hooks/anilist.hooks"
import { getEpisodePercentageComplete, useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { useGetHomeItems } from "@/api/hooks/status.hooks"
import { animeEntryPlaybackIntentAtom, createAnimeEntryPlaybackIntent } from "@/atoms/anime-entry.atoms"
import { useServerStatus } from "@/atoms/server.atoms"
import { useDiscoverRecentlyAired, useDiscoverTrendingAnime } from "@/components/features/discover/discover-queries"
import {
    TV,
    TVContinueCard,
    TVHeroCarousel,
    type TVHeroItem,
    TVInput,
    TVMediaGrid,
    TVPageSkeleton,
    TVSectionHeader,
    TVShelf,
    tvSize,
} from "@/components/tv"
import type { TVMediaMeta } from "@/components/tv/tv-shelf"
import { ContinueRefreshChip, ContinueRefreshHint } from "@/components/features/continue-refresh-ui"
import { ContinueWatchingItem, useAnimeLibraryCollection } from "@/hooks/use-anime-library-collection"
import { useContinueWatchingRefresh } from "@/hooks/use-continue-watching-refresh"
import { useLibraryLive } from "@/hooks/use-library-live"
import { getContinueWatchingSpoilerActive, getEpisodeSpoilerState, getSpoilerSafeAnimeImage } from "@/lib/anime-spoilers"
import { getAnimeCarouselVariables } from "@/lib/home/anime-carousel-query"
import { Ionicons } from "@/lib/icons/Ionicons"
import { cleanHtml, mediaTitle } from "@/lib/media-metadata"
import { useIsServerConnected, useServerLocalAnimeRecords } from "@/lib/offline"
import { buildServerLocalHomeRow } from "@/lib/offline/server-local-row"
import { consumeTVHomeRowFocus, rememberTVHomeRowFocus } from "@/lib/tv/tv-home-focus"
import { selectMyListMedia } from "@/lib/tv/tv-home-row-media"
import {
    HOME_ROW_LIMIT,
    type HomeRowSource,
    toHomeRowRouteParams,
} from "@/lib/home/home-row-source"
import { filterEntriesByTitle } from "@/lib/utils/filtering"
import {
    DEFAULT_TV_HOME_ITEMS,
    getHomeItemOptions,
    getHomeItemStringArrayOption,
    getHomeItemStringOption,
    normalizeTVHomeItems,
    getHomeContentItems,
} from "@/lib/home/home-items"
import { router, useFocusEffect, useIsFocused } from "expo-router"
import { useSetAtom } from "jotai"
import * as React from "react"
import { FlatList, ScrollView, Text, View } from "react-native"
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated"

type Shelf = {
    key: string
    title: string
    media: AL_BaseAnime[]
    badgeById?: ReadonlyMap<number, string>
    metaById?: ReadonlyMap<number, TVMediaMeta>
    hideLibraryBadge?: boolean
    hideProgress?: boolean
    onMediaPress?: (media: AL_BaseAnime) => void
}

const HOME_ITEM_TITLES: Readonly<Record<string, string>> = {
    "anime-continue-watching": "Continue watching",
    "anime-library": "Anime library",
    "my-lists": "My lists",
    "local-anime-library": "On Seanime Server",
    "aired-recently": "Aired recently",
    "missed-sequels": "You might have missed",
    "discover-header": "Trending right now",
    "anime-carousel": "Anime",
}

function homeItemTitle(item: Models_HomeItem) {
    return getHomeItemStringOption(item, "name")
        ?? HOME_ITEM_TITLES[item.type]
        ?? item.type
}

const LABELS: Record<string, string> = {
    CURRENT: "Currently watching",
    REPEATING: "Repeating",
    PAUSED: "Paused",
    PLANNING: "Planning",
    COMPLETED: "Completed",
    DROPPED: "Dropped",
}

export function TVLibraryScreen() {
    const serverStatus = useServerStatus()
    const isConnected = useIsServerConnected()
    const isFocused = useIsFocused()
    const setPlaybackIntent = useSetAtom(animeEntryPlaybackIntentAtom)
    const localRecords = useServerLocalAnimeRecords()
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const { data: serverHomeItems } = useGetHomeItems()
    const [search, setSearch] = React.useState("")
    const [restoredRowKey, setRestoredRowKey] = React.useState<string | null>(null)
    const clearRestoredRowKey = React.useCallback(() => setRestoredRowKey(null), [])
    const deferredSearch = React.useDeferredValue(search)
    const scrollY = useSharedValue(0)
    const scrollHandler = useAnimatedScrollHandler({
        onScroll: (event) => {
            scrollY.value = event.contentOffset.y
        },
    })
    const searchSlideDistance = tvSize(20)
    const searchAnimatedStyle = useAnimatedStyle(() => {
        const opacity = interpolate(scrollY.value, [0, 80], [1, 0], Extrapolation.CLAMP)
        const translateY = interpolate(scrollY.value, [0, 80], [0, -searchSlideDistance], Extrapolation.CLAMP)
        return { opacity, transform: [{ translateY }] }
    })
    const live = useLibraryLive()
    const {
        libraryCollectionList,
        continueWatchingList,
        isLoading,
        refetch,
        hasNonLocalEpisodes,
    } = useAnimeLibraryCollection({ live })

    const { refreshing: continueRefreshing, justUpdated: continueJustUpdated, refresh: refreshContinue } = useContinueWatchingRefresh(refetch)
    const [firstContinueFocused, setFirstContinueFocused] = React.useState(false)

    useTVEventHandler(React.useCallback((event: any) => {
        if (!isFocused || !firstContinueFocused) return
        if (event?.eventType !== "left") return
        if (continueWatchingList.length === 0) return
        void refreshContinue()
    }, [isFocused, firstContinueFocused, continueWatchingList.length, refreshContinue]))

    // Fallback poll + foreground refetch while the library screen is live (the WebSocket event is the instant path).
    React.useEffect(() => {
        if (live) void refetch()
    }, [live, refetch])

    React.useEffect(() => {
        if (continueWatchingList.length === 0) setFirstContinueFocused(false)
    }, [continueWatchingList.length])

    const homeItems = React.useMemo(
        () => serverHomeItems === undefined ? DEFAULT_TV_HOME_ITEMS : normalizeTVHomeItems(serverHomeItems),
        [serverHomeItems],
    )
    const homeItemTypes = React.useMemo(
        () => new Set(homeItems?.map(item => item.type) ?? []),
        [homeItems],
    )
    const needsTrending = isConnected
    const needsRecent = homeItemTypes.has("aired-recently")
    const needsMissedSequels = homeItemTypes.has("missed-sequels")
    const needsMyLists = homeItemTypes.has("my-lists")
    const { data: trendingData } = useDiscoverTrendingAnime(needsTrending)
    const { media: recentlyAired } = useDiscoverRecentlyAired(needsRecent)
    const { data: missedSequels } = useAnilistListMissedSequels(needsMissedSequels)
    const { data: rawAnimeCollection } = useGetRawAnimeCollection(needsMyLists)
    const trendingMedia = React.useMemo(
        () => trendingData?.Page?.media?.filter(Boolean) as AL_BaseAnime[] ?? [],
        [trendingData?.Page?.media],
    )

    const allEntries = React.useMemo(() => libraryCollectionList.flatMap(list => list?.entries ?? []), [libraryCollectionList])
    const searchMedia = React.useMemo(() => {
        if (!deferredSearch.trim()) return []
        return filterEntriesByTitle(allEntries, deferredSearch).map(item => item.media).filter((media): media is AL_BaseAnime => !!media)
    }, [allEntries, deferredSearch])
    const searching = search.trim().length > 0

    useFocusEffect(React.useCallback(() => {
        if (isConnected) refetch()

        // Back from a full-screen row: put the D-pad focus back on the
        // "See all" tile the user pressed, not wherever focus happens to land.
        const rowKey = consumeTVHomeRowFocus()
        if (rowKey) setRestoredRowKey(rowKey)
    }, [isConnected, refetch]))

    // If the row's data never reaches the screen (or the row now fits without
    // a See all tile), do not keep a stale restore target around forever.
    React.useEffect(() => {
        if (!restoredRowKey) return
        const timer = setTimeout(clearRestoredRowKey, 4000)
        return () => clearTimeout(timer)
    }, [clearRestoredRowKey, restoredRowKey])

    const shelves = React.useMemo<Shelf[]>(() => {
        const items: Shelf[] = []

        for (const list of libraryCollectionList) {
            const media = list?.entries?.map(entry => entry.media).filter(Boolean) as AL_BaseAnime[] ?? []
            if (!list?.type || media.length === 0) continue
            items.push({
                key: list.type,
                title: LABELS[list.type] ?? list.type,
                media,
                hideLibraryBadge: list.type !== "CURRENT" || !hasNonLocalEpisodes,
            })
        }

        const localRow = buildServerLocalHomeRow(localRecords)
        if (localRow.media.length > 0) {
            items.push({
                key: "server-local",
                title: "On Seanime Server",
                media: localRow.media,
                badgeById: localRow.badgeById,
                metaById: localRow.metaById,
                hideLibraryBadge: true,
                onMediaPress: media => router.push({
                    pathname: "/(app)/entry/anime/[id]",
                    params: { id: String(media.id), initialView: "server-local" },
                }),
            })
        }

        return items
    }, [hasNonLocalEpisodes, libraryCollectionList, localRecords])

    const openMedia = React.useCallback((id: number) => {
        router.push(`/(app)/entry/anime/${id}`)
    }, [])

    const openRow = React.useCallback((source: HomeRowSource, rowKey: string) => {
        rememberTVHomeRowFocus(rowKey)
        router.push({
            pathname: "/(app)/(media)/tv-home-row",
            params: toHomeRowRouteParams(source),
        })
    }, [])

    const openContinue = React.useCallback((item: ContinueWatchingItem) => {
        const episode = item.episode
        const mediaId = episode.baseAnime?.id
        if (!mediaId) return

        if (item.sourceView === "library" && episode.localFile?.path) {
            setPlaybackIntent(createAnimeEntryPlaybackIntent({
                kind: "play-local-episode",
                mediaId,
                episodeNumber: episode.episodeNumber,
            }))
        }

        // The hint only makes sense when the item really is a local file: for a Continue Watching
        // entry coming from the stream collection, `sourceView` is always "library" even though there
        // is nothing local to play, and passing it made the entry open on the Library tab instead of
        // the configured episode source (AIOStreams -> Torrents).
        const viewHint = item.sourceView === "library" && !episode.localFile?.path ? undefined : item.sourceView

        router.push({
            pathname: "/(app)/entry/anime/[id]",
            params: {
                id: String(mediaId),
                ...(viewHint ? { initialView: viewHint } : {}),
            },
        })
    }, [setPlaybackIntent])

    const heroItems = React.useMemo<TVHeroItem[]>(() => {
        const spoilerActive = getContinueWatchingSpoilerActive(serverStatus)

        return continueWatchingList
            .filter(item => !!item.episode.baseAnime)
            .slice(0, 12)
            .map(item => {
                const episode = item.episode
                const media = episode.baseAnime!
                const spoiler = getEpisodeSpoilerState(serverStatus, {
                    episodeNumber: episode.progressNumber || episode.episodeNumber,
                    spoilerActive,
                })
                return {
                    key: `${media.id}-${episode.progressNumber}`,
                    image: spoiler.hideThumbnail
                        ? getSpoilerSafeAnimeImage(media)
                        : media.bannerImage
                        ?? episode.episodeMetadata?.image
                        ?? media.coverImage?.extraLarge
                        ?? media.coverImage?.large,
                    kicker: "Continue watching",
                    title: mediaTitle(media),
                    subtitle: `${episode.displayTitle}${!spoiler.hideTitle && episode.episodeTitle ? `  ·  ${episode.episodeTitle}` : ""}`,
                    meta: [
                        media.seasonYear,
                        media.format?.replaceAll("_", " "),
                        media.genres?.slice(0, 3).join("  ·  "),
                    ].filter(Boolean).join("  ·  "),
                    description: cleanHtml(media.description),
                    score: media.meanScore,
                    progressPercent: getEpisodePercentageComplete(
                        watchHistory,
                        media.id,
                        episode.progressNumber,
                    ),
                    actionLabel: `Play ${episode.displayTitle}`,
                    onAction: () => openContinue(item),
                    secondaryLabel: "View details",
                    onSecondary: () => openMedia(media.id),
                }
            })
    }, [continueWatchingList, openContinue, openMedia, serverStatus, watchHistory])

    const trendingHeroItems = React.useMemo<TVHeroItem[]>(() => {
        const hideScore = serverStatus?.settings?.anilist?.hideAudienceScore ?? false

        return trendingMedia
            .filter(media => media.status !== "NOT_YET_RELEASED")
            .slice(0, 12)
            .map(media => ({
                key: `discover-${media.id}`,
                image: media.bannerImage ?? media.coverImage?.extraLarge ?? media.coverImage?.large,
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
                onAction: () => openMedia(media.id),
            }))
    }, [openMedia, serverStatus?.settings?.anilist?.hideAudienceScore, trendingMedia])

    const renderContinue = React.useCallback(({ item, index }: { item: ContinueWatchingItem; index: number }) => (
        <TVContinueCard
            item={item}
            preferred={index === 0}
            navOnUp={heroItems.length === 0}
            progressPercent={item.episode.baseAnime?.id
                ? getEpisodePercentageComplete(watchHistory, item.episode.baseAnime.id, item.episode.progressNumber)
                : 0}
            onFocus={index === 0 ? () => setFirstContinueFocused(true) : undefined}
            onBlur={index === 0 ? () => setFirstContinueFocused(false) : undefined}
            onPress={() => openContinue(item)}
        />
    ), [heroItems.length, openContinue, watchHistory])

    if (isLoading && isConnected) {
        return <TVPageSkeleton hero />
    }

    if (!homeItems.length && !shelves.length && !continueWatchingList.length && !searching) {
        return (
            <ScrollView style={{ flex: 1, backgroundColor: "#0a0a0a" }}>
                <View
                    style={{
                        flex: 1,
                        minHeight: tvSize(360),
                        alignItems: "center",
                        justifyContent: "center",
                        gap: tvSize(8),
                        paddingHorizontal: TV.gutter,
                        paddingTop: tvSize(100),
                    }}
                >
                    <Text className="font-bold text-white" style={{ fontSize: tvSize(30) }}>
                        {isConnected ? "Your anime library is empty" : "Server is offline"}
                    </Text>
                    <Text className="text-white/45" style={{ fontSize: tvSize(20) }}>
                        {isConnected ? "Use Discover to find something to watch." : "Reconnect to load the TV library."}
                    </Text>
                </View>
            </ScrollView>
        )
    }

    return (
        <View style={{ flex: 1, backgroundColor: "#0a0a0a" }}>
            {isConnected ? (
                <Animated.View
                    pointerEvents="box-none"
                    style={[{
                        position: "absolute",
                        top: TV.navTop,
                        left: TV.gutter,
                        width: tvSize(480),
                        zIndex: 210,
                    }, searchAnimatedStyle]}
                >
                    <TVInput
                        value={search}
                        onChangeText={setSearch}
                        placeholder="Search your anime library"
                        placeholderTextColor="rgba(255,255,255,0.35)"
                        autoCorrect={false}
                        autoCapitalize="none"
                        returnKeyType="search"
                        preferred={trendingHeroItems.length === 0}
                        navOnUp
                        floating
                        containerStyle={{ borderRadius: tvSize(99) }}
                        icon={(
                            <Ionicons
                                name="search"
                                size={tvSize(22)}
                                color="rgba(255,255,255,0.58)"
                            />
                        )}
                    />
                </Animated.View>
            ) : null}

            {searching ? (
                <TVMediaGrid
                    media={searchMedia}
                    query={search}
                    topInset={TV.navInset}
                    emptyText="Try another title from your AniList library."
                />
            ) : homeItems ? (
                <TVHomeContent
                    items={homeItems}
                    heroItems={heroItems}
                    trendingHeroItems={trendingHeroItems}
                    trendingMedia={trendingMedia}
                    recentlyAired={recentlyAired}
                    missedSequels={missedSequels ?? []}
                    continueWatchingList={continueWatchingList}
                    watchHistory={watchHistory}
                    shelves={shelves}
                    rawAnimeCollection={rawAnimeCollection}
                    isFocused={isFocused}
                    isLoading={isLoading}
                    openContinue={openContinue}
                    scrollHandler={scrollHandler}
                    restoredRowKey={restoredRowKey}
                    onRestoreFocus={clearRestoredRowKey}
                    openRow={openRow}
                    onContinueFocusChange={setFirstContinueFocused}
                    continueRefreshing={continueRefreshing}
                    continueJustUpdated={continueJustUpdated}
                />
            ) : (
                <Animated.ScrollView
                    style={{ flex: 1 }}
                    fadingEdgeLength={{ start: TV.navInset + tvSize(18), end: 0 }}
                    contentContainerStyle={{
                        paddingBottom: tvSize(90),
                        gap: TV.sectionGap,
                    }}
                    showsVerticalScrollIndicator={false}
                    onScroll={scrollHandler}
                    scrollEventThrottle={16}
                >
                    <View style={{ gap: tvSize(34), paddingBottom: tvSize(8) }}>
                        <View
                            style={{
                                minHeight: heroItems.length > 0 || isLoading ? tvSize(560) : tvSize(32),
                            }}
                        >
                            <TVHeroCarousel items={heroItems} active={isFocused} preferred loading={isLoading} navOnUp />
                        </View>

                        {continueWatchingList.length > 0 ? (
                            <View style={{ gap: tvSize(12) }}>
                                <TVSectionHeader
                                    title="Continue watching"
                                    count={continueWatchingList.length}
                                />
                                {firstContinueFocused && !continueRefreshing && !continueJustUpdated ? (
                                    <ContinueRefreshHint
                                        text="Press ← to refresh"
                                        style={{ position: "absolute", right: TV.gutter, top: tvSize(2) }}
                                        textStyle={{ fontSize: tvSize(15) }}
                                    />
                                ) : null}
                                {continueRefreshing || continueJustUpdated ? (
                                    <ContinueRefreshChip
                                        refreshing={continueRefreshing}
                                        justUpdated={continueJustUpdated}
                                        style={{ position: "absolute", right: TV.gutter, top: tvSize(2) }}
                                        textStyle={{ fontSize: tvSize(15) }}
                                    />
                                ) : null}
                                <TVFocusGuideView trapFocusLeft trapFocusRight>
                                    <FlatList
                                        horizontal
                                        data={continueWatchingList}
                                        renderItem={renderContinue}
                                        keyExtractor={(item,
                                            index,
                                        ) => item.episode.localFile?.path || `${item.episode.baseAnime?.id ?? "episode"}-${item.episode.type}-${item.episode.episodeNumber}-${index}`}
                                        snapToAlignment="item"
                                        snapToItemPadding={TV.gutter}
                                        style={{ flexGrow: 0, overflow: "visible" }}
                                        contentContainerStyle={{
                                            paddingHorizontal: TV.gutter,
                                            paddingTop: tvSize(10),
                                            paddingBottom: tvSize(14),
                                            gap: TV.cardGap,
                                        }}
                                        showsHorizontalScrollIndicator={false}
                                        removeClippedSubviews={false}
                                        initialNumToRender={6}
                                        maxToRenderPerBatch={6}
                                        windowSize={5}
                                    />
                                </TVFocusGuideView>
                            </View>
                        ) : null}
                    </View>

                    {shelves.map((shelf, index) => (
                        <TVShelf
                            key={shelf.key}
                            title={shelf.title}
                            media={shelf.media}
                            badgeById={shelf.badgeById}
                            metaById={shelf.metaById}
                            hideLibraryBadge={shelf.hideLibraryBadge}
                            hideProgress={shelf.hideProgress}
                            onMediaPress={shelf.onMediaPress}
                            first={heroItems.length === 0 && index === 0}
                            navOnUp={heroItems.length === 0 && continueWatchingList.length === 0 && index === 0}
                        />
                    ))}
                </Animated.ScrollView>
            )}
        </View>
    )
}

type TVHomeContentProps = {
    items: Models_HomeItem[]
    heroItems: TVHeroItem[]
    trendingHeroItems: TVHeroItem[]
    trendingMedia: AL_BaseAnime[]
    recentlyAired: AL_BaseAnime[]
    missedSequels: AL_BaseAnime[]
    continueWatchingList: ContinueWatchingItem[]
    watchHistory: Continuity_WatchHistory | undefined
    shelves: Shelf[]
    rawAnimeCollection?: AL_AnimeCollection
    isFocused: boolean
    isLoading: boolean
    openContinue: (item: ContinueWatchingItem) => void
    scrollHandler: React.ComponentProps<typeof Animated.ScrollView>["onScroll"]
    restoredRowKey: string | null
    onRestoreFocus: () => void
    openRow: (source: HomeRowSource, rowKey: string) => void
    onContinueFocusChange?: (focused: boolean) => void
    continueRefreshing?: boolean
    continueJustUpdated?: boolean
}

function TVHomeContent({
    items,
    heroItems,
    trendingHeroItems,
    trendingMedia,
    recentlyAired,
    missedSequels,
    continueWatchingList,
    watchHistory,
    shelves,
    rawAnimeCollection,
    isFocused,
    isLoading,
    openContinue,
    scrollHandler,
    restoredRowKey,
    onRestoreFocus,
    openRow,
    onContinueFocusChange,
    continueRefreshing,
    continueJustUpdated,
}: TVHomeContentProps) {
    const contentItems = React.useMemo(
        () => getHomeContentItems(items),
        [items],
    )
    const firstFocusableIndex = React.useMemo(() => contentItems.findIndex(item => {
        switch (item.type) {
            case "anime-continue-watching":
                return continueWatchingList.length > 0
            case "anime-library":
                return getLibraryShelvesForHomeItem(item, shelves).some(shelf => shelf.media.length > 0)
            case "my-lists":
                return getRawListShelves(item, rawAnimeCollection).some(shelf => shelf.media.length > 0)
            case "local-anime-library":
                return shelves.some(shelf => shelf.key === "server-local" && shelf.media.length > 0)
            case "aired-recently":
                return recentlyAired.length > 0
            case "missed-sequels":
                return missedSequels.length > 0
            case "anime-carousel":
                return true
            default:
                return false
        }
    }), [contentItems, continueWatchingList.length, heroItems.length, missedSequels.length, recentlyAired.length, rawAnimeCollection, shelves, trendingHeroItems.length])

    return (
        <Animated.ScrollView
            style={{ flex: 1 }}
            fadingEdgeLength={{ start: TV.navInset + tvSize(18), end: 0 }}
            contentContainerStyle={{
                paddingBottom: tvSize(90),
                // The search field floats above the feed. Keep the first row
                // below it while Trending is still loading or unavailable.
                paddingTop: trendingHeroItems.length > 0 ? 0 : TV.navInset,
                gap: TV.sectionGap,
            }}
            showsVerticalScrollIndicator={false}
            onScroll={scrollHandler}
            scrollEventThrottle={16}
        >
            {trendingHeroItems.length > 0 ? (
                <View style={{ minHeight: tvSize(560) }}>
                    <TVHeroCarousel items={trendingHeroItems} active={isFocused} preferred loading={isLoading} navOnUp />
                </View>
            ) : null}
            {contentItems.map((item, index) => (
                <TVHomeItemView
                    key={`${item.id}-${item.type}`}
                    item={item}
                    index={index}
                    navOnUp={trendingHeroItems.length === 0 && index === firstFocusableIndex}
                    heroItems={heroItems}
                    trendingHeroItems={trendingHeroItems}
                    trendingMedia={trendingMedia}
                    recentlyAired={recentlyAired}
                    missedSequels={missedSequels}
                    continueWatchingList={continueWatchingList}
                    watchHistory={watchHistory}
                    shelves={shelves}
                    rawAnimeCollection={rawAnimeCollection}
                    isFocused={isFocused}
                    isLoading={isLoading}
                    openContinue={openContinue}
                    restoredRowKey={restoredRowKey}
                    onRestoreFocus={onRestoreFocus}
                    openRow={openRow}
                    onContinueFocusChange={onContinueFocusChange}
                    continueRefreshing={continueRefreshing}
                    continueJustUpdated={continueJustUpdated}
                />
            ))}
        </Animated.ScrollView>
    )
}

type TVHomeItemViewProps = Omit<TVHomeContentProps, "items" | "scrollHandler"> & {
    item: Models_HomeItem
    index: number
    navOnUp: boolean
}

function TVHomeItemView({
    item,
    index,
    navOnUp,
    heroItems,
    trendingHeroItems,
    trendingMedia,
    recentlyAired,
    missedSequels,
    continueWatchingList,
    watchHistory,
    shelves,
    rawAnimeCollection,
    isFocused,
    isLoading,
    openContinue,
    restoredRowKey,
    onRestoreFocus,
    openRow,
    onContinueFocusChange,
    continueRefreshing,
    continueJustUpdated,
}: TVHomeItemViewProps) {
    switch (item.type) {
        case "anime-continue-watching-header":
            return null

        case "discover-header":
            return null

        case "anime-continue-watching":
            return (
                <TVContinueShelf
                    items={continueWatchingList}
                    watchHistory={watchHistory}
                    onPress={openContinue}
                    title={homeItemTitle(item)}
                    navOnUp={navOnUp}
                    onFirstFocusChange={onContinueFocusChange}
                    refreshing={continueRefreshing}
                    justUpdated={continueJustUpdated}
                />
            )

        case "anime-library": {
            const selectedShelves = getLibraryShelvesForHomeItem(item, shelves)
            return (
                <View style={{ gap: TV.sectionGap }}>
                    {selectedShelves.map((shelf, shelfIndex) => {
                        const rowKey = `${item.id}-${shelf.key}`
                        return (
                            <TVShelf
                                key={rowKey}
                                title={shelf.title}
                                media={shelf.media}
                                badgeById={shelf.badgeById}
                                metaById={shelf.metaById}
                                hideLibraryBadge={shelf.hideLibraryBadge}
                                hideProgress={shelf.hideProgress}
                                onMediaPress={shelf.onMediaPress}
                                first={index === 0 && shelfIndex === 0}
                                navOnUp={navOnUp && shelfIndex === 0}
                                limit={HOME_ROW_LIMIT}
                                seeAll={{
                                    total: shelf.media.length,
                                    onPress: () => openRow({
                                        kind: "library",
                                        title: shelf.title,
                                        status: shelf.key,
                                    }, rowKey),
                                    restoreFocus: restoredRowKey === rowKey,
                                    onRestoreFocus,
                                }}
                            />
                        )
                    })}
                </View>
            )
        }

        case "my-lists": {
            const selectedShelves = getRawListShelves(item, rawAnimeCollection)
            return (
                <View style={{ gap: TV.sectionGap }}>
                    {selectedShelves.map((shelf, shelfIndex) => {
                        const rowKey = `${item.id}-${shelf.key}`
                        return (
                            <TVShelf
                                key={rowKey}
                                title={shelf.title}
                                media={shelf.media}
                                hideLibraryBadge
                                first={index === 0 && shelfIndex === 0}
                                navOnUp={navOnUp && shelfIndex === 0}
                                limit={HOME_ROW_LIMIT}
                                seeAll={{
                                    total: shelf.media.length,
                                    onPress: () => openRow(getMyListRowSource(shelf), rowKey),
                                    restoreFocus: restoredRowKey === rowKey,
                                    onRestoreFocus,
                                }}
                            />
                        )
                    })}
                </View>
            )
        }

        case "local-anime-library": {
            const localShelf = shelves.find(shelf => shelf.key === "server-local")
            if (!localShelf) return null

            const title = getHomeItemStringOption(item, "name") ?? localShelf.title
            const rowKey = `${item.id}-server-local`

            return (
                <TVShelf
                    title={title}
                    media={localShelf.media}
                    badgeById={localShelf.badgeById}
                    metaById={localShelf.metaById}
                    hideLibraryBadge
                    onMediaPress={localShelf.onMediaPress}
                    first={index === 0}
                    navOnUp={navOnUp}
                    limit={HOME_ROW_LIMIT}
                    seeAll={{
                        total: localShelf.media.length,
                        onPress: () => openRow({ kind: "local", title }, rowKey),
                        restoreFocus: restoredRowKey === rowKey,
                        onRestoreFocus,
                    }}
                />
            )
        }

        case "aired-recently": {
            const title = homeItemTitle(item)
            const rowKey = `${item.id}-aired-recently`
            return (
                <TVShelf
                    title={title}
                    media={recentlyAired}
                    showAudienceScore
                    first={index === 0}
                    navOnUp={navOnUp}
                    limit={HOME_ROW_LIMIT}
                    seeAll={{
                        total: recentlyAired.length,
                        onPress: () => openRow({ kind: "recently-aired", title }, rowKey),
                        restoreFocus: restoredRowKey === rowKey,
                        onRestoreFocus,
                    }}
                />
            )
        }

        case "missed-sequels": {
            const title = homeItemTitle(item)
            const rowKey = `${item.id}-missed-sequels`
            return (
                <TVShelf
                    title={title}
                    media={missedSequels}
                    showAudienceScore
                    first={index === 0}
                    navOnUp={navOnUp}
                    limit={HOME_ROW_LIMIT}
                    seeAll={{
                        total: missedSequels.length,
                        onPress: () => openRow({ kind: "missed-sequels", title }, rowKey),
                        restoreFocus: restoredRowKey === rowKey,
                        onRestoreFocus,
                    }}
                />
            )
        }

        case "anime-carousel":
            return (
                <TVHomeAnimeCarousel
                    item={item}
                    first={index === 0}
                    navOnUp={navOnUp}
                    restoredRowKey={restoredRowKey}
                    onRestoreFocus={onRestoreFocus}
                    openRow={openRow}
                />
            )

        case "centered-title": {
            const title = getHomeItemStringOption(item, "text")
            return title ? (
                <Text
                    className="font-bold text-white"
                    style={{
                        paddingHorizontal: TV.gutter,
                        paddingVertical: tvSize(12),
                        textAlign: "center",
                        fontSize: tvSize(30),
                    }}
                >
                    {title}
                </Text>
            ) : null
        }

        default:
            // Manga, calendar, and stats items are not part of the anime TV home.
            return null
    }
}

function getLibraryShelvesForHomeItem(item: Models_HomeItem, shelves: Shelf[]) {
    const statuses = getHomeItemStringArrayOption(item, "statuses")
    const libraryShelves = shelves.filter(shelf => ["CURRENT", "REPEATING", "PAUSED", "PLANNING", "COMPLETED", "DROPPED"].includes(shelf.key))

    if (!statuses.length) return libraryShelves

    return libraryShelves.filter(shelf => statuses.includes(shelf.key))
}

function getMyListRowSource(shelf: Shelf): HomeRowSource {
    const customListName = shelf.key.startsWith("custom-")
        ? shelf.key.slice("custom-".length)
        : undefined

    return customListName
        ? { kind: "my-list", title: shelf.title, customListName }
        : { kind: "my-list", title: shelf.title, status: shelf.key }
}

function getRawListShelves(item: Models_HomeItem, collection: AL_AnimeCollection | undefined): Shelf[] {
    const options = getHomeItemOptions(item)
    if (options.type === "manga") return []

    const statuses = getHomeItemStringArrayOption(item, "statuses")
    const customListName = getHomeItemStringOption(item, "customListName")
    const lists = collection?.MediaListCollection?.lists ?? []

    if (customListName) {
        const media = selectMyListMedia(collection, { customListName })
        return media.length > 0 ? [{ key: `custom-${customListName}`, title: customListName, media }] : []
    }

    return lists.flatMap(list => {
        const status = list.status
        if (list.isCustomList || !status || (statuses.length > 0 && !statuses.includes(status))) return []
        const media = selectMyListMedia(collection, { status })
        if (media.length === 0) return []
        return [{ key: status, title: LABELS[status] ?? status, media, hideLibraryBadge: true }]
    })
}

function TVContinueShelf({
    items,
    watchHistory,
    onPress,
    title,
    navOnUp = false,
    onFirstFocusChange,
    refreshing = false,
    justUpdated = false,
}: {
    items: ContinueWatchingItem[]
    watchHistory: Continuity_WatchHistory | undefined
    onPress: (item: ContinueWatchingItem) => void
    title: string
    navOnUp?: boolean
    onFirstFocusChange?: (focused: boolean) => void
    refreshing?: boolean
    justUpdated?: boolean
}) {
    const [firstFocused, setFirstFocused] = React.useState(false)
    const handleFirstFocus = React.useCallback((focused: boolean) => {
        setFirstFocused(focused)
        onFirstFocusChange?.(focused)
    }, [onFirstFocusChange])
    const renderItem = React.useCallback(({ item, index }: { item: ContinueWatchingItem; index: number }) => (
        <TVContinueCard
            item={item}
            preferred={index === 0}
            navOnUp={navOnUp}
            progressPercent={item.episode.baseAnime?.id
                ? getEpisodePercentageComplete(watchHistory, item.episode.baseAnime.id, item.episode.progressNumber)
                : 0}
            onFocus={index === 0 ? () => handleFirstFocus(true) : undefined}
            onBlur={index === 0 ? () => handleFirstFocus(false) : undefined}
            onPress={() => onPress(item)}
        />
    ), [navOnUp, handleFirstFocus, onPress, watchHistory])

    if (items.length === 0) return null

    return (
        <View style={{ gap: tvSize(12) }}>
            <TVSectionHeader title={title} count={items.length} />
            {firstFocused && !refreshing && !justUpdated ? (
                <ContinueRefreshHint
                    text="Press ← to refresh"
                    style={{ position: "absolute", right: TV.gutter, top: tvSize(2) }}
                    textStyle={{ fontSize: tvSize(15) }}
                />
            ) : null}
            {refreshing || justUpdated ? (
                <ContinueRefreshChip
                    refreshing={refreshing}
                    justUpdated={justUpdated}
                    style={{ position: "absolute", right: TV.gutter, top: tvSize(2) }}
                    textStyle={{ fontSize: tvSize(15) }}
                />
            ) : null}
            <TVFocusGuideView trapFocusLeft trapFocusRight>
                <FlatList
                    horizontal
                    data={items}
                    renderItem={renderItem}
                    keyExtractor={(item, index) => item.episode.localFile?.path
                        || `${item.episode.baseAnime?.id ?? "episode"}-${item.episode.type}-${item.episode.episodeNumber}-${index}`}
                    snapToAlignment="item"
                    snapToItemPadding={TV.gutter}
                    style={{ flexGrow: 0, overflow: "visible" }}
                    contentContainerStyle={{
                        paddingHorizontal: TV.gutter,
                        paddingTop: tvSize(10),
                        paddingBottom: tvSize(14),
                        gap: TV.cardGap,
                    }}
                    showsHorizontalScrollIndicator={false}
                    removeClippedSubviews={false}
                    initialNumToRender={6}
                    maxToRenderPerBatch={6}
                    windowSize={5}
                />
            </TVFocusGuideView>
        </View>
    )
}

function TVHomeAnimeCarousel({
    item,
    first,
    navOnUp = false,
    restoredRowKey,
    onRestoreFocus,
    openRow,
}: {
    item: Models_HomeItem
    first: boolean
    navOnUp?: boolean
    restoredRowKey: string | null
    onRestoreFocus: () => void
    openRow: (source: HomeRowSource, rowKey: string) => void
}) {
    const variables = React.useMemo(() => getAnimeCarouselVariables(item), [item])
    const { data, isLoading } = useAnilistListAnime(variables, true)
    const media = React.useMemo(
        () => data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] ?? [],
        [data?.Page?.media],
    )
    const title = homeItemTitle(item)
    const rowKey = `${item.id}-anime-carousel`

    if (isLoading && media.length === 0) return null

    return (
        <TVShelf
            title={title}
            media={media}
            showAudienceScore
            first={first}
            navOnUp={navOnUp}
            limit={HOME_ROW_LIMIT}
            seeAll={{
                total: media.length,
                onPress: () => openRow({ kind: "anime-carousel", title, homeItemId: item.id }, rowKey),
                restoreFocus: restoredRowKey === rowKey,
                onRestoreFocus,
            }}
        />
    )
}
