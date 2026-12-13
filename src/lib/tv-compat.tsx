import * as React from "react"
import * as RN from "react-native"

/**
 * react-native-tvos exports (TVFocusGuideView, useTVEventHandler) do not exist under react-native-web. These
 * wrappers keep the same call sites working: the focus guide becomes a plain fragment and the event handler is a
 * no-op, so screens importing them can render on desktop without the TV focus engine.
 */
const NativeFocusGuide: any = (RN as any).TVFocusGuideView
const nativeUseTVEventHandler: any = (RN as any).useTVEventHandler

export const TVFocusGuideView: React.ComponentType<any> = NativeFocusGuide
    ? NativeFocusGuide
    : function TVFocusGuideFallback({ children }: { children?: React.ReactNode }) {
        return <>{children}</>
    }

export function useTVEventHandler(handler: (event: any) => void) {
    if (typeof nativeUseTVEventHandler === "function") {
        nativeUseTVEventHandler(handler)
    }
}
