import { DESKTOP, useDesktopMetrics } from "@/components/desktop/desktop-theme"
import { useHomeRowMedia } from "@/hooks/use-home-row-media"
import type { HomeRowSource } from "@/lib/home/home-row-source"
import Ionicons from "@expo/vector-icons/Ionicons"
import { Image } from "expo-image"
import { router } from "expo-router"
import * as React from "react"
import { Pressable, ScrollView, Text, View } from "react-native"

/**
 * Desktop building blocks for the Windows build. They mirror the TV interface's look (dark palette, poster rows,
 * section headers, a pill top bar) but use plain pointer + DOM keyboard behaviour instead of the TV focus engine.
 */

export type DesktopNavKey = "anime" | "discover" | "lists" | "settings"

const NAV_ITEMS: { key: DesktopNavKey; label: string; icon: keyof typeof Ionicons.glyphMap; href: any }[] = [
    { key: "anime", label: "Anime", icon: "tv-outline", href: "/(app)/(tabs)/(library)" },
    { key: "discover", label: "Discover", icon: "compass-outline", href: "/(app)/(tabs)/discover" },
    { key: "lists", label: "My Lists", icon: "albums-outline", href: "/(app)/(tabs)/my-lists" },
    { key: "settings", label: "Settings", icon: "settings-outline", href: "/(app)/(tabs)/(profile)" },
]

type HoverableProps = {
    onPress?: () => void
    dataSet?: Record<string, string>
    style?: any
    accessibilityRole?: any
    accessibilityState?: any
    onHoverChange?: (hovered: boolean) => void
    children: React.ReactNode | ((state: { hovered: boolean }) => React.ReactNode)
}

/** Pressable that reports pointer hover, used to give every desktop target a visible hover state. */
export function Hoverable({ onPress, dataSet, style, accessibilityRole, accessibilityState, onHoverChange, children }: HoverableProps) {
    const [hovered, setHovered] = React.useState(false)
    return (
        <Pressable
            onPress={onPress}
            onHoverIn={() => { setHovered(true); onHoverChange?.(true) }}
            onHoverOut={() => { setHovered(false); onHoverChange?.(false) }}
            {...((dataSet ? { dataSet } : {}) as any)}
            accessibilityRole={accessibilityRole}
            accessibilityState={accessibilityState}
            style={[{ outlineStyle: "none" }, style]}
        >
            {typeof children === "function" ? children({ hovered }) : children}
        </Pressable>
    )
}

/**
 * Asks the desktop shell whether the published build is newer than this one. The shell compares the feed's windows
 * entry with its own version, so the renderer only decides how to present it.
 */
function useDesktopUpdate() {
    const [update, setUpdate] = React.useState<{ latest: string, url: string } | null>(null)
    React.useEffect(() => {
        const desktop = typeof window !== "undefined" ? (window as any).seanimeDesktop as { checkUpdate?: () => Promise<any> } | undefined : undefined
        if (!desktop?.checkUpdate) return
        let cancelled = false
        void desktop.checkUpdate()
            .then((result: any) => {
                if (cancelled || !result?.ok || !result.updateAvailable || !result.url) return
                setUpdate({ latest: String(result.latest), url: String(result.url) })
            })
            .catch(() => { /* never let an update check break the app */ })
        return () => { cancelled = true }
    }, [])
    return update
}

