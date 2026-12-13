import React from "react"
import { View } from "react-native"
import type { MpvPlayerViewProps, MpvPlayerViewRef } from "./MpvPlayer.types"

// Placeholder for the web/desktop build. The desktop shell swaps this component for an mpv-prism backed surface;
// until that lands it renders an empty box so every screen can mount without the Android native view manager.
function createStubRef(): MpvPlayerViewRef {
    // Every method the native view exposes resolves to a harmless value. A Proxy covers methods added to the
    // native/view API later, so a missing property can never crash the player screen on desktop again.
    const resolved = (value: unknown) => () => Promise.resolve(value)
    const defaults: Record<string, () => Promise<unknown>> = {
        getSpeed: resolved(1),
        isPaused: resolved(true),
        getCurrentPosition: resolved(0),
        getDuration: resolved(0),
        isPictureInPictureSupported: resolved(false),
        isPictureInPictureActive: resolved(false),
        getSubtitleTracks: resolved([]),
        getChapters: resolved([]),
        getCurrentSubtitleTrack: resolved(0),
        getAudioTracks: resolved([]),
        getCurrentAudioTrack: resolved(0),
        getTechnicalInfo: resolved(null),
        getExternalSubtitles: resolved([]),
        getVolume: resolved(1),
        isMuted: resolved(false),
        getPlaybackInfo: resolved(null),
    }
    return new Proxy({} as MpvPlayerViewRef, {
        get: (_target, property: string) => defaults[property] ?? (() => Promise.resolve(undefined)),
    })
}

export const MpvPlayerView = React.forwardRef<MpvPlayerViewRef, MpvPlayerViewProps>(
    function MpvPlayerView(props, ref) {
        const stub = React.useMemo(createStubRef, [])
        React.useImperativeHandle(ref, () => stub, [stub])
        return <View style={props.style} />
    },
)
