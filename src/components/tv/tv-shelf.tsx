import { TVFocusGuideView } from "@/lib/tv-compat"
import type { AL_BaseAnime } from "@/api/generated/types"
import { useTVFocus } from "@/components/tv/tv-focus"
import { TVMediaCard } from "@/components/tv/tv-media-card"
import { TVSectionHeader } from "@/components/tv/tv-section-header"
import { TV, tvSize } from "@/components/tv/tv-scale"
import { Ionicons } from "@/lib/icons/Ionicons"
import type { TVMediaMeta } from "@/lib/tv/tv-media-meta"
import { router } from "expo-router"
import * as React from "react"
import { Animated, FlatList, Pressable, Text, View } from "react-native"

export type { TVMediaMeta } from "@/lib/tv/tv-media-meta"

export type TVShelfSeeAll = {
    total: number
    onPress: () => void
    /** Focus the tile again when returning from the full-screen row. */
    restoreFocus?: boolean
    onRestoreFocus?: () => void
}

type TVShelfProps = {
    title: string
    media: AL_BaseAnime[]
    first?: boolean
    badgeById?: ReadonlyMap<number, string>
    metaById?: ReadonlyMap<number, TVMediaMeta>
    showAudienceScore?: boolean
    hideProgress?: boolean
    hideLibraryBadge?: boolean
    onMediaPress?: (media: AL_BaseAnime) => void
    navOnUp?: boolean
    /** Keep the home row short; the trailing See all tile shows the rest. */
    limit?: number
    seeAll?: TVShelfSeeAll
}

const TVSeeAllCard = React.memo(function TVSeeAllCard({
    total,
    width,
    onPress,
    restoreFocus,
    onRestoreFocus,
}: {
    total: number
    width: number
    onPress: () => void
    restoreFocus?: boolean
    onRestoreFocus?: () => void
}) {
    const focusState = useTVFocus(1.075, "See all")
    const ref = React.useRef<React.ElementRef<typeof Pressable>>(null)

    // Same requestTVFocus-on-two-frames pattern used when returning focus from
    // a drawer (see tv-my-lists-screen). The pushed screen can still own focus
    // while its pop animation runs, so retry once after it settles.
    React.useEffect(() => {
        if (!restoreFocus) return

        let secondFrame = 0
        let retry: ReturnType<typeof setTimeout> | null = null
        const focus = () => ref.current?.requestTVFocus()

        const firstFrame = requestAnimationFrame(() => {
            secondFrame = requestAnimationFrame(() => {
                focus()
                retry = setTimeout(() => {
                    focus()
                    onRestoreFocus?.()
                }, 180)
            })
        })

        return () => {
            cancelAnimationFrame(firstFrame)
            if (secondFrame) cancelAnimationFrame(secondFrame)
            if (retry) clearTimeout(retry)
        }
    }, [onRestoreFocus, restoreFocus])

    return (
        <Pressable
            ref={ref}
            onPress={onPress}
            onFocus={focusState.focus}
            onBlur={focusState.blur}
            scrollSnapAlign="start"
            accessibilityRole="button"
            accessibilityLabel={`See all ${total} titles`}
            style={{ width }}
        >
            <Animated.View style={focusState.style}>
                <View
                    style={{
                        width,
                        height: width * 1.42,
                        borderRadius: TV.radius,
                        borderWidth: TV.cardFocusBorder,
                        borderColor: focusState.focused ? TV.focusColor : "rgba(255,255,255,0.14)",
                        backgroundColor: "rgba(255,255,255,0.04)",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: tvSize(12),
                    }}
                >
                    <Ionicons
                        name="arrow-forward"
                        size={tvSize(38)}
                        color={focusState.focused ? TV.focusColor : "rgba(255,255,255,0.5)"}
                    />
                    <Text
                        className="font-semibold text-white"
                        style={{ fontSize: tvSize(24) }}
                    >
                        See all
                    </Text>
                </View>
                <Text
                    className="text-white/40"
                    numberOfLines={1}
                    style={{ marginTop: tvSize(10), fontSize: tvSize(18) }}
                >
                    {total} titles
                </Text>
            </Animated.View>
        </Pressable>
    )
})

export const TVShelf = React.memo(function TVShelf({
    title,
    media,
    first,
    badgeById,
    metaById,
    showAudienceScore,
    hideProgress,
    hideLibraryBadge,
    onMediaPress,
    navOnUp = false,
    limit,
    seeAll,
}: TVShelfProps) {
    const open = React.useCallback((id: number) => {
        router.push(`/(app)/entry/anime/${id}`)
    }, [])

    const renderItem = React.useCallback(({ item, index }: { item: AL_BaseAnime; index: number }) => {
        const meta = metaById?.get(item.id)
        return (
            <TVMediaCard
                media={item}
                width={tvSize(220)}
                preferred={first && index === 0}
                badge={badgeById?.get(item.id)}
                listData={meta?.listData}
                libraryData={meta?.libraryData}
                nakamaLibraryData={meta?.nakamaLibraryData}
                showAudienceScore={showAudienceScore}
                hideProgress={hideProgress}
                hideLibraryBadge={hideLibraryBadge}
                navOnUp={navOnUp}
                onPress={() => onMediaPress ? onMediaPress(item) : open(item.id)}
            />
        )
    }, [
        badgeById,
        first,
        hideLibraryBadge,
        hideProgress,
        metaById,
        onMediaPress,
        open,
        showAudienceScore,
        navOnUp,
    ])

    const visibleMedia = React.useMemo(
        () => limit !== undefined && media.length > limit ? media.slice(0, limit) : media,
        [limit, media],
    )

    if (media.length === 0) return null

    const showSeeAll = !!seeAll && limit !== undefined && media.length > limit

    return (
        <View style={{ gap: tvSize(12) }}>
            <TVSectionHeader title={title} count={media.length} />
            <TVFocusGuideView trapFocusLeft trapFocusRight>
                <FlatList
                    horizontal
                    data={visibleMedia}
                    renderItem={renderItem}
                    keyExtractor={item => String(item.id)}
                    snapToAlignment="item"
                    snapToItemPadding={TV.gutter}
                    style={{ flexGrow: 0 }}
                    contentContainerStyle={{
                        paddingHorizontal: TV.gutter,
                        paddingTop: tvSize(10),
                        paddingBottom: tvSize(14),
                        gap: TV.cardGap,
                    }}
                    showsHorizontalScrollIndicator={false}
                    removeClippedSubviews={false}
                    initialNumToRender={10}
                    maxToRenderPerBatch={8}
                    windowSize={5}
                    ListFooterComponent={showSeeAll ? (
                        <TVSeeAllCard
                            total={seeAll.total}
                            width={tvSize(220)}
                            onPress={seeAll.onPress}
                            restoreFocus={seeAll.restoreFocus}
                            onRestoreFocus={seeAll.onRestoreFocus}
                        />
                    ) : null}
                />
            </TVFocusGuideView>
        </View>
    )
})
