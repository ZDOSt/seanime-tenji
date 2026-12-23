import type { AL_BaseAnime } from "@/api/generated/types"
import {
    DesktopCardStrip,
    DesktopContinueCard,
    Hoverable,
    DesktopEmpty,
    DesktopGrid,
    DesktopPage,
    DesktopPagedGrid,
    DesktopSeeAll,
    DesktopPosterCard,
    DesktopRow,
    DesktopSectionHeader,
} from "@/components/desktop/desktop-kit"
import { DESKTOP, useDesktopMetrics } from "@/components/desktop/desktop-theme"
import { useDiscoverRecentlyAired, useDiscoverTrendingAnime } from "@/components/features/discover/discover-queries"
import type { HomeRowSource } from "@/lib/home/home-row-source"
import { useAnimeLibraryCollection } from "@/hooks/use-anime-library-collection"
import { mediaTitle } from "@/lib/media-metadata"
import { getContinueWatchingBadge } from "@/lib/continue-watching-meta"
import { getEpisodePercentageComplete, useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { ContinueRefreshChip, ContinueRefreshHint } from "@/components/features/continue-refresh-ui"
import { useContinueWatchingRefresh } from "@/hooks/use-continue-watching-refresh"
import { useDesktopInputMode } from "@/hooks/use-desktop-input-mode"
import { useLibraryLive } from "@/hooks/use-library-live"
import { matchesSearch } from "@/lib/desktop-search"
import { router, useFocusEffect } from "expo-router"
import * as React from "react"
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native"

/**
 * Desktop home: the TV home's shape (hero, Continue watching, library shelves) rebuilt with desktop primitives so
 * pointer and keyboard work natively. Data comes from the same hooks the TV screen uses, so behaviour is identical.
 */
export function DesktopLibraryScreen({ onNavigate }: { onNavigate?: (key: "anime" | "discover" | "lists" | "settings") => void } = {}) {
    const metrics = useDesktopMetrics()
    const live = useLibraryLive()
    const { isLoading, continueWatchingList, libraryCollectionList, refetch } = useAnimeLibraryCollection({ live })
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const { refreshing: continueRefreshing, justUpdated: continueJustUpdated, refresh: refreshContinue } = useContinueWatchingRefresh(refetch)
    const inputMode = useDesktopInputMode("mouse")
    const [firstContinueFocused, setFirstContinueFocused] = React.useState(false)
    const [firstContinueHovered, setFirstContinueHovered] = React.useState(false)
    const [refreshButtonHovered, setRefreshButtonHovered] = React.useState(false)
    const [refreshButtonVisible, setRefreshButtonVisible] = React.useState(false)

    React.useEffect(() => {
        if (live) void refetch()
    }, [live, refetch])

    useFocusEffect(React.useCallback(() => {
        void refetch()
    }, [refetch]))

    React.useEffect(() => {
        if (typeof window === "undefined") return
        const onWindowFocus = () => void refetch()
        const onVisibility = () => {
            if (document.visibilityState === "visible") void refetch()
        }
        window.addEventListener("focus", onWindowFocus)
        document.addEventListener("visibilitychange", onVisibility)
        return () => {
            window.removeEventListener("focus", onWindowFocus)
            document.removeEventListener("visibilitychange", onVisibility)
        }
    }, [refetch])

    React.useEffect(() => {
        if (typeof window === "undefined") return
        const onRequest = () => void refreshContinue()
        window.addEventListener("seanime:continue-watching-refresh", onRequest as EventListener)
        return () => window.removeEventListener("seanime:continue-watching-refresh", onRequest as EventListener)
    }, [refreshContinue])

    React.useEffect(() => {
        if (typeof document === "undefined") return
        const isFirstContinueCard = (target: EventTarget | null) => {
            const card = (target as HTMLElement | null)?.closest?.("[data-desk-card]") as HTMLElement | null
            if (!card) return false
            const row = card.closest("[data-desk-row]") as HTMLElement | null
            if (row?.dataset.deskRow !== "continue-watching") return false
            const cards = Array.from(row.querySelectorAll("[data-desk-card]"))
            return cards.indexOf(card) === 0
        }
        const onFocusIn = (event: FocusEvent) => setFirstContinueFocused(isFirstContinueCard(event.target))
        const onFocusOut = () => setFirstContinueFocused(false)
        document.addEventListener("focusin", onFocusIn)
        document.addEventListener("focusout", onFocusOut)
        return () => {
            document.removeEventListener("focusin", onFocusIn)
            document.removeEventListener("focusout", onFocusOut)
        }
    }, [])

    React.useEffect(() => {
        if (inputMode !== "mouse") {
            setRefreshButtonVisible(false)
            return
        }
        if (firstContinueHovered || refreshButtonHovered) {
            setRefreshButtonVisible(true)
            return
        }
        const timer = setTimeout(() => setRefreshButtonVisible(false), 450)
        return () => clearTimeout(timer)
    }, [inputMode, firstContinueHovered, refreshButtonHovered])
    // The TV home is not only the user's own shelves: it also surfaces trending and recently aired shows.
    const { data: trendingData, isLoading: trendingLoading } = useDiscoverTrendingAnime(true)
    const recentlyAired = useDiscoverRecentlyAired(true)
    const recentlyAiredLoading = recentlyAired.isLoading
    const trendingMedia = React.useMemo(
        () => ((trendingData as any)?.Page?.media ?? []).filter(Boolean) as AL_BaseAnime[],
        [trendingData],
    )
    const recentlyAiredMedia = React.useMemo(
        () => (recentlyAired.media ?? []).filter(Boolean) as AL_BaseAnime[],
        [recentlyAired.media],
    )
    console.info("[desk] render", { isLoading, continueWatching: continueWatchingList.length, shelves: libraryCollectionList.length })

    // The TV home rotates its hero through what you are watching. Do the same on desktop, but slowly and only over a
    // handful of items, and let the dots jump straight to one.
    const [search, setSearch] = React.useState("")
    const [seeAll, setSeeAll] = React.useState<{ title: string; media: AL_BaseAnime[]; source?: HomeRowSource } | null>(null)
    const query = search.trim().toLowerCase()
    const matches = React.useCallback((media?: AL_BaseAnime | null) => {
        if (!query) return true
        return !!media && matchesSearch(mediaTitle(media), query)
    }, [query])

    const filteredContinue = React.useMemo(
        () => (query ? continueWatchingList.filter(item => matches(item.episode.baseAnime)) : continueWatchingList),
        [continueWatchingList, query, matches],
    )
    const filteredTrending = React.useMemo(
        () => (query ? trendingMedia.filter(media => matches(media)) : trendingMedia),
        [trendingMedia, query, matches],
    )
    const filteredRecentlyAired = React.useMemo(
        () => (query ? recentlyAiredMedia.filter(media => matches(media)) : recentlyAiredMedia),
        [recentlyAiredMedia, query, matches],
    )

    const heroItems = React.useMemo(() => filteredContinue.slice(0, 5), [filteredContinue])
    const [heroIndex, setHeroIndex] = React.useState(0)
    const heroCount = heroItems.length

    React.useEffect(() => {
        if (heroCount <= 1) return
        const timer = setTimeout(() => setHeroIndex(current => (current + 1) % heroCount), 9000)
        return () => clearTimeout(timer)
    }, [heroIndex, heroCount])

    const heroItem = heroItems[Math.min(heroIndex, Math.max(0, heroCount - 1))]

    const shelves = React.useMemo(() => {
        return libraryCollectionList
            .map(list => ({
                type: list.type,
                title: (() => {
                    switch (list.type) {
                        case "CURRENT": return "Currently watching"
                        case "REPEATING": return "Rewatching"
                        case "PAUSED": return "Paused"
                        case "PLANNING": return "Planning"
                        case "COMPLETED": return "Completed"
                        case "DROPPED": return "Dropped"
                        default: return String(list.type ?? "Library")
                    }
                })(),
                media: (list.entries ?? []).map(entry => entry.media).filter(Boolean) as AL_BaseAnime[],
            }))
            .filter(shelf => shelf.media.length > 0)
    }, [libraryCollectionList])

    const filteredShelves = React.useMemo(
        () => shelves
            .map(shelf => ({ ...shelf, media: query ? shelf.media.filter(media => matches(media)) : shelf.media }))
            .filter(shelf => shelf.media.length > 0),
        [shelves, query, matches],
    )
    const openEntry = React.useCallback((mediaId?: number) => {
        if (!mediaId) return
        router.push({ pathname: "/(app)/entry/anime/[id]", params: { id: String(mediaId) } } as any)
    }, [])

    if (seeAll) {
        return (
            <DesktopPage active="anime" onNavigate={onNavigate}>
                <DesktopSeeAll title={seeAll.title} onBack={() => setSeeAll(null)}>
                    {seeAll.source ? (
                        <DesktopPagedGrid source={seeAll.source} initialMedia={seeAll.media} openMedia={media => openEntry(media.id)} />
                    ) : (
                        <DesktopGrid>
                            {seeAll.media.map(media => (
                                <DesktopPosterCard
                                    key={`see-all-${media.id}`}
                                    image={media.coverImage?.extraLarge ?? media.coverImage?.large ?? undefined}
                                    title={mediaTitle(media)}
                                    subtitle={media.format ?? undefined}
                                    onPress={() => openEntry(media.id)}
                                />
                            ))}
                        </DesktopGrid>
                    )}
                </DesktopSeeAll>
            </DesktopPage>
        )
    }

    if (isLoading) {
        return (
            <DesktopPage active="anime" onNavigate={onNavigate}>
                <View style={{ paddingTop: 120, alignItems: "center" }}>
                    <ActivityIndicator color={DESKTOP.accent} />
                </View>
            </DesktopPage>
        )
    }

    return (
        <DesktopPage active="anime" onNavigate={onNavigate}>
            <View style={{ paddingHorizontal: metrics.gutter, paddingTop: 18 }}>
                <TextInput
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Search your library"
                    placeholderTextColor={DESKTOP.textFaint}
                    style={{ height: 42, borderRadius: 10, paddingHorizontal: 14, color: DESKTOP.text, backgroundColor: DESKTOP.surface, borderWidth: 1, borderColor: DESKTOP.border }}
                />
            </View>
            {!!heroItem?.episode?.baseAnime && (
                <View style={{ paddingHorizontal: metrics.gutter }}>
                    <View
                        style={{
                            height: metrics.heroHeight,
                            borderRadius: DESKTOP.radiusLarge,
                            overflow: "hidden",
                            backgroundColor: DESKTOP.surface,
                            borderWidth: 1,
                            borderColor: DESKTOP.border,
                            justifyContent: "flex-end",
                        }}
                    >
                        <Image
                            source={{ uri: heroItem.episode.baseAnime?.bannerImage ?? heroItem.episode.episodeMetadata?.image ?? heroItem.episode.baseAnime?.coverImage?.extraLarge ?? undefined }}
                            style={{ position: "absolute", inset: 0 } as any}
                            contentFit="cover"
                            transition={180}
                        />
                        <LinearGradient
                            colors={["rgba(11,11,13,0.15)", "rgba(11,11,13,0.72)", "rgba(11,11,13,0.97)"]}
                            locations={[0, 0.55, 1]}
                            style={{ position: "absolute", inset: 0 } as any}
                        />
                        <View style={{ padding: Math.round(32 * metrics.scale), gap: 8, maxWidth: 760 }}>
                            <Text style={{ color: DESKTOP.text, fontSize: metrics.titleSize, fontWeight: "800" }}>
                                {mediaTitle(heroItem.episode.baseAnime)}
                            </Text>
                            <Text style={{ color: DESKTOP.textMuted, fontSize: 14 }}>
                                {`Episode ${heroItem.episode.progressNumber ?? heroItem.episode.episodeNumber}`}
                                {heroItem.episode.displayTitle && heroItem.episode.displayTitle !== `Episode ${heroItem.episode.progressNumber ?? heroItem.episode.episodeNumber}`
                                    ? ` · ${heroItem.episode.displayTitle}`
                                    : ""}
                            </Text>
                            {heroCount > 1 ? (
                                <View style={{ flexDirection: "row", gap: 6, marginTop: 12 }}>
                                    {heroItems.map((item, index) => (
                                        <Pressable
                                            key={`${item.episode.baseAnime?.id ?? index}`}
                                            onPress={() => setHeroIndex(index)}
                                            accessibilityRole="button"
                                            accessibilityLabel={`Show ${mediaTitle(item.episode.baseAnime)}`}
                                            style={{ width: index === heroIndex ? 22 : 8, height: 6, borderRadius: 3, backgroundColor: index === heroIndex ? DESKTOP.accent : "rgba(255,255,255,0.28)" }}
                                        />
                                    ))}
                                </View>
                            ) : null}
                            <Text
                                onPress={() => openEntry(heroItem.episode.baseAnime?.id)}
                                style={{
                                    marginTop: 14,
                                    alignSelf: "flex-start",
                                    color: "#fff",
                                    backgroundColor: DESKTOP.accent,
                                    paddingHorizontal: 26,
                                    paddingVertical: 12,
                                    borderRadius: 8,
                                    overflow: "hidden",
                                    fontSize: 14,
                                    fontWeight: "700",
                                }}
                                accessibilityRole="button"
                            >
                                Continue watching
                            </Text>
                        </View>
                    </View>
                </View>
            )}

            <DesktopRow rowKey="continue-watching">
                <DesktopSectionHeader
                    title="Continue watching"
                    detail={`${filteredContinue.length}`}
                    onSeeAll={() => setSeeAll({ title: "Continue watching", media: filteredContinue.map(item => item.episode.baseAnime).filter(Boolean) as AL_BaseAnime[] })}
                    right={
                        <>
                            {inputMode === "keyboard" && firstContinueFocused && !continueRefreshing && !continueJustUpdated ? (
                                <ContinueRefreshHint text="Press ← to refresh" />
                            ) : null}
                            {inputMode === "mouse" && refreshButtonVisible && !continueRefreshing && !continueJustUpdated ? (
                                <Hoverable
                                    onHoverChange={setRefreshButtonHovered}
                                    onPress={() => { void refreshContinue() }}
                                    style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: "center", backgroundColor: DESKTOP.surface, borderWidth: 1, borderColor: DESKTOP.border }}
                                >
                                    {({ hovered }: any) => (
                                        <Text style={{ color: hovered ? DESKTOP.text : DESKTOP.textMuted, fontSize: 12, fontWeight: "600" }}>↻ Refresh</Text>
                                    )}
                                </Hoverable>
                            ) : null}
                            {continueRefreshing || continueJustUpdated ? (
                                <ContinueRefreshChip refreshing={continueRefreshing} justUpdated={continueJustUpdated} />
                            ) : null}
                        </>
                    }
                />
                {filteredContinue.length === 0 ? (
                    <DesktopEmpty label="Nothing here yet. Start watching an anime and it will appear." />
                ) : (
                    <DesktopCardStrip>
                        {filteredContinue.map((item, index) => {
                            const episode = item.episode
                            const media = episode.baseAnime
                            const image = episode.episodeMetadata?.image ?? media?.bannerImage ?? media?.coverImage?.extraLarge
                            const progress = media?.id
                                ? getEpisodePercentageComplete(watchHistory, media.id, episode.progressNumber)
                                : 0
                            return (
                                <DesktopContinueCard
                                    key={`${media?.id ?? index}-${episode.episodeNumber}`}
                                    image={image}
                                    title={mediaTitle(media)}
                                    episode={`Episode ${episode.progressNumber ?? episode.episodeNumber}`}
                                    progress={progress}
                                    statusBadge={getContinueWatchingBadge(item.meta)}
                                    onHoverChange={index === 0 ? setFirstContinueHovered : undefined}
                                    onPress={() => openEntry(media?.id)}
                                />
                            )
                        })}
                    </DesktopCardStrip>
                )}
            </DesktopRow>

            {filteredTrending.length > 0 ? (
                <DesktopRow rowKey="trending">
                    <DesktopSectionHeader title="Trending now" detail={`${filteredTrending.length}`} onSeeAll={() => setSeeAll({ title: "Trending now", media: filteredTrending, source: { kind: "discover-trending", title: "Trending now" } })} />
                    <DesktopCardStrip>
                        {filteredTrending.slice(0, 20).map(media => (
                            <DesktopPosterCard
                                key={`trending-${media.id}`}
                                image={media.coverImage?.extraLarge ?? media.coverImage?.large ?? undefined}
                                title={mediaTitle(media)}
                                subtitle={media.format ?? undefined}
                                onPress={() => openEntry(media.id)}
                            />
                        ))}
                    </DesktopCardStrip>
                </DesktopRow>
            ) : null}

            {filteredRecentlyAired.length > 0 ? (
                <DesktopRow rowKey="recently-aired">
                    <DesktopSectionHeader title="Recently aired" detail={`${filteredRecentlyAired.length}`} onSeeAll={() => setSeeAll({ title: "Recently aired", media: filteredRecentlyAired, source: { kind: "recently-aired", title: "Recently aired", now: recentlyAired.now } })} />
                    <DesktopCardStrip>
                        {filteredRecentlyAired.slice(0, 20).map(media => (
                            <DesktopPosterCard
                                key={`aired-${media.id}`}
                                image={media.coverImage?.extraLarge ?? media.coverImage?.large ?? undefined}
                                title={mediaTitle(media)}
                                subtitle={media.format ?? undefined}
                                onPress={() => openEntry(media.id)}
                            />
                        ))}
                    </DesktopCardStrip>
                </DesktopRow>
            ) : null}

            {filteredShelves.map(shelf => (
                <DesktopRow key={shelf.type ?? shelf.title} rowKey={String(shelf.type ?? shelf.title)}>
                    <DesktopSectionHeader title={shelf.title} detail={`${shelf.media.length}`} onSeeAll={() => setSeeAll({ title: shelf.title, media: shelf.media })} />
                    <DesktopCardStrip>
                        {shelf.media.map(media => (
                            <DesktopPosterCard
                                key={media.id}
                                image={media.coverImage?.extraLarge ?? media.coverImage?.large ?? undefined}
                                title={mediaTitle(media)}
                                subtitle={media.format ?? undefined}
                                onPress={() => openEntry(media.id)}
                            />
                        ))}
                    </DesktopCardStrip>
                </DesktopRow>
            ))}

            {shelves.length === 0 && (
                <DesktopEmpty label="Your library is empty. Add anime on AniList and they will show up here." />
            )}
        </DesktopPage>
    )
}
