import { useCurrentUser, useServerUrl } from "@/atoms/server.atoms"
import { ExternalPlayerPickerSheet } from "@/components/features/player/external-player-picker-sheet"
import { TVConfirmDrawer } from "@/components/tv/tv-confirm-drawer"
import { usePreferredFocus, useTVFocus } from "@/components/tv/tv-focus"
import { TV, tvSize } from "@/components/tv/tv-scale"
import { isDesktopWeb } from "@/lib/desktop-platform"
import { getPlayerPreferences, setPlayerPreferences } from "@/lib/player/player-preferences"
import { useServerConnectionState } from "@/lib/offline"
import { checkForAppReleaseUpdateManually } from "@/lib/app-release-updates"
import { checkForOtaUpdateManually, getOtaVersionInfo } from "@/lib/ota/updates"
import * as Updates from "expo-updates"
import { getPlatformExternalPlayers, openExternalPlayerURL } from "@/lib/player/external-players"
import { toast } from "@/lib/utils/toast"
import Ionicons from "@expo/vector-icons/Ionicons"
import { Image } from "expo-image"
import { router } from "expo-router"
import * as React from "react"
import { ActivityIndicator, Animated, Pressable, ScrollView, Text, View } from "react-native"

type Confirm = "server" | "cache" | null

/** Small public clip used by "Test External Player" — no auth, no headers, plain MP4. */
const SAMPLE_CLIP_URL = "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4"

function SectionCard({
    title,
    children,
}: {
    title: string
    children: React.ReactNode
}) {
    return (
        <View style={{ gap: tvSize(10) }}>
            <Text
                className="font-semibold uppercase text-white/30"
                style={{
                    paddingHorizontal: tvSize(6),
                    fontSize: tvSize(14),
                    letterSpacing: tvSize(2),
                }}
            >
                {title}
            </Text>
            <View
                style={{
                    borderRadius: tvSize(16),
                    borderWidth: tvSize(1),
                    borderColor: "rgba(255,255,255,0.07)",
                    backgroundColor: "rgba(255,255,255,0.025)",
                    overflow: "hidden",
                }}
            >
                {children}
            </View>
        </View>
    )
}

type SettingsRowProps = {
    label: string
    detail?: string
    icon: React.ComponentProps<typeof Ionicons>["name"]
    onPress: () => void
    preferred?: boolean
    disabled?: boolean
    danger?: boolean
    trailing?: React.ReactNode
    showChevron?: boolean
}

type RowRef = React.ElementRef<typeof Pressable>

