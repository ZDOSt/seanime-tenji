import React from "react"
import { View } from "react-native"
import type { MpvPlayerViewProps, MpvPlayerViewRef } from "./MpvPlayer.types"

// Placeholder for the web/desktop build. The desktop shell swaps this component for an mpv-prism backed surface;
// until that lands it renders an empty box so every screen can mount without the Android native view manager.
function createStubRef(): MpvPlayerViewRef {
    const resolved = <T,>(value: T) => () => Promise.resolve(value)
    const noop = () => Promise.resolve()
    return {
        play: noop,
        pause: noop,
        redrawVideoOutput: noop,
        seekTo: noop,
        seekBy: noop,
        setSpeed: noop,
        getSpeed: resolved(1),
        isPaused: resolved(true),
        getCurrentPosition: resolved(0),
        getDuration: resolved(0),
        startPictureInPicture: noop,
        stopPictureInPicture: noop,
        isPictureInPictureSupported: resolved(false),
        isPictureInPictureActive: resolved(false),
        getSubtitleTracks: resolved([]),
        getChapters: resolved([]),
        setSubtitleTrack: noop,
        disableSubtitles: noop,
        getCurrentSubtitleTrack: resolved(0),
        addSubtitleFile: noop,
        setSubtitleDelay: noop,
        setSubtitleFontSize: noop,
        setSubtitleVisibility: noop,
        setSubtitleTrackById: noop,
        getAudioTracks: resolved([]),
        setAudioTrack: noop,
        getCurrentAudioTrack: resolved(0),
        getTechnicalInfo: resolved(null),
        setVideoOutput: noop,
        setHardwareDecoding: noop,
        setCacheSize: noop,
        getExternalSubtitles: resolved([]),
        removeExternalSubtitle: noop,
        setSubtitleStyle: noop,
        takeScreenshot: noop,
        setVolume: noop,
        getVolume: resolved(1),
        setMuted: noop,
        isMuted: resolved(false),
        setAudioDelay: noop,
        setSubtitleFontScale: noop,
        setBoundaryTime: noop,
        getPlaybackInfo: resolved(null),
        stop: noop,
    } as unknown as MpvPlayerViewRef
}

export const MpvPlayerView = React.forwardRef<MpvPlayerViewRef, MpvPlayerViewProps>(
    function MpvPlayerView(props, ref) {
        const stub = React.useMemo(createStubRef, [])
        React.useImperativeHandle(ref, () => stub, [stub])
        return <View style={props.style} />
    },
)
