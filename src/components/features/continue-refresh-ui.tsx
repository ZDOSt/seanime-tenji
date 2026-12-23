import { Ionicons } from "@/lib/icons/Ionicons"
import * as React from "react"
import { ActivityIndicator, Text, View } from "react-native"

export function ContinueRefreshHint({ text, style, textStyle }: { text: string, style?: any, textStyle?: any }) {
    return (
        <View
            pointerEvents="none"
            style={[{
                alignSelf: "flex-end",
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: "rgba(12,12,14,0.72)",
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.10)",
            }, style]}
        >
            <Text style={[{ color: "rgba(255,255,255,0.72)", fontSize: 12, fontWeight: "600" }, textStyle]}>{text}</Text>
        </View>
    )
}

export function ContinueRefreshChip({ refreshing, justUpdated, style, textStyle }: {
    refreshing: boolean
    justUpdated: boolean
    style?: any
    textStyle?: any
}) {
    if (!refreshing && !justUpdated) return null
    return (
        <View
            pointerEvents="none"
            style={[{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 999,
                backgroundColor: "rgba(12,12,14,0.88)",
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.14)",
            }, style]}
        >
            {refreshing
                ? <ActivityIndicator size="small" color="#ffffff" />
                : <Ionicons name="checkmark" size={14} color="#ffffff" />}
            <Text style={[{ color: "#ffffff", fontSize: 12, fontWeight: "600" }, textStyle]}>
                {refreshing ? "Refreshing…" : "Updated"}
            </Text>
        </View>
    )
}
