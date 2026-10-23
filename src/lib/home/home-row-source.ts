/**
 * Identifies which row a "See all" tile was opened from.
 *
 * The full-screen list re-runs the same fetch the row uses instead of carrying
 * the row's media array through navigation params. Keep this small: only the
 * identifiers needed to select the row again belong here.
 *
 * Shared by the phone list and the TV grid: both push the same flat params and
 * parse them back on the other side. The Discover rows reuse it too, so every
 * AniList-backed "See all" list goes through one paging path.
 */
export const HOME_ROW_LIMIT = 12

export type HomeRowKind =
    | "library"
    | "my-list"
    | "local"
    | "recently-aired"
    | "missed-sequels"
    | "anime-carousel"
    | "discover-trending"
    | "discover-current-season"
    | "discover-past-season"
    | "discover-upcoming"
    | "discover-movies"

export type HomeRowSource = {
    kind: HomeRowKind
    title: string
    /** AniList/library list status, e.g. "CURRENT". */
    status?: string
    /** Custom AniList list name; mutually exclusive with `status`. */
    customListName?: string
    /** Home item id for rows whose query is built from the item's options. */
    homeItemId?: string
    /**
     * `recently-aired` page-1 timestamp in seconds.
     *
     * The row and its "See all" list must ask about the exact same 14-day
     * window, otherwise page 1 would be a fresh query and its contents could
     * shift while the user reads them.
     */
    now?: number
    /**
     * Discover trending's selected genre (a single pill, not a list).
     *
     * The row's genre filter changes the AniList query, so the list must carry
     * it too; otherwise its page 1 would be a different row than the one the
     * user opened.
     */
    genre?: string
}

export type HomeRowRouteParams = {
    kind: string
    title: string
    status?: string
    customListName?: string
    homeItemId?: string
    /** `now` is flat-string encoded like every other route param. */
    now?: string
    genre?: string
}

const KINDS: readonly HomeRowKind[] = [
    "library",
    "my-list",
    "local",
    "recently-aired",
    "missed-sequels",
    "anime-carousel",
    "discover-trending",
    "discover-current-season",
    "discover-past-season",
    "discover-upcoming",
    "discover-movies",
]

function isKind(value: string | undefined): value is HomeRowKind {
    return !!value && KINDS.includes(value as HomeRowKind)
}

function isPositiveInteger(value: number | undefined): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0
}

/** Route params are flat strings, so the list screen can parse the source back. */
export function toHomeRowRouteParams(source: HomeRowSource): HomeRowRouteParams {
    return {
        kind: source.kind,
        title: source.title,
        ...(source.status ? { status: source.status } : {}),
        ...(source.customListName ? { customListName: source.customListName } : {}),
        ...(source.homeItemId ? { homeItemId: source.homeItemId } : {}),
        ...(isPositiveInteger(source.now) ? { now: String(source.now) } : {}),
        ...(source.genre ? { genre: source.genre } : {}),
    }
}

function firstParam(value: string | string[] | undefined): string | undefined {
    const first = Array.isArray(value) ? value[0] : value
    return first?.trim() || undefined
}

function positiveIntegerParam(value: string | undefined): number | undefined {
    if (!value) return undefined
    const parsed = Number(value)
    return isPositiveInteger(parsed) ? parsed : undefined
}

/**
 * Rebuild the source from `useLocalSearchParams`.
 *
 * Returns null for an unknown kind or a missing selector, so the screen can
 * render an error/empty state instead of fetching the wrong row.
 */
export function parseHomeRowSource(
    params: Record<string, string | string[] | undefined> | null | undefined,
): HomeRowSource | null {
    if (!params) return null

    const kind = firstParam(params.kind)
    if (!isKind(kind)) return null

    const title = firstParam(params.title)
    const status = firstParam(params.status)
    const customListName = firstParam(params.customListName)
    const homeItemId = firstParam(params.homeItemId)
    const now = positiveIntegerParam(firstParam(params.now))
    const genre = firstParam(params.genre)

    switch (kind) {
        case "library":
            return status
                ? { kind, title: title ?? status, status }
                : null

        case "my-list":
            if (customListName) return { kind, title: title ?? customListName, customListName }
            return status ? { kind, title: title ?? status, status } : null

        case "anime-carousel":
            return homeItemId
                ? { kind, title: title ?? "Anime", homeItemId }
                : null

        case "recently-aired":
            return now
                ? { kind, title: title ?? "Anime", now }
                : { kind, title: title ?? "Anime" }

        case "local":
        case "missed-sequels":
            return { kind, title: title ?? "Anime" }

        // Discover rows re-derive their filters from the source kind; only
        // trending carries a user-chosen filter (the genre pill).
        case "discover-trending":
            return {
                kind,
                title: title ?? "Trending Right Now",
                ...(genre ? { genre } : {}),
            }

        case "discover-current-season":
        case "discover-past-season":
        case "discover-upcoming":
        case "discover-movies":
            return { kind, title: title ?? "Anime" }
    }
}
