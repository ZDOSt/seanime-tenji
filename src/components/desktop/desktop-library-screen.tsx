import type { AL_BaseAnime } from "@/api/generated/types"
import {
    DesktopCardStrip,
    DesktopContinueCard,
    DesktopEmpty,
    DesktopPage,
    DesktopPosterCard,
    DesktopRow,
    DesktopSectionHeader,
} from "@/components/desktop/desktop-kit"
import { DESKTOP } from "@/components/desktop/desktop-theme"
import { useAnimeLibraryCollection } from "@/hooks/use-anime-library-collection"
import { mediaTitle } from "@/lib/media-metadata"
import { router } from "expo-router"
import * as React from "react"
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { ActivityIndicator, Text, View } from "react-native"

/**
 * Desktop home: the TV home's shape (hero, Continue watching, library shelves) rebuilt with desktop primitives so
 * pointer and keyboard work natively. Data comes from the same hooks the TV screen uses, so behaviour is identical.
 */
export function DesktopLibraryScreen({ onNavigate }: { onNavigate?: (key: "anime" | "discover" | "lists" | "settings") => void } = {}) {
    const { isLoading, continueWatchingList, libraryCollectionList } = useAnimeLibraryCollection()
    console.info("[desk] render", { isLoading, continueWatching: continueWatchingList.length, shelves: libraryCollectionList.length })

    const heroItem = continueWatchingList[0]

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

    const openEntry = React.useCallback((mediaId?: number) => {
        if (!mediaId) return
        router.push({ pathname: "/(app)/entry/anime/[id]", params: { id: String(mediaId) } } as any)
    }, [])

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
            {!!heroItem?.episode?.baseAnime && (
                <View style={{ paddingHorizontal: DESKTOP.gutter }}>
                    <View
                        style={{
                            height: 340,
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
                        <View style={{ padding: 32, gap: 8, maxWidth: 620 }}>
                            <Text style={{ color: DESKTOP.text, fontSize: 34, fontWeight: "800", lineHeight: 40 }}>
                                {mediaTitle(heroItem.episode.baseAnime)}
                            </Text>
                            <Text style={{ color: DESKTOP.textMuted, fontSize: 14 }}>
                                {`Episode ${heroItem.episode.progressNumber ?? heroItem.episode.episodeNumber}`}
                                {heroItem.episode.displayTitle && heroItem.episode.displayTitle !== `Episode ${heroItem.episode.progressNumber ?? heroItem.episode.episodeNumber}`
                                    ? ` · ${heroItem.episode.displayTitle}`
                                    : ""}
                            </Text>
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
                <DesktopSectionHeader title="Continue watching" detail={`${continueWatchingList.length}`} />
                {continueWatchingList.length === 0 ? (
                    <DesktopEmpty label="Nothing here yet. Start watching an anime and it will appear." />
                ) : (
                    <DesktopCardStrip>
                        {continueWatchingList.map((item, index) => {
                            const episode = item.episode
                            const media = episode.baseAnime
                            const image = episode.episodeMetadata?.image ?? media?.bannerImage ?? media?.coverImage?.extraLarge
                            const progress = episode.progressNumber
                                ? 0
                                : 0
                            return (
                                <DesktopContinueCard
                                    key={`${media?.id ?? index}-${episode.episodeNumber}`}
                                    image={image}
                                    title={mediaTitle(media)}
                                    episode={`Episode ${episode.progressNumber ?? episode.episodeNumber}`}
                                    progress={progress}
                                    onPress={() => openEntry(media?.id)}
                                />
                            )
                        })}
                    </DesktopCardStrip>
                )}
            </DesktopRow>

            {shelves.map(shelf => (
                <DesktopRow key={shelf.type ?? shelf.title} rowKey={String(shelf.type ?? shelf.title)}>
                    <DesktopSectionHeader title={shelf.title} detail={`${shelf.media.length}`} />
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
