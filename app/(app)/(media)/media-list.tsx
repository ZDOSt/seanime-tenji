import { AL_BaseAnime, AL_BaseManga } from "@/api/generated/types"
import { __media_listPageContentAtom, type MediaListPageContent } from "@/atoms/media-list"
import { MediaEntryCard } from "@/components/features/media/media-entry-card"
import { SafeView } from "@/components/layout/layout-view"
import { Button } from "@/components/ui/button"
import { useHomeRowMedia } from "@/hooks/use-home-row-media"
import { useIOSScrollRefreshRateWorkaround } from "@/hooks/use-ios-scroll-refresh-rate-workaround"
import type { HomeRowSource } from "@/lib/home/home-row-source"
import { parseHomeRowSource } from "@/lib/home/home-row-source"
import { isHomeRowPageable } from "@/lib/home/home-row-paging"
import { Ionicons } from "@/lib/icons/Ionicons"
import { buildMediaEntryHref, getMediaEntryKind } from "@/lib/media-entry-route"
import { getMediaGridLayout } from "@/lib/responsive-card-layout"
import { FlashList } from "@shopify/flash-list"
import { router, useLocalSearchParams } from "expo-router"
import { useAtom } from "jotai/react"
import React from "react"
import { ActivityIndicator, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

const SPACING = 10
const PADDING_HORIZONTAL = 8


export default function MediaList() {
    const params = useLocalSearchParams()
    const source = React.useMemo(() => parseHomeRowSource(params), [params])
    const [mediaListPageContent] = useAtom(__media_listPageContentAtom)

    if (!mediaListPageContent) return null

    // Only the pageable AniList rows (home carousel / recently aired and the
    // Discover anime rows) re-run their row query and page; every finite row
    // (library, My Lists, downloads) keeps the array it was opened with,
    // exactly as before.
    if (source && isHomeRowPageable(source.kind)) {
        return <PagedMediaList content={mediaListPageContent} source={source} />
    }

    return <StaticMediaList content={mediaListPageContent} />
}

function StaticMediaList({ content }: { content: MediaListPageContent }) {
    return <MediaListScaffold content={content} media={content.media} />
}

function PagedMediaList({ content, source }: { content: MediaListPageContent, source: HomeRowSource }) {
    const { media, isLoading, canLoadMore, isLoadingMore, loadMore } = useHomeRowMedia(source)

    // Page 1 is usually a cache hit. While it resolves on a cold cache, keep
    // showing the row's own items instead of a blank grid.
    const displayMedia = media.length > 0 || !isLoading ? media : content.media
    const loading = isLoading && displayMedia.length === 0

    return <MediaListScaffold
        content={content}
        media={displayMedia}
        loading={loading}
        loadingMore={isLoadingMore}
        onEndReached={canLoadMore ? loadMore : undefined}
    />
}

function MediaListScaffold({
    content,
    media,
    loading = false,
    loadingMore = false,
    onEndReached,
}: {
    content: MediaListPageContent
    media: Array<AL_BaseAnime | AL_BaseManga>
    loading?: boolean
    loadingMore?: boolean
    onEndReached?: () => void
}) {
    const canGoBack = router.canGoBack()
    const { width: screenWidth } = useWindowDimensions()
    const insets = useSafeAreaInsets()
    const usableWidth = Math.max(1, screenWidth - insets.left - insets.right)
    const { cardWidth, numColumns } = React.useMemo(
        () => getMediaGridLayout({
            screenWidth: usableWidth,
            horizontalPadding: PADDING_HORIZONTAL,
            spacing: SPACING,
        }),
        [usableWidth],
    )

    useIOSScrollRefreshRateWorkaround()

    const keyExtractor = React.useCallback((item: AL_BaseAnime | AL_BaseManga, index: number) => `${item.id}-${index}`, [])

    const renderItem = React.useCallback(({ item, index }: { item: AL_BaseAnime | AL_BaseManga, index: number }) => {
        const itemType = getMediaEntryKind(item, content.type)

        if (itemType === "manga") {
            return <MediaEntryCard
                type="manga"
                cardWidth={cardWidth}
                media={item as AL_BaseManga}
                onPress={() => router.push(buildMediaEntryHref(item, content.type))}
            />
        }

        return <MediaEntryCard
            type="anime"
            cardWidth={cardWidth}
            media={item as AL_BaseAnime}
            onPress={() => router.push(buildMediaEntryHref(item, content.type))}
        />
    }, [cardWidth, content.type])

    return (
        <SafeView>
            <View className="flex flex-row gap-0 items-center px-4">
                {canGoBack && <Button
                    variant="secondary" size="icon" className="rounded-full"
                    onPress={() => router.back()}
                >
                    <Ionicons name="arrow-back" size={18} colorClassName="accent-foreground" />
                </Button>}
                <Text className="text-xl font-bold text-foreground p-4">
                    <Text>{content.title}</Text>
                    <Text className="text-xl text-muted-foreground">&nbsp;&nbsp;{loading ? "…" : media.length}</Text>
                </Text>
            </View>
            <View
                className="flex-1"
            >
                <FlashList
                    key={`media-list-${numColumns}`}
                    data={media}
                    numColumns={numColumns}
                    showsVerticalScrollIndicator={false}
                    keyExtractor={keyExtractor}
                    renderItem={renderItem}
                    drawDistance={320}
                    contentContainerStyle={{ paddingHorizontal: PADDING_HORIZONTAL, paddingBottom: 50 }}
                    ItemSeparatorComponent={() => <View style={{ height: SPACING }} />}
                    decelerationRate="normal"
                    onEndReached={onEndReached}
                    onEndReachedThreshold={0.5}
                    ListFooterComponent={loadingMore ? <LoadingMoreFooter /> : undefined}
                    ListEmptyComponent={loading ? <LoadingFirstPage /> : undefined}
                />
            </View>
        </SafeView>
    )
}

/** Appending stays quiet: a small spinner under the grid, never a new screen. */
function LoadingMoreFooter() {
    return (
        <View className="flex-row items-center justify-center gap-2 py-4">
            <ActivityIndicator size="small" color="rgba(255,255,255,0.45)" />
            <Text className="text-sm text-muted-foreground">Loading more…</Text>
        </View>
    )
}

function LoadingFirstPage() {
    return (
        <View className="items-center py-16">
            <ActivityIndicator size="small" color="rgba(255,255,255,0.45)" />
        </View>
    )
}