const SettingsRow = React.memo(React.forwardRef<RowRef, SettingsRowProps>(function SettingsRow({
    label,
    detail,
    icon,
    onPress,
    preferred,
    disabled,
    danger,
    trailing,
    showChevron = true,
}, ref) {
    const focusState = useTVFocus(1, label)
    const isPreferred = usePreferredFocus(preferred)

    return (
        <Pressable
            ref={ref}
            onPress={onPress}
            hasTVPreferredFocus={isPreferred}
            disabled={disabled}
            onFocus={focusState.focus}
            onBlur={focusState.blur}
            style={{ opacity: disabled ? 0.4 : 1 }}
        >
            <Animated.View
                style={[
                    focusState.style,
                    {
                        flexDirection: "row",
                        alignItems: "center",
                        gap: tvSize(18),
                        paddingVertical: tvSize(18),
                        paddingHorizontal: tvSize(22),
                        borderWidth: TV.focusBorder,
                        borderColor: focusState.focused ? TV.focusColor : "transparent",
                        borderRadius: tvSize(12),
                        backgroundColor: focusState.focused
                            ? "rgba(255,255,255,0.1)"
                            : "transparent",
                    },
                ]}
            >
                <View
                    style={{
                        width: tvSize(42),
                        height: tvSize(42),
                        borderRadius: tvSize(10),
                        backgroundColor: danger
                            ? "rgba(239,68,68,0.15)"
                            : "rgba(255,255,255,0.06)",
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <Ionicons
                        name={icon}
                        size={tvSize(20)}
                        color={danger ? "#f87171" : "rgba(255,255,255,0.7)"}
                    />
                </View>
                <View style={{ flex: 1, gap: tvSize(2) }}>
                    <Text
                        className="font-semibold"
                        style={{
                            fontSize: tvSize(21),
                            color: danger ? "#f87171" : "#ffffff",
                        }}
                    >
                        {label}
                    </Text>
                    {detail ? (
                        <Text
                            className="text-white/40"
                            style={{ fontSize: tvSize(17) }}
                            numberOfLines={1}
                        >
                            {detail}
                        </Text>
                    ) : null}
                </View>
                {trailing}
                {showChevron && !trailing ? (
                    <Ionicons
                        name="chevron-forward"
                        size={tvSize(20)}
                        color="rgba(255,255,255,0.2)"
                    />
                ) : null}
            </Animated.View>
        </Pressable>
    )
}))

function focusRow(ref: React.RefObject<RowRef | null>) {
    requestAnimationFrame(() => {
        requestAnimationFrame(() => ref.current?.focus())
    })
}

function playerLabel(template: string | null) {
    if (!template) return "Built-in player"

    return getPlatformExternalPlayers().find(player => player.urlTemplate === template)?.name ?? "Custom player"
}

function Divider() {
    return (
        <View
            style={{
                height: tvSize(1),
                marginLeft: tvSize(82),
                backgroundColor: "rgba(255,255,255,0.05)",
            }}
        />
    )
}

export function TVSettingsScreen() {
    const [desktopPlayerMode, setDesktopPlayerMode] = React.useState(getPlayerPreferences().desktopPlayerMode)
    const serverUrl = useServerUrl()
    const viewer = useCurrentUser()?.viewer
    const connection = useServerConnectionState()
    const [confirm, setConfirm] = React.useState<Confirm>(null)
    const [clearing, setClearing] = React.useState(false)
    const [checkingOta, setCheckingOta] = React.useState(false)
    const [checkingRelease, setCheckingRelease] = React.useState(false)
    const [playerPickerOpen, setPlayerPickerOpen] = React.useState(false)
    const [testingPlayer, setTestingPlayer] = React.useState(false)
    const [externalAppName, setExternalAppName] = React.useState(getPlayerPreferences().externalPlayer)
    const [externalAppPath, setExternalAppPath] = React.useState(getPlayerPreferences().externalPlayerPath)
    const [showStats, setShowStats] = React.useState(getPlayerPreferences().showStats)
    const [externalPlayerLabel, setExternalPlayerLabel] = React.useState(() =>
        playerLabel(getPlayerPreferences().externalPlayerTemplate),
    )
    const version = React.useMemo(() => getOtaVersionInfo(), [])
    const cacheRef = React.useRef<RowRef>(null)
    const serverRef = React.useRef<RowRef>(null)
    const playerRef = React.useRef<RowRef>(null)

    const clearCache = React.useCallback(() => {
        if (clearing) return
        void (async () => {
            try {
                setClearing(true)
                const [memory, disk] = await Promise.all([
                    Image.clearMemoryCache(),
                    Image.clearDiskCache(),
                ])
                if (!memory && !disk) {
                    toast.info("Image cache was already empty")
                    return
                }
                toast.success("Image cache cleared")
            } catch {
                toast.error("Failed to clear image cache")
            } finally {
                setClearing(false)
                focusRow(cacheRef)
            }
        })()
    }, [clearing])

    const checkRelease = React.useCallback(() => {
        if (checkingRelease) return
        setCheckingRelease(true)
        void checkForAppReleaseUpdateManually().finally(() => setCheckingRelease(false))
    }, [checkingRelease])

    const checkOta = React.useCallback(() => {
        if (checkingOta) return

        setCheckingOta(true)
        void checkForOtaUpdateManually()
            .finally(() => setCheckingOta(false))
    }, [checkingOta])

    /**
     * Hands a small public sample clip to the configured external player. Answering "does the
     * handoff work at all?" without needing the owner's media, server or debrid service.
     */
    const testExternalPlayer = React.useCallback(() => {
        if (testingPlayer) return

        const template = getPlayerPreferences().externalPlayerTemplate
        if (!template) {
            toast.info("Choose an external player first")
            return
        }

        setTestingPlayer(true)
        void openExternalPlayerURL(template, SAMPLE_CLIP_URL)
            .then(opened => {
                if (opened) {
                    toast.success("Test clip sent to the external player")
                    return
                }
                toast.error("The external player could not be opened — check Profile → Logs")
            })
            .catch(() => toast.error("The external player could not be opened — check Profile → Logs"))
            .finally(() => {
                setTestingPlayer(false)
                focusRow(playerRef)
            })
    }, [focusRow, testingPlayer])

    const handlePlayerPickerChange = React.useCallback((open: boolean) => {
        setPlayerPickerOpen(open)
        if (!open) {
            setExternalPlayerLabel(playerLabel(getPlayerPreferences().externalPlayerTemplate))
            focusRow(playerRef)
        }
    }, [])

    const connectionLabel = connection === "connected"
        ? "Connected to server"
        : connection === "connecting"
            ? "Checking server"
            : "Offline"
    const dot = connection === "connected"
        ? "#86efac"
        : connection === "connecting"
            ? "#fcd34d"
            : "#fca5a5"

    return (
        <View style={{ flex: 1, backgroundColor: "#0a0a0a" }}>
            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{
                    paddingHorizontal: TV.gutter,
                    paddingTop: TV.navInset + tvSize(18),
                    paddingBottom: tvSize(90),
                }}
                showsVerticalScrollIndicator={false}
            >
                <View style={{ maxWidth: tvSize(740), width: "100%", gap: tvSize(30), marginHorizontal: "auto" }}>

                    <View
                        style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: tvSize(22),
                            padding: tvSize(24),
                            borderRadius: tvSize(18),
                            borderWidth: tvSize(1),
                            borderColor: "rgba(255,255,255,0.08)",
                            backgroundColor: "rgba(255,255,255,0.03)",
                        }}
                    >
                        {viewer?.avatar?.large ? (
                            <Image
                                source={{ uri: viewer.avatar.large }}
                                style={{
                                    width: tvSize(72),
                                    height: tvSize(72),
                                    borderRadius: tvSize(36),
                                }}
                                contentFit="cover"
                                transition={120}
                            />
                        ) : (
                            <View
                                style={{
                                    width: tvSize(72),
                                    height: tvSize(72),
                                    borderRadius: tvSize(36),
                                    backgroundColor: "rgba(255,255,255,0.08)",
                                    alignItems: "center",
                                    justifyContent: "center",
                                }}
                            >
                                <Ionicons name="person" size={tvSize(30)} color="rgba(255,255,255,0.5)" />
                            </View>
                        )}
                        <View style={{ flex: 1, gap: tvSize(4) }}>
                            <Text className="font-bold text-white" style={{ fontSize: tvSize(26) }}>
                                {viewer?.name || "User"}
                            </Text>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: tvSize(8) }}>
                                <View
                                    style={{
                                        width: tvSize(8),
                                        height: tvSize(8),
                                        borderRadius: tvSize(4),
                                        backgroundColor: dot,
                                    }}
                                />
                                <Text className="text-white/50" style={{ fontSize: tvSize(17) }}>
                                    {connectionLabel}
                                </Text>
                                <Text className="text-white/25" style={{ fontSize: tvSize(15) }}>
                                    ·
                                </Text>
                                <Text className="text-white/25" style={{ fontSize: tvSize(15) }} numberOfLines={1}>
                                    {serverUrl}
                                </Text>
                            </View>
                        </View>
                        <Text className="text-white/20" style={{ fontSize: tvSize(14) }}>
                            v{version.appVersion} · {version.otaVersion}
                        </Text>
                    </View>

                    <SectionCard title="App">
                        <SettingsRow
                            ref={cacheRef}
                            label={clearing ? "Clearing Image Cache…" : "Clear Image Cache"}
                            detail="Purge cached posters, banners, and avatars"
                            icon="images-outline"
                            preferred
                            disabled={clearing}
                            onPress={() => setConfirm("cache")}
                            trailing={clearing ? <ActivityIndicator size="small" color="white" /> : undefined}
                            showChevron={!clearing}
                        />
                        <Divider />
                        <SettingsRow
                            label={checkingRelease ? "Checking for Update…" : "Check New Release"}
                            detail={isDesktopWeb ? "Looks for a newer installer on our release feed" : "Looks for a newer APK on our release feed"}
                            icon="reload-circle-outline"
                            disabled={checkingRelease}
                            onPress={checkRelease}
                            trailing={checkingRelease ? <ActivityIndicator size="small" color="white" /> : undefined}
                            showChevron={false}
                        />
                        {isDesktopWeb && (
                            <>
                                <Divider />
                                <SettingsRow
                                    label="Playback Engine"
                                    detail={desktopPlayerMode === "external" ? "External player by default" : "In-app embedded mpv (default)"}
                                    icon="play-circle-outline"
                                    onPress={() => {
                                        const next = desktopPlayerMode === "external" ? "embedded" : "external"
                                        setPlayerPreferences({ desktopPlayerMode: next })
                                        setDesktopPlayerMode(next)
                                    }}
                                    showChevron
                                />
                                <Divider />
                                <SettingsRow
                                    label="Playback Stats"
                                    detail={showStats ? "Overlay shown during playback" : "Show resolution, state and dropped frames"}
                                    icon="speedometer-outline"
                                    onPress={() => {
                                        const next = !getPlayerPreferences().showStats
                                        setPlayerPreferences({ showStats: next })
                                        setShowStats(next)
                                    }}
                                    showChevron
                                />
                                <Divider />
                                <SettingsRow
                                    label="External Player"
                                    detail={externalAppName === "vlc"
                                        ? "VLC"
                                        : externalAppName === "default"
                                            ? "Windows default player"
                                            : externalAppName === "custom"
                                                ? (externalAppPath ? externalAppPath.split(/[\\/]/).pop() ?? "Chosen player" : "Choose a player…")
                                                : "Bundled mpv"}
                                    icon="film-outline"
                                    onPress={async () => {
                                        const order: Array<"mpv" | "vlc" | "default" | "custom"> = ["mpv", "vlc", "default", "custom"]
                                        const next = order[(order.indexOf(getPlayerPreferences().externalPlayer) + 1) % order.length]
                                        if (next === "custom") {
                                            const desktop = (window as any).seanimeDesktop as { chooseExecutable?: () => Promise<{ ok?: boolean, path?: string }> } | undefined
                                            const chosen = await desktop?.chooseExecutable?.()
                                            if (!chosen?.ok || !chosen.path) return
                                            setPlayerPreferences({ externalPlayer: "custom", externalPlayerPath: chosen.path })
                                            setExternalAppPath(chosen.path)
                                        } else {
                                            setPlayerPreferences({ externalPlayer: next })
                                        }
                                        setExternalAppName(next)
                                    }}
                                    showChevron
                                />
                                <Divider />
                                <SettingsRow
                                    label="Playback Diagnostics"
                                    detail="GPU, mpv and log information for this machine"
                                    icon="pulse-outline"
                                    onPress={() => router.push("/diagnostics")}
                                    showChevron
                                />
                                <Divider />
                                <SettingsRow
                                    label="Playback Test"
                                    detail="Play a short H.264 sample with the built-in player"
                                    icon="play-circle-outline"
                                    onPress={() => router.push("/video-test")}
                                    showChevron
                                />
                                <Divider />
                                <SettingsRow
                                    label="Playback Test (HLS)"
                                    detail="Play an HLS stream (hls.js) with the built-in player"
                                    icon="radio-outline"
                                    onPress={() => router.push({ pathname: "/video-test", params: { url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", title: "HLS playback test" } })}
                                    showChevron
                                />
                                <Divider />
                                <SettingsRow
                                    label="Playback Test (subtitles)"
                                    detail="HLS stream with subtitle tracks (caption menu)"
                                    icon="text-outline"
                                    onPress={() => router.push({ pathname: "/video-test", params: { url: "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8", title: "HLS subtitles test" } })}
                                    showChevron
                                />
                            </>
                        )}
                        {Updates.isEnabled && (
                            <>
                                <Divider />
                                <SettingsRow
                                    label={checkingOta ? "Checking for Update…" : "Check OTA Update"}
                                    detail={`${version.otaVersion} · ${version.detail}`}
                                    icon="code-download-outline"
                                    disabled={checkingOta}
                                    onPress={checkOta}
                                    trailing={checkingOta ? <ActivityIndicator size="small" color="white" /> : undefined}
                                    showChevron={false}
                                />
                            </>
                        )}
                        <Divider />
                        <SettingsRow
                            ref={serverRef}
                            label="Change Server URL"
                            detail="Return to the connection screen"
                            icon="server-outline"
                            danger
                            onPress={() => setConfirm("server")}
                        />
                    </SectionCard>

                    <SectionCard title="Media Player">
                        <SettingsRow
                            ref={playerRef}
                            label="Media Player"
                            detail={externalPlayerLabel}
                            icon="play-circle-outline"
                            onPress={() => setPlayerPickerOpen(true)}
                        />
                        {externalPlayerLabel !== "Built-in player" && <Divider />}
                        {externalPlayerLabel !== "Built-in player" && <SettingsRow
                            label={testingPlayer ? "Sending Test Clip…" : "Test External Player"}
                            detail="Hands a short sample video to the chosen app"
                            icon="flash-outline"
                            disabled={testingPlayer}
                            onPress={testExternalPlayer}
                            trailing={testingPlayer ? <ActivityIndicator size="small" color="white" /> : undefined}
                            showChevron={false}
                        />}
                    </SectionCard>

                </View>
            </ScrollView>

            <ExternalPlayerPickerSheet
                open={playerPickerOpen}
                onOpenChange={handlePlayerPickerChange}
            />

            <TVConfirmDrawer
                open={confirm === "cache"}
                onOpenChange={open => {
                    if (!open) {
                        setConfirm(null)
                        focusRow(cacheRef)
                    }
                }}
                title="Clear image cache?"
                text="This removes cached posters, banners, and avatars. Images will download again when they are shown."
                confirmLabel="Clear cache"
                danger
                onConfirm={clearCache}
            />
            <TVConfirmDrawer
                open={confirm === "server"}
                onOpenChange={open => {
                    if (!open) {
                        setConfirm(null)
                        focusRow(serverRef)
                    }
                }}
                title="Change server URL?"
                text="You will return to the server connection screen. Your current server stays saved until you connect to another one."
                confirmLabel="Continue"
                onConfirm={() => router.push("/(out)/set-server-url" as never)}
            />
        </View>
    )
}