export function DesktopTopBar({ active, onNavigate }: { active: DesktopNavKey, onNavigate?: (key: DesktopNavKey) => void }) {
    const update = useDesktopUpdate()
    const metrics = useDesktopMetrics()
    return (
        <View style={{ height: DESKTOP.topBarHeight, borderBottomWidth: 1, borderBottomColor: DESKTOP.border, backgroundColor: DESKTOP.background }}>
            <View
                style={{
                    flex: 1,
                    width: "100%",
                    maxWidth: metrics.maxContent,
                    alignSelf: "center",
                    paddingHorizontal: metrics.gutter,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                }}
            >
                <Text style={{ color: DESKTOP.text, fontSize: 15, fontWeight: "700", letterSpacing: 0.2 }}>Seanime</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    {update ? (
                        <Pressable
                            onPress={() => window.open(update.url, "_blank")}
                            style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, height: 38, borderRadius: 19, backgroundColor: "rgba(109,92,240,0.18)", borderWidth: 1, borderColor: DESKTOP.accent }}
                        >
                            <Text style={{ color: DESKTOP.text, fontSize: 12, fontWeight: "700" }}>{`Update ${update.latest}`}</Text>
                        </Pressable>
                    ) : null}
                    {NAV_ITEMS.map(item => {
                        const selected = item.key === active
                        return (
                            <Hoverable
                                key={item.key}
                                accessibilityRole="tab"
                                accessibilityState={{ selected }}
                                onPress={() => onNavigate ? onNavigate(item.key) : router.push(item.href)}
                                style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, height: 38, borderRadius: 19 }}
                            >
                                {({ hovered }: any) => (
                                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "center", height: 38, borderRadius: 19, paddingHorizontal: 16, backgroundColor: selected ? "rgba(255,255,255,0.14)" : hovered ? "rgba(255,255,255,0.08)" : "transparent" }}>
                                        <Ionicons name={item.icon} size={16} color={selected ? DESKTOP.text : DESKTOP.textMuted} />
                                        <Text style={{ color: selected ? DESKTOP.text : DESKTOP.textMuted, fontSize: 13, fontWeight: "600" }}>{item.label}</Text>
                                    </View>
                                )}
                            </Hoverable>
                        )
                    })}
                </View>
            </View>
        </View>
    )
}

/** Arrow keys move between cards and rows, Enter/Space activate, Escape goes back. Works on real DOM focus. */
export function useDesktopKeyNavigation() {
    React.useEffect(() => {
        if (typeof document === "undefined") return
        const handler = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault()
                router.back()
                return
            }
            const forward = event.key === "ArrowRight" || event.key === "ArrowDown"
            const backward = event.key === "ArrowLeft" || event.key === "ArrowUp"
            if (!forward && !backward) return

            const activeEl = document.activeElement as HTMLElement | null
            const card = activeEl?.closest?.("[data-desk-card]") as HTMLElement | null
            if (!card) {
                const first = document.querySelector("[data-desk-card]") as HTMLElement | null
                if (first) { event.preventDefault(); first.focus() }
                return
            }
            event.preventDefault()

            const row = card.closest("[data-desk-row]") as HTMLElement | null
            const rowKey = row?.dataset.deskRow ?? ""
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                const cards = Array.from(row?.querySelectorAll("[data-desk-card]") ?? []) as HTMLElement[]
                const index = cards.indexOf(card)
                if (event.key === "ArrowLeft" && index === 0 && rowKey === "continue-watching") {
                    window.dispatchEvent(new CustomEvent("seanime:continue-watching-refresh"))
                    return
                }
                const next = cards[index + (forward ? 1 : -1)]
                next?.focus()
                return
            }

            const rows = Array.from(document.querySelectorAll("[data-desk-row]")) as HTMLElement[]
            const rowIndex = rows.indexOf(row as HTMLElement)
            if (rowIndex < 0) return
            const targetRow = rows[rowIndex + (forward ? 1 : -1)]
            if (!targetRow) return
            const targetCards = Array.from(targetRow.querySelectorAll("[data-desk-card]")) as HTMLElement[]
            if (!targetCards.length) return
            const currentCards = Array.from(row?.querySelectorAll("[data-desk-card]") ?? []) as HTMLElement[]
            const column = Math.max(0, currentCards.indexOf(card))
            targetCards[Math.min(column, targetCards.length - 1)]?.focus()
        }
        window.addEventListener("keydown", handler)
        return () => window.removeEventListener("keydown", handler)
    }, [])
}

