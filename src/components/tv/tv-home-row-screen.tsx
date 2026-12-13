import { TVFocusGuideView } from "@/lib/tv-compat"
import type { AL_BaseAnime } from "@/api/generated/types"
import { TVMediaGrid } from "@/components/tv/tv-media-grid"
import { TV, tvSize } from "@/components/tv/tv-scale"
import { useHomeRowMedia } from "@/hooks/use-home-row-media"
import type { HomeRowKind, HomeRowSource } from "@/lib/home/home-row-source"
import { router } from "expo-router"
import * as React from "react"
import { ActivityIndicator, Text, View } from "react-native"

const EMPTY_COPY: Record<HomeRowKind, { title: string, text: string }> = {
    "library": {
        title: "Nothing in this list",
        text: "Add a title to this status from Discover or the phone app.",
    },
    "my-list": {
        title: "Nothing in this list",
        text: "This AniList list has no entries right now.",
    },
    "local": {
        title: "No shows on the server",
        text: "Downloads stored on the Seanime server will appear here.",
    },
    "recently-aired": {
        title: "No recent episodes",
        text: "Aired episodes from your lists will show up here.",
    },
    "missed-sequels": {
        title: "You're all caught up",
        text: "No missed sequels were found in your collection.",
    },
    "anime-carousel": {
        title: "No titles match this row",
        text: "Try changing the row's filters in the web client.",
    },
    "discover-trending": {
        title: "Nothing trending",
        text: "AniList returned no trending titles for this filter right now.",
    },
    "discover-current-season": {
        title: "No titles this season",
        text: "AniList has no scored titles for the current season yet.",
    },
    "discover-past-season": {
        title: "No titles last season",
        text: "AniList has no scored titles for the previous season.",
    },
    "discover-upcoming": {
        title: "Nothing announced",
        text: "AniList has no upcoming titles matching this row right now.",
    },
    "discover-movies": {
        title: "No trending movies",
        text: "AniList returned no trending movies right now.",
    },
}

const INVALID_SOURCE_COPY = {
    title: "Couldn't open this row",
    text: "Go back and pick a row again.",
}

function LoadingState() {
    return (
        <View
            style={{
                minHeight: tvSize(340),
                alignItems: "center",
                justifyContent: "center",
            }}
        >
            <ActivityIndicator size="large" color="#a89fff" />
        </View>
    )
}

/**
 * Full-screen grid for one capped row from TV home or Discover.
 *
 * The route only carries the row source identifiers; this component re-runs
 * the same query the row's screen used.
 */
export function TVHomeRowScreen({ source }: { source: HomeRowSource | null }) {
    const {
        media,
        isLoading,
        canLoadMore,
        isLoadingMore,
        loadMore: requestMore,
        badgeById,
        metaById,
    } = useHomeRowMedia(source)
    const loading = isLoading && media.length === 0
    const emptyCopy = source ? EMPTY_COPY[source.kind] : INVALID_SOURCE_COPY
    // Discover shows audience scores on its own rows; keep the full-screen grid
    // consistent with the row the user opened.
    const isDiscoverRow = source?.kind.startsWith("discover-") ?? false
    const showAudienceScore = source?.kind === "recently-aired"
        || source?.kind === "missed-sequels"
        || source?.kind === "anime-carousel"
        || isDiscoverRow

    // `hasTVPreferredFocus` on the first card is only needed for the opening
    // focus. Once paging starts the grid grows enough to unmount/re-mount that
    // card, and a re-mount must not steal focus from wherever the user is.
    const [autoFocusFirst, setAutoFocusFirst] = React.useState(true)

    const loadMore = React.useCallback(() => {
        setAutoFocusFirst(false)
        requestMore()
    }, [requestMore])

    const openMedia = React.useCallback((item: AL_BaseAnime) => {
        if (source?.kind === "local") {
            router.push({
                pathname: "/(app)/entry/anime/[id]",
                params: { id: String(item.id), initialView: "server-local" },
            })
            return
        }

        router.push(`/(app)/entry/anime/${item.id}`)
    }, [source?.kind])

    const header = (
        <View
            style={{
                paddingTop: TV.navInset,
                paddingHorizontal: TV.gutter,
                paddingBottom: tvSize(6),
                gap: tvSize(4),
            }}
        >
            <Text
                className="font-bold text-white"
                numberOfLines={1}
                style={{ fontSize: tvSize(34) }}
            >
                {source?.title ?? "Anime"}
            </Text>
            <Text
                className="font-medium text-white/35"
                style={{ fontSize: tvSize(20) }}
            >
                {loading ? "Loading…" : `${media.length} ${media.length === 1 ? "title" : "titles"}`}
            </Text>
        </View>
    )

    const grid = (
        <TVMediaGrid
            media={media}
            header={header}
            autoFocusFirst={autoFocusFirst}
            showAudienceScore={showAudienceScore}
            hideLibraryBadge={source?.kind === "local"}
            badgeById={badgeById}
            metaById={metaById}
            onMediaPress={openMedia}
            loadingMore={isLoadingMore}
            // Page 1 only; both handlers are disabled once the row is exhausted.
            onEndReached={canLoadMore ? loadMore : undefined}
            onFocusLastRow={canLoadMore ? loadMore : undefined}
            emptyComponent={loading ? <LoadingState /> : undefined}
            emptyTitle={emptyCopy.title}
            emptyText={emptyCopy.text}
        />
    )

    return (
        <View style={{ flex: 1, backgroundColor: "#0a0a0a" }}>
            {media.length > 0 ? (
                // Mounting the guide only once there are cards makes its
                // autoFocus land on the first card even when the row was still
                // loading on the screen's first render.
                <TVFocusGuideView autoFocus style={{ flex: 1 }}>
                    {grid}
                </TVFocusGuideView>
            ) : grid}
        </View>
    )
}
