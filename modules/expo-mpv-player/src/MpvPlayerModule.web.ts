// Web/desktop build: the Android libmpv module does not exist. The desktop shell provides playback through
// mpv-prism; these are no-ops so imports never throw during the web export.
type ExpoMpvPlayerModuleType = {
    lockLandscape: () => void
    unlockOrientation: () => void
    setWindowBrightness: (brightness: number) => void
}

export const MpvPlayerModule: ExpoMpvPlayerModuleType = {
    lockLandscape: () => {},
    unlockOrientation: () => {},
    setWindowBrightness: () => {},
}