export function DesktopFrame({ active, onNavigate, scroll = false, children }: { active: DesktopNavKey, onNavigate?: (key: DesktopNavKey) => void, scroll?: boolean, children: React.ReactNode }) {
    useDesktopKeyNavigation()
    const metrics = useDesktopMetrics()
    return (
        <View style={{ flex: 1, backgroundColor: DESKTOP.background }}>
            <DesktopTopBar active={active} onNavigate={onNavigate} />
            {scroll ? (
                <ScrollView
                    style={{ flex: 1 }}
                    contentContainerStyle={{ paddingTop: 26, paddingBottom: 60, gap: metrics.rowGap }}
                >
                    <View style={{ width: "100%", maxWidth: metrics.maxContent, alignSelf: "center", gap: metrics.rowGap }}>
                        {children}
                    </View>
                </ScrollView>
            ) : (
                <View style={{ flex: 1, width: "100%", maxWidth: metrics.maxContent, alignSelf: "center" }}>
                    {children}
                </View>
            )}
        </View>
    )
}

export function DesktopPage({ active, onNavigate, children }: { active: DesktopNavKey; onNavigate?: (key: DesktopNavKey) => void; children: React.ReactNode }) {
    return <DesktopFrame active={active} onNavigate={onNavigate} scroll>{children}</DesktopFrame>
}

export function DesktopSectionHeader({ title, detail, onSeeAll, right }: { title: string; detail?: string; onSeeAll?: () => void; right?: React.ReactNode }) {
    const metrics = useDesktopMetrics()
    return (
        <View style={{ paddingHorizontal: metrics.gutter, flexDirection: "row", alignItems: "baseline", gap: 10 }}>
            <Text style={{ color: DESKTOP.text, fontSize: metrics.sectionSize, fontWeight: "700" }}>{title}</Text>
            {!!detail && <Text style={{ color: DESKTOP.textFaint, fontSize: 13 }}>{detail}</Text>}
            <View style={{ flex: 1 }} />
            {right}
            {onSeeAll ? (
                <Hoverable onPress={onSeeAll} style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: "center", backgroundColor: DESKTOP.surface, borderWidth: 1, borderColor: DESKTOP.border }}>
                    {({ hovered }: any) => (
                        <Text style={{ color: hovered ? DESKTOP.text : DESKTOP.textMuted, fontSize: 12, fontWeight: "600" }}>See all</Text>
                    )}
                </Hoverable>
            ) : null}
        </View>
    )
}

/** Horizontally scrolling row of cards. Wheel scrolling falls back to the page until Shift/horizontal intent. */
export function DesktopRow({ rowKey, children }: { rowKey: string; children: React.ReactNode }) {
    const metrics = useDesktopMetrics()
    return (
        <View {...({ dataSet: { deskRow: rowKey } } as any)} style={{ gap: metrics.gap - 2 }}>
            {children}
        </View>
    )
}

/** Wrapped grid used by the desktop See-all screens. */
export function DesktopGrid({ children }: { children: React.ReactNode }) {
    const metrics = useDesktopMetrics()
    return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: metrics.gap, paddingHorizontal: metrics.gutter }}>
            {children}
        </View>
    )
}

