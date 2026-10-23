import type { AL_BaseAnime } from "@/api/generated/types"
import { TVMediaCard } from "@/components/tv/tv-media-card"
import { TV, tvSize } from "@/components/tv/tv-scale"
import type { TVMediaMeta } from "@/lib/tv/tv-media-meta"
import { router } from "expo-router"
import * as React from "react"
import { ActivityIndicator, FlatList, Text, useWindowDimensions, View } from "react-native"

type Props = {
    media: AL_BaseAnime[]
    query?: string
    loadingMore?: boolean
    onEndReached?: () => void
    /**
     * Fired when D-pad focus lands on the grid's last row.
     *
     * TV users have no scrollbar, so reaching the bottom with the D-pad is the
     * "end reached" signal; touch scrolling still goes through `onEndReached`.
     */
    onFocusLastRow?: () => void
    onMediaPress?: (media: AL_BaseAnime) => void
    showAudienceScore?: boolean
    hideProgress?: boolean
    hideLibraryBadge?: boolean
    /** Give the first card `hasTVPreferredFocus` on a dedicated full-screen grid. */
    autoFocusFirst?: boolean
    badgeById?: ReadonlyMap<number, string>
    metaById?: ReadonlyMap<number, TVMediaMeta>
    emptyTitle?: string
    emptyText?: string
    emptyComponent?: React.ReactElement
    header?: React.ReactElement
    topInset?: number
}

export function TVMediaGrid({
    media,
    query,
    loadingMore,
    onEndReached,
    onFocusLastRow,
    onMediaPress,
    showAudienceScore,
    hideProgress,
    hideLibraryBadge,
    autoFocusFirst,
    badgeById,
    metaById,
    emptyTitle,
    emptyText,
    emptyComponent,
    header,
    topInset,
}: Props) {
    const { width } = useWindowDimensions()
    const gap = tvSize(22)
    const gridTop = topInset ?? tvSize(28)
    const columns = Math.max(4, Math.floor((width - (TV.gutter * 2)) / tvSize(190)))
    const cardWidth = Math.floor((width - (TV.gutter * 2) - ((columns - 1) * gap)) / columns)

    const open = React.useCallback((item: AL_BaseAnime) => {
        if (onMediaPress) {
            onMediaPress(item)
            return
        }
        router.push(`/(app)/entry/anime/${item.id}`)
    }, [onMediaPress])

    const renderItem = React.useCallback(({ item, index }: { item: AL_BaseAnime; index: number }) => {
        const meta = metaById?.get(item.id)
        // Reaching the last row with the D-pad is what a TV user does instead of
        // scrolling; the card itself keeps focus while the next page appends.
        const lastRowStart = Math.floor(Math.max(0, media.length - 1) / columns) * columns
        const inLastRow = index >= lastRowStart
        return (
            <TVMediaCard
                media={item}
                width={cardWidth}
                preferred={index === 0}
                preferredOverride={autoFocusFirst ? index === 0 : undefined}
                showAudienceScore={showAudienceScore}
                hideProgress={hideProgress}
                hideLibraryBadge={hideLibraryBadge}
                badge={badgeById?.get(item.id)}
                listData={meta?.listData}
                libraryData={meta?.libraryData}
                nakamaLibraryData={meta?.nakamaLibraryData}
                onFocus={inLastRow ? onFocusLastRow : undefined}
                onPress={() => open(item)}
            />
        )
    }, [autoFocusFirst, badgeById, cardWidth, hideLibraryBadge, hideProgress, media.length, metaById, onFocusLastRow, open, showAudienceScore, columns])

    return (
        <FlatList
            key={`tv-media-grid-${columns}`}
            data={media}
            fadingEdgeLength={{
                start: header ? TV.navInset + tvSize(18) : gridTop + tvSize(18),
                end: 0,
            }}
            renderItem={renderItem}
            keyExtractor={item => String(item.id)}
            numColumns={columns}
            columnWrapperStyle={{
                gap,
                justifyContent: "center",
                paddingHorizontal: TV.gutter,
            }}
            contentContainerStyle={{
                paddingTop: header ? 0 : gridTop,
                paddingBottom: tvSize(90),
                gap: tvSize(30),
                flexGrow: 1,
            }}
            showsVerticalScrollIndicator={false}
            removeClippedSubviews={false}
            initialNumToRender={columns * 3}
            maxToRenderPerBatch={columns * 2}
            windowSize={7}
            onEndReached={onEndReached}
            onEndReachedThreshold={0.45}
            ListHeaderComponent={header}
            ListEmptyComponent={emptyComponent ?? (
                <View
                    style={{
                        flex: 1,
                        minHeight: tvSize(320),
                        alignItems: "center",
                        justifyContent: "center",
                        gap: tvSize(8),
                        paddingHorizontal: TV.gutter,
                    }}
                >
                    <Text className="font-bold text-white" style={{ fontSize: tvSize(28) }}>
                        {emptyTitle ?? (query ? `No results for “${query}”` : "Nothing here yet")}
                    </Text>
                    <Text className="text-white/40" style={{ fontSize: tvSize(18) }}>
                        {emptyText ?? "Try another title or change the filters."}
                    </Text>
                </View>
            )}
            ListFooterComponent={loadingMore ? (
                <View
                    style={{
                        paddingVertical: tvSize(30),
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: tvSize(12),
                    }}
                >
                    <ActivityIndicator size="small" color="rgba(255,255,255,0.55)" />
                    <Text className="font-medium text-white/40" style={{ fontSize: tvSize(18) }}>
                        Loading more…
                    </Text>
                </View>
            ) : null}
        />
    )
}
