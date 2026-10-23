/**
 * Identifies which TV home row a "See all" tile was opened from.
 *
 * The full-screen grid re-runs the same fetch the row uses instead of carrying
 * the row's media array through navigation params. Keep this small: only the
 * identifiers needed to select the row again belong here.
 */
export const TV_HOME_ROW_LIMIT = 12

export type TVHomeRowKind =
    | "library"
    | "my-list"
    | "local"
    | "recently-aired"
    | "missed-sequels"
    | "anime-carousel"

export type TVHomeRowSource = {
    kind: TVHomeRowKind
    title: string
    /** AniList/library list status, e.g. "CURRENT". */
    status?: string
    /** Custom AniList list name; mutually exclusive with `status`. */
    customListName?: string
    /** Home item id for rows whose query is built from the item's options. */
    homeItemId?: string
}

export type TVHomeRowRouteParams = {
    kind: string
    title: string
    status?: string
    customListName?: string
    homeItemId?: string
}

const KINDS: readonly TVHomeRowKind[] = [
    "library",
    "my-list",
    "local",
    "recently-aired",
    "missed-sequels",
    "anime-carousel",
]

function isKind(value: string | undefined): value is TVHomeRowKind {
    return !!value && KINDS.includes(value as TVHomeRowKind)
}

/** Route params are flat strings, so the grid screen can parse the source back. */
export function toTVHomeRowRouteParams(source: TVHomeRowSource): TVHomeRowRouteParams {
    return {
        kind: source.kind,
        title: source.title,
        ...(source.status ? { status: source.status } : {}),
        ...(source.customListName ? { customListName: source.customListName } : {}),
        ...(source.homeItemId ? { homeItemId: source.homeItemId } : {}),
    }
}

function firstParam(value: string | string[] | undefined): string | undefined {
    const first = Array.isArray(value) ? value[0] : value
    return first?.trim() || undefined
}

/**
 * Rebuild the source from `useLocalSearchParams`.
 *
 * Returns null for an unknown kind or a missing selector, so the screen can
 * render an error/empty state instead of fetching the wrong row.
 */
export function parseTVHomeRowSource(
    params: Record<string, string | string[] | undefined> | null | undefined,
): TVHomeRowSource | null {
    if (!params) return null

    const kind = firstParam(params.kind)
    if (!isKind(kind)) return null

    const title = firstParam(params.title)
    const status = firstParam(params.status)
    const customListName = firstParam(params.customListName)
    const homeItemId = firstParam(params.homeItemId)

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

        case "local":
        case "recently-aired":
        case "missed-sequels":
            return { kind, title: title ?? "Anime" }
    }
}
