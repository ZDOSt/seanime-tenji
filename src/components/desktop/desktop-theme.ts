export const DESKTOP = {
    background: "#0b0b0d",
    surface: "#151518",
    surfaceHover: "#1d1d22",
    border: "rgba(255,255,255,0.08)",
    borderStrong: "rgba(255,255,255,0.18)",
    accent: "#6d5cf0",
    text: "#ececf1",
    textMuted: "#8f8f9c",
    textFaint: "#61616d",
    gutter: 40,
    rowGap: 34,
    cardWidth: 214,
    continueCardWidth: 262,
    radius: 10,
    radiusLarge: 14,
    topBarHeight: 64,
} as const

/** Breakpoint-driven metrics so the desktop UI stays balanced from 1280px laptops to ultrawide monitors. */
export function useDesktopMetrics(widthOverride?: number) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { useWindowDimensions } = require("react-native") as typeof import("react-native")
    const dims = useWindowDimensions()
    const width = widthOverride ?? dims.width
    const height = dims.height
    const maxContent = width >= 2400 ? 2280 : width >= 1600 ? 1880 : width - 80
    const scale = width >= 2600 ? 1.35 : width >= 2000 ? 1.18 : width >= 1500 ? 1 : 0.85
    return {
        width,
        height,
        maxContent,
        scale,
        gutter: Math.round(40 * scale),
        rowGap: Math.round(34 * scale),
        cardWidth: Math.round(214 * scale),
        continueCardWidth: Math.round(262 * scale),
        titleSize: Math.round(34 * scale),
        sectionSize: Math.round(21 * scale),
        heroHeight: Math.round(Math.min(560, Math.max(300, Math.min(width, 2280) * 0.24))),
        gap: Math.round(16 * scale),
    }
}