export function DesktopSeeAll({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
    const metrics = useDesktopMetrics()
    return (
        <View style={{ gap: 18 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: metrics.gutter }}>
                <Hoverable onPress={onBack} style={{ paddingHorizontal: 12, height: 34, borderRadius: 17, justifyContent: "center", backgroundColor: DESKTOP.surface, borderWidth: 1, borderColor: DESKTOP.border }}>
                    {({ hovered }: any) => (
                        <Text style={{ color: hovered ? DESKTOP.text : DESKTOP.textMuted, fontSize: 13, fontWeight: "600" }}>‹ Back</Text>
                    )}
                </Hoverable>
                <Text style={{ color: DESKTOP.text, fontSize: metrics.sectionSize, fontWeight: "800" }}>{title}</Text>
            </View>
            {children}
        </View>
    )
}

export function DesktopCardStrip({ children }: { children: React.ReactNode }) {
    const scrollRef = React.useRef<any>(null)
    const metrics = useDesktopMetrics()

    // A horizontal list on a desktop is a contradiction for a mouse wheel: the wheel scrolls the page vertically and
    // the row never moves. Translate vertical wheel input into horizontal scrolling while the pointer is over the row.
    React.useEffect(() => {
        const node: HTMLElement | null = scrollRef.current?.getScrollableNode?.() ?? null
        if (!node) return
        const onWheel = (event: WheelEvent) => {
            if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
            const maxScroll = node.scrollWidth - node.clientWidth
            if (maxScroll <= 0) return
            const next = Math.max(0, Math.min(maxScroll, node.scrollLeft + event.deltaY))
            if (next === node.scrollLeft) return
            event.preventDefault()
            node.scrollLeft = next
        }
        node.addEventListener("wheel", onWheel, { passive: false })
        return () => node.removeEventListener("wheel", onWheel)
    }, [])

    return (
        <ScrollView
            ref={scrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: metrics.gutter, gap: metrics.gap }}
        >
            {children}
        </ScrollView>
    )
}

export function DesktopPosterCard({ image, title, subtitle, progress, onPress }: {
    image?: string
    title: string
    subtitle?: string
    progress?: number
    onPress: () => void
}) {
    const metrics = useDesktopMetrics()
    return (
        <Hoverable
            onPress={onPress}
            {...({ dataSet: { deskCard: "1" } } as any)}
            style={{ width: metrics.cardWidth }}
        >
            {({ hovered }: any) => (
                <View style={{ gap: 9, transform: [{ scale: hovered ? 1.03 : 1 }] }}>
                    <View
                        style={{
                            width: metrics.cardWidth,
                            height: metrics.cardWidth * 1.42,
                            borderRadius: DESKTOP.radius,
                            overflow: "hidden",
                            backgroundColor: DESKTOP.surface,
                            borderWidth: 1,
                            borderColor: hovered ? DESKTOP.accent : DESKTOP.border,
                        }}
                    >
                        {!!image && <Image source={{ uri: image }} style={{ width: "100%", height: "100%" }} contentFit="cover" />}
                        {!!progress && progress > 0 && (
                            <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: "rgba(255,255,255,0.18)" }}>
                                <View style={{ width: `${Math.min(100, Math.max(0, progress))}%`, height: 3, backgroundColor: DESKTOP.accent }} />
                            </View>
                        )}
                    </View>
                    <View style={{ gap: 3 }}>
                        <Text numberOfLines={2} style={{ color: DESKTOP.text, fontSize: 13, fontWeight: "600", lineHeight: 17 }}>{title}</Text>
                        {!!subtitle && <Text numberOfLines={1} style={{ color: DESKTOP.textFaint, fontSize: 11 }}>{subtitle}</Text>}
                    </View>
                </View>
            )}
        </Hoverable>
    )
}

