import { DESKTOP } from "@/components/desktop/desktop-theme"
import { isDesktopWeb } from "@/lib/desktop-platform"
import { getPlayerPreferences } from "@/lib/player/player-preferences"
import { router } from "expo-router"
import * as React from "react"
import { Pressable, ScrollView, Text, View } from "react-native"

// One screen that answers "why did playback fail on this machine?" without asking the user to find files:
// GPU feature status, mpv paths, log directory and the log files that exist.
export default function DiagnosticsScreen() {
    const [data, setData] = React.useState<any>(null)

    React.useEffect(() => {
        const desktop = (window as any).seanimeDesktop as { getDiagnostics?: () => Promise<any> } | undefined
        void desktop?.getDiagnostics?.().then(setData).catch((error: unknown) => setData({ ok: false, error: String(error) }))
    }, [])

    const openLogs = () => void (window as any).seanimeDesktop?.openLogs?.()

    if (!isDesktopWeb) {
        return <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Text>Desktop only</Text></View>
    }

    const rows: { label: string, value: string }[] = data ? [
        { label: "App version", value: String(data.versions?.app ?? "?") },
        { label: "Electron / Chrome", value: `${data.versions?.electron ?? "?"} / ${data.versions?.chrome ?? "?"}` },
        { label: "Platform", value: `${data.platform ?? "?"} ${data.arch ?? ""}` },
        { label: "GPU acceleration", value: data.gpu ? Object.entries(data.gpu).map(([key, value]) => `${key}: ${value}`).join(", ") : "unavailable" },
        { label: "Media player", value: `${getPlayerPreferences().mediaPlayer || "not configured"} — ${getPlayerPreferences().mediaPlayerPaths?.[getPlayerPreferences().mediaPlayer as "vlc" | "mpc-hc" | "mpv" | "other"] ?? ""}` },
        { label: "Logs", value: `${data.logDir ?? ""}\n${(data.logFiles ?? []).join(", ") || "(none yet)"}` },
    ] : [{ label: "Loading…", value: "" }]

    return (
        <View style={{ flex: 1, backgroundColor: DESKTOP.background }}>
            <ScrollView contentContainerStyle={{ padding: 32, gap: 14 }}>
                <Text style={{ color: DESKTOP.text, fontSize: 26, fontWeight: "800" }}>Playback diagnostics</Text>
                <Text style={{ color: DESKTOP.textMuted }}>What the app knows about this machine. Include it when reporting a playback problem.</Text>
                {rows.map(row => (
                    <View key={row.label} style={{ gap: 4, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: DESKTOP.border }}>
                        <Text style={{ color: DESKTOP.textMuted, fontSize: 12, fontWeight: "700" }}>{row.label.toUpperCase()}</Text>
                        <Text selectable style={{ color: DESKTOP.text, fontSize: 14 }}>{row.value}</Text>
                    </View>
                ))}
                <View style={{ flexDirection: "row", gap: 12, marginTop: 10 }}>
                    <Pressable accessibilityRole="button" onPress={openLogs} style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: DESKTOP.accent }}>
                        <Text style={{ color: "#fff", fontWeight: "700" }}>Open logs folder</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)" }}>
                        <Text style={{ color: "#fff", fontWeight: "700" }}>Back</Text>
                    </Pressable>
                </View>
            </ScrollView>
        </View>
    )
}
