import { Anime_Episode } from "@/api/generated/types"
import { useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { animeEntryPlaybackIntentAtom, createAnimeEntryPlaybackIntent } from "@/atoms/anime-entry.atoms"
import { useServerStatus } from "@/atoms/server.atoms"
import { EpisodeCardList } from "@/components/features/anime/episode-card-list"
import { ContinueRefreshChip, ContinueRefreshHint } from "@/components/features/continue-refresh-ui"
import { ContinueWatchingItem } from "@/hooks/use-anime-library-collection"
import { getContinueWatchingSpoilerActive } from "@/lib/anime-spoilers"
import { getContinueWatchingBadge } from "@/lib/continue-watching-meta"
import { useDismissContinueWatching } from "@/lib/use-dismiss-continue-watching"
import { useContinueWatchingRefresh } from "@/hooks/use-continue-watching-refresh"
import { shouldTriggerSwipeRightRefresh } from "@/lib/continue-watching-refresh"
import type { ContinueWatchingBadge } from "@/lib/continue-watching-meta"
import { router } from "expo-router"
import { useSetAtom } from "jotai"
import * as React from "react"
import { Alert, PanResponder, View } from "react-native"
import Animated from "react-native-reanimated"

type ContinueWatchingProps = {
    items: ContinueWatchingItem[]
    isLoading?: boolean
    onRefresh?: () => Promise<unknown> | unknown
}

export function ContinueWatching(props: ContinueWatchingProps) {
    const {
        items,
        isLoading = false,
        onRefresh,
    } = props
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const serverStatus = useServerStatus()
    const setPlaybackIntent = useSetAtom(animeEntryPlaybackIntentAtom)

    const episodes = React.useMemo(() => items.map(item => item.episode), [items])
    const continueWatchingSpoilerActive = getContinueWatchingSpoilerActive(serverStatus)

    // One badge per show, computed once per data change: "New episode" wins, then the next airing.
    const dismiss = useDismissContinueWatching()

    const handleLongPress = React.useCallback((episode: any) => {
        const mediaId = episode?.baseAnime?.id
        if (!mediaId) return
        const title = episode?.baseAnime?.title?.userPreferred ?? "This show"
        Alert.alert("Remove from Continue Watching?", `${title} will be hidden until you watch it again.`, [
            { text: "Cancel", style: "cancel" },
            { text: "Remove", style: "destructive", onPress: () => dismiss.mutate({ mediaId }) },
        ])
    }, [dismiss])

    const badgeByMediaId = React.useMemo(() => {
        const badges = new Map<number, ContinueWatchingBadge>()
        const nowSeconds = Date.now() / 1000

        for (const item of items) {
            const mediaId = item.episode.baseAnime?.id
            if (!mediaId) continue

            const badge = getContinueWatchingBadge(item.meta, nowSeconds)
            if (badge) badges.set(mediaId, badge)
        }

        return badges
    }, [items])

    const handleEpisodePress = React.useCallback((episode: Anime_Episode) => {
        const item = items.find(entry => (
            entry.episode.baseAnime?.id === episode.baseAnime?.id &&
            entry.episode.episodeNumber === episode.episodeNumber
        ))

        const mediaId = episode.baseAnime?.id
        if (!item || !mediaId) return

        if (item.sourceView === "library" && episode.localFile?.path) {
            setPlaybackIntent(createAnimeEntryPlaybackIntent({
                kind: "play-local-episode",
                mediaId,
                episodeNumber: episode.episodeNumber,
            }))
        }

        router.push({
            pathname: "/(app)/entry/anime/[id]",
            params: {
                id: String(mediaId),
                // No view hint: these items come from the *stream* collection, and their sourceView
                // ("library") does not describe where the show actually lives. Without it the entry
                // screen picks the view from the user's episode-source setting, as everywhere else.
            },
        })
    }, [items, setPlaybackIntent])


    const offsetXRef = React.useRef(0)
    const [atRowStart, setAtRowStart] = React.useState(true)
    const canRefresh = !!onRefresh
    const { refreshing, justUpdated, refresh } = useContinueWatchingRefresh(onRefresh ?? (() => Promise.resolve()))

    const handleScrollOffsetX = React.useCallback((offsetX: number) => {
        offsetXRef.current = offsetX
        const atStart = offsetX <= 0.5
        setAtRowStart(prev => (prev === atStart ? prev : atStart))
    }, [])

    const panResponder = React.useMemo(() => PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_event, gesture) => {
            if (!canRefresh || episodes.length === 0) return false
            if (offsetXRef.current > 0.5) return false
            return gesture.dx > 12 && Math.abs(gesture.dy) < 14 && gesture.dx > Math.abs(gesture.dy)
        },
        onPanResponderRelease: (_event, gesture) => {
            if (shouldTriggerSwipeRightRefresh({ atRowStart: offsetXRef.current <= 0.5, deltaX: gesture.dx })) {
                void refresh()
            }
        },
    }), [canRefresh, episodes.length, refresh])

    if (isLoading || !episodes?.length) return null

    return (
        <Animated.View
            className="space-y-4"
            {...(panResponder.panHandlers as any)}
        >
            {canRefresh && (atRowStart || refreshing || justUpdated) ? (
                <View pointerEvents="none" style={{ position: "absolute", right: 16, top: 18, zIndex: 2 }}>
                    {refreshing || justUpdated
                        ? <ContinueRefreshChip refreshing={refreshing} justUpdated={justUpdated} />
                        : <ContinueRefreshHint text="Swipe right to refresh" />}
                </View>
            ) : null}
            <EpisodeCardList
                onScrollOffsetX={handleScrollOffsetX}
                onEpisodeLongPress={handleLongPress}
                title="Continue watching"
                episodes={episodes}
                onEpisodePress={handleEpisodePress}
                watchHistory={watchHistory}
                spoilerActive={continueWatchingSpoilerActive}
                showAnimeTitle
                badgeByMediaId={badgeByMediaId}
            />
        </Animated.View>
    )
}