export function DesktopContinueCard({ image, title, episode, progress, statusBadge, onPress, onHoverChange }: {
    image?: string
    title: string
    episode: string
    progress?: number
    statusBadge?: { label: string, emphasized: boolean } | null
    onPress: () => void
    onHoverChange?: (hovered: boolean) => void
}) {
    const metrics = useDesktopMetrics()
    return (
        <Hoverable
            onPress={onPress}
            onHoverChange={onHoverChange}
            {...({ dataSet: { deskCard: "1" } } as any)}
            style={{ width: metrics.continueCardWidth }}
        >
            {({ hovered }: any) => (
                <View style={{ gap: 9, transform: [{ scale: hovered ? 1.03 : 1 }] }}>
                    <View
                        style={{
                            width: metrics.continueCardWidth,
                            height: metrics.continueCardWidth * 0.5625,
                            borderRadius: DESKTOP.radius,
                            overflow: "hidden",
                            backgroundColor: DESKTOP.surface,
                            borderWidth: 1,
                            borderColor: hovered ? DESKTOP.accent : DESKTOP.border,
                        }}
                    >
                        {!!image && <Image source={{ uri: image }} style={{ width: "100%", height: "100%" }} contentFit="cover" />}
                        {statusBadge ? (
                            <View
                                pointerEvents="none"
                                style={{
                                    position: "absolute",
                                    top: 10,
                                    right: 10,
                                    minHeight: 26,
                                    borderRadius: 13,
                                    paddingHorizontal: 9,
                                    justifyContent: "center",
                                    backgroundColor: statusBadge.emphasized ? "#6152df" : "rgba(20,20,20,0.78)",
                                }}
                            >
                                <Text style={{ color: "#ffffff", fontSize: 12, fontWeight: statusBadge.emphasized ? "700" : "600" }}>
                                    {statusBadge.label}
                                </Text>
                            </View>
                        ) : null}
                        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: "rgba(0,0,0,0.5)" }}>
                            <View style={{ width: `${Math.min(100, Math.max(0, progress ?? 0))}%`, height: 3, backgroundColor: DESKTOP.accent }} />
                        </View>
                    </View>
                    <View style={{ gap: 3 }}>
                        <Text numberOfLines={1} style={{ color: DESKTOP.text, fontSize: 13, fontWeight: "600" }}>{title}</Text>
                        <Text numberOfLines={1} style={{ color: DESKTOP.textFaint, fontSize: 11 }}>{episode}</Text>
                    </View>
                </View>
            )}
        </Hoverable>
    )
}

/** Paged See-all grid: same HomeRowSource paging as the TV/phone lists, with an explicit Load more button. */
export function DesktopPagedGrid({ source, initialMedia, openMedia }: {
    source: HomeRowSource
    initialMedia?: { id: number; coverImage?: { extraLarge?: string; large?: string }; title?: { userPreferred?: string; english?: string; romaji?: string }; format?: string }[]
    openMedia: (media: any) => void
}) {
    const { media, isLoading, canLoadMore, isLoadingMore, loadMore } = useHomeRowMedia(source)
    const displayMedia = media.length > 0 || !isLoading ? media : (initialMedia ?? [])
    return (
        <>
            <DesktopGrid>
                {displayMedia.map((item: any) => (
                    <DesktopPosterCard
                        key={`paged-${source.kind}-${item.id}`}
                        image={item.coverImage?.extraLarge ?? item.coverImage?.large ?? undefined}
                        title={item.title?.userPreferred ?? item.title?.english ?? item.title?.romaji ?? "Untitled"}
                        subtitle={item.format?.replaceAll("_", " ") ?? undefined}
                        onPress={() => openMedia(item)}
                    />
                ))}
            </DesktopGrid>
            <View style={{ alignItems: "center", paddingVertical: 18 }}>
                {canLoadMore ? (
                    <Hoverable onPress={loadMore} style={{ paddingHorizontal: 22, height: 40, borderRadius: 20, justifyContent: "center", backgroundColor: DESKTOP.surface, borderWidth: 1, borderColor: DESKTOP.border }}>
                        {({ hovered }: any) => (
                            <Text style={{ color: hovered ? DESKTOP.text : DESKTOP.textMuted, fontSize: 13, fontWeight: "600" }}>
                                {isLoadingMore ? "Loading…" : "Load more"}
                            </Text>
                        )}
                    </Hoverable>
                ) : (
                    <Text style={{ color: DESKTOP.textFaint, fontSize: 12 }}>End of list</Text>
                )}
            </View>
        </>
    )
}

export function DesktopEmpty({ label }: { label: string }) {
    const metrics = useDesktopMetrics()
    return <Text style={{ color: DESKTOP.textFaint, fontSize: 13, paddingHorizontal: metrics.gutter }}>{label}</Text>
}
