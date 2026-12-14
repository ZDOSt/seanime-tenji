/**
 * Which playback engine should the Windows app use for a stream?
 *
 * The Chromium media stack (Media Foundation / hardware decode) is the native choice: it plays in-window, needs no GPU
 * texture sharing with libmpv, and cannot fail the way an external renderer can. It handles MP4/H.264, WebM and HLS.
 * libmpv stays for what Chromium cannot read (MKV/HEVC) and for streams that require custom HTTP headers, because a
 * media element cannot send them.
 */
export type PlaybackEngine = "native" | "mpv"

export type EngineChoiceInput = {
    url: string
    mimeType?: string
    headers?: Record<string, string>
}

const NATIVE_EXTENSIONS = /\.(mp4|m4v|webm|m3u8)(\?|#|$)/i
const NATIVE_MIME_TYPES = new Set([
    "video/mp4",
    "video/webm",
    "application/x-mpegurl",
    "application/vnd.apple.mpegurl",
    "video/x-mpegurl",
])
const MPV_MIME_TYPES = new Set([
    "video/x-matroska",
    "video/x-msvideo",
    "video/quicktime",
    "video/x-ms-wmv",
    "video/x-flv",
])

export function choosePlaybackEngine(input: EngineChoiceInput): PlaybackEngine {
    const headers = input.headers && Object.keys(input.headers).length > 0
    if (headers) return "mpv"

    const mime = (input.mimeType ?? "").toLowerCase().split(";")[0].trim()
    if (mime) {
        if (MPV_MIME_TYPES.has(mime)) return "mpv"
        if (NATIVE_MIME_TYPES.has(mime)) return "native"
    }
    // Matroska filenames are the common case in anime releases and almost never play in Chromium.
    if (/\.(mkv|mka|avi|ts|m2ts)(\?|#|$)/i.test(input.url)) return "mpv"
    return NATIVE_EXTENSIONS.test(input.url) ? "native" : "mpv"
}
