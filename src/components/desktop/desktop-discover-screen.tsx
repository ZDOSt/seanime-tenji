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
import {
    DesktopCardStrip,
    DesktopEmpty,
    DesktopGrid,
    DesktopPage,
    DesktopPagedGrid,
    DesktopSeeAll,
    DesktopPosterCard,
    DesktopRow,
    DesktopSectionHeader,
    Hoverable,
} from "@/components/desktop/desktop-kit"
import { DESKTOP, useDesktopMetrics } from "@/components/desktop/desktop-theme"
import type { HomeRowSource } from "@/lib/home/home-row-source"
import { cleanHtml, mediaTitle } from "@/lib/media-metadata"
import { SEARCH_MEDIA_GENRES } from "@/lib/search/search-constants"
import Ionicons from "@expo/vector-icons/Ionicons"
import { LinearGradient } from "expo-linear-gradient"
import { Image } from "expo-image"
import { router } from "expo-router"
import * as React from "react"
import { Pressable, ScrollView, Text, View } from "react-native"

/**
 * Desktop Discover: same data as the TV discover screen, rebuilt with the desktop kit so it scales from a laptop to an
 * ultrawide window instead of stretching TV-sized hero buttons across the screen.
 */
export function DesktopDiscoverScreen() {
    const metrics = useDesktopMetrics()
    const serverStatus = useServerStatus()
    const [genre, setGenre] = React.useState<string | null>(null)
    const [seeAll, setSeeAll] = React.useState<{ title: string; media: any[]; source?: HomeRowSource } | null>(null)
    const trending = useDiscoverTrendingAnime(true, genre ? [genre] : undefined)
    const current = useDiscoverCurrentSeasonAnime()
    const recent = useDiscoverRecentlyAired()
    const past = useDiscoverPastSeasonAnime()
    const upcoming = useDiscoverUpcomingAnime()
    const movies = useDiscoverTrendingMovies()
    const missed = useDiscoverMissedSequels()
    const hideScore = serverStatus?.settings?.anilist?.hideAudienceScore ?? false

    const trendingMedia = React.useMemo(
        () => (trending.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] | undefined) ?? [],
        [trending.data?.Page?.media],
    )
    const [heroIndex, setHeroIndex] = React.useState(0)
    const heroItems = React.useMemo(() => trendingMedia.filter(media => !!media.bannerImage).slice(0, 12), [trendingMedia])
    const hero = heroItems[Math.min(heroIndex, Math.max(0, heroItems.length - 1))]

    React.useEffect(() => {
        if (heroItems.length <= 1) return
        const timer = setTimeout(() => setHeroIndex(i => (i + 1) % heroItems.length), 9000)
        return () => clearTimeout(timer)
    }, [heroIndex, heroItems.length])

    const openMedia = React.useCallback((media: AL_BaseAnime) => {
        router.push(`/(app)/entry/anime/${media.id}`)
    }, [])

    const shelves: { key: string, title: string, media: AL_BaseAnime[], source?: HomeRowSource }[] = [
        { key: "trending", title: "Trending right now", media: trendingMedia, source: { kind: "discover-trending", title: "Trending right now", ...(genre ? { genre } : {}) } as HomeRowSource },
        { key: "recent", title: "Aired recently", media: recent.media, source: { kind: "recently-aired", title: "Aired recently", now: recent.now } as HomeRowSource },
        { key: "season", title: `Top of ${getCurrentSeasonLabel()}`, media: (current.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] | undefined) ?? [], source: { kind: "discover-current-season", title: `Top of ${getCurrentSeasonLabel()}` } as HomeRowSource },
        { key: "past-season", title: `Best of ${getPreviousSeasonLabel()}`, media: (past.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] | undefined) ?? [], source: { kind: "discover-past-season", title: `Best of ${getPreviousSeasonLabel()}` } as HomeRowSource },
        { key: "upcoming", title: "Coming soon", media: (upcoming.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] | undefined) ?? [], source: { kind: "discover-upcoming", title: "Coming soon" } as HomeRowSource },
        { key: "movies", title: "Trending movies", media: (movies.data?.Page?.media?.filter(Boolean) as AL_BaseAnime[] | undefined) ?? [], source: { kind: "discover-movies", title: "Trending movies" } as HomeRowSource },
        { key: "missed", title: "You might have missed", media: missed.data ?? [] },
    ].filter(shelf => shelf.media.length > 0)

    if (seeAll) {
        return (
            <DesktopPage active="discover">
                <DesktopSeeAll title={seeAll.title} onBack={() => setSeeAll(null)}>
                    {seeAll.source ? (
                        <DesktopPagedGrid source={seeAll.source} initialMedia={seeAll.media} openMedia={media => openMedia(media)} />
                    ) : (
                        <DesktopGrid>
                            {seeAll.media.map(media => (
                                <DesktopPosterCard
                                    key={`discover-see-all-${media.id}`}
                                    image={media.coverImage?.extraLarge ?? media.coverImage?.large ?? undefined}
                                    title={mediaTitle(media)}
                                    subtitle={media.format?.replaceAll("_", " ") ?? undefined}
                                    onPress={() => openMedia(media)}
                                />
                            ))}
                        </DesktopGrid>
                    )}
                </DesktopSeeAll>
            </DesktopPage>
        )
    }

    return (
        <DesktopPage active="discover">
            <View style={{ paddingHorizontal: metrics.gutter, gap: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ color: DESKTOP.text, fontSize: metrics.sectionSize, fontWeight: "800" }}>Discover</Text>
                    <Hoverable
                        onPress={() => router.push({ pathname: "/(app)/(tabs)/discover/search", params: { type: "anime" } })}
                        style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, height: 38, borderRadius: 19, backgroundColor: DESKTOP.surface, borderWidth: 1, borderColor: DESKTOP.border }}
                    >
                        {({ hovered }: any) => (
                            <>
                                <Ionicons name="search" size={15} color={hovered ? DESKTOP.text : DESKTOP.textMuted} />
                                <Text style={{ color: hovered ? DESKTOP.text : DESKTOP.textMuted, fontSize: 13, fontWeight: "600" }}>Search anime</Text>
                            </>
                        )}
                    </Hoverable>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {[null, ...SEARCH_MEDIA_GENRES].map(option => {
                        const active = genre === option
                        return (
                            <Hoverable
                                key={option ?? "all"}
                                onPress={() => { setGenre(option); setHeroIndex(0) }}
                                style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: "center", borderWidth: 1, borderColor: active ? DESKTOP.accent : DESKTOP.border, backgroundColor: active ? "rgba(109,92,240,0.22)" : DESKTOP.surface }}
                            >
                                {({ hovered }: any) => (
                                    <Text style={{ color: active || hovered ? DESKTOP.text : DESKTOP.textMuted, fontSize: 13, fontWeight: "600" }}>{option ?? "All"}</Text>
                                )}
                            </Hoverable>
                        )
                    })}
                </ScrollView>
            </View>

            {hero ? (
                <View style={{ paddingHorizontal: metrics.gutter }}>
                    <View style={{ height: metrics.heroHeight, borderRadius: DESKTOP.radiusLarge, overflow: "hidden", backgroundColor: DESKTOP.surface, borderWidth: 1, borderColor: DESKTOP.border, justifyContent: "flex-end" }}>
                        <Image
                            source={{ uri: hero.bannerImage ?? hero.coverImage?.extraLarge ?? undefined }}
                            style={{ position: "absolute", inset: 0 } as any}
                            contentFit="cover"
                            transition={200}
                        />
                        <LinearGradient
                            colors={["rgba(11,11,13,0.1)", "rgba(11,11,13,0.72)", "rgba(11,11,13,0.97)"]}
                            locations={[0, 0.55, 1]}
                            style={{ position: "absolute", inset: 0 } as any}
                        />
                        <View style={{ padding: Math.round(32 * metrics.scale), gap: 8, maxWidth: Math.min(760, metrics.maxContent * 0.5) }}>
                            <Text style={{ color: DESKTOP.textMuted, fontSize: 12, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase" }}>Trending right now</Text>
                            <Text style={{ color: DESKTOP.text, fontSize: metrics.titleSize, fontWeight: "800" }}>{mediaTitle(hero)}</Text>
                            <Text style={{ color: DESKTOP.textMuted, fontSize: 13 }}>
                                {[hero.seasonYear, hero.format?.replaceAll("_", " "), hero.genres?.slice(0, 3).join(" · ")].filter(Boolean).join(" · ")}
                            </Text>
                            <Text numberOfLines={2} style={{ color: DESKTOP.textMuted, fontSize: 13, lineHeight: 19 }}>{cleanHtml(hero.description)}</Text>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 }}>
                                <Hoverable
                                    onPress={() => openMedia(hero)}
                                    style={{ paddingHorizontal: 24, height: 42, borderRadius: 8, justifyContent: "center", backgroundColor: DESKTOP.accent }}
                                >
                                    {() => <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700" }}>Open anime</Text>}
                                </Hoverable>
                                {heroItems.length > 1 ? (
                                    <>
                                        <Hoverable
                                            onPress={() => setHeroIndex(i => (i - 1 + heroItems.length) % heroItems.length)}
                                            style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" }}
                                        >
                                            {() => <Ionicons name="chevron-back" size={18} color="#fff" />}
                                        </Hoverable>
                                        <Hoverable
                                            onPress={() => setHeroIndex(i => (i + 1) % heroItems.length)}
                                            style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" }}
                                        >
                                            {() => <Ionicons name="chevron-forward" size={18} color="#fff" />}
                                        </Hoverable>
                                        <Text style={{ color: DESKTOP.textFaint, fontSize: 12 }}>{`${heroIndex + 1}/${heroItems.length}`}</Text>
                                    </>
                                ) : null}
                                {!hideScore && hero.meanScore ? (
                                    <Text style={{ color: DESKTOP.textMuted, fontSize: 13 }}>{`♥ ${hero.meanScore}`}</Text>
                                ) : null}
                            </View>
                        </View>
                    </View>
                </View>
            ) : null}

            {trending.isLoading && shelves.length === 0 ? (
                <DesktopEmpty label="Loading discover…" />
            ) : null}

            {shelves.map(shelf => (
                <DesktopRow key={shelf.key} rowKey={shelf.key}>
                    <DesktopSectionHeader title={shelf.title} detail={`${shelf.media.length}`} onSeeAll={() => setSeeAll({ title: shelf.title, media: shelf.media, source: shelf.source })} />
                    <DesktopCardStrip>
                        {shelf.media.slice(0, 24).map(media => (
                            <DesktopPosterCard
                                key={`${shelf.key}-${media.id}`}
                                image={media.coverImage?.extraLarge ?? media.coverImage?.large ?? undefined}
                                title={mediaTitle(media)}
                                subtitle={media.format?.replaceAll("_", " ") ?? undefined}
                                onPress={() => openMedia(media)}
                            />
                        ))}
                    </DesktopCardStrip>
                </DesktopRow>
            ))}

            {!trending.isLoading && shelves.length === 0 ? (
                <DesktopEmpty label="Nothing to discover right now." />
            ) : null}
        </DesktopPage>
    )
}
