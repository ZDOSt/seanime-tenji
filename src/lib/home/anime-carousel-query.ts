import type { AL_MediaFormat, AL_MediaSeason, AL_MediaSort, AL_MediaStatus, Models_HomeItem } from "@/api/generated/types"
import type { AnilistListAnime_Variables } from "@/api/generated/endpoint.types"
import { getHomeItemOptions, getHomeItemStringArrayOption, getHomeItemStringOption } from "@/lib/home/home-items"

function asMediaSort(value: unknown): AL_MediaSort {
    // The web client historically stored *_ASC aliases for the ascending
    // title sorts even though the generated API enum omits that suffix.
    const aliases: Readonly<Record<string, AL_MediaSort>> = {
        TITLE_ROMAJI_ASC: "TITLE_ROMAJI",
        TITLE_ENGLISH_ASC: "TITLE_ENGLISH",
    }
    if (typeof value !== "string") return "SCORE_DESC"
    if (Object.prototype.hasOwnProperty.call(aliases, value)) return aliases[value]

    const valid: AL_MediaSort[] = [
        "ID", "ID_DESC", "TITLE_ROMAJI", "TITLE_ROMAJI_DESC", "TITLE_NATIVE", "TITLE_NATIVE_DESC",
        "TITLE_ENGLISH", "TITLE_ENGLISH_DESC", "TYPE", "TYPE_DESC", "FORMAT", "FORMAT_DESC",
        "START_DATE", "START_DATE_DESC", "END_DATE", "END_DATE_DESC", "SCORE", "SCORE_DESC",
        "POPULARITY", "POPULARITY_DESC", "TRENDING", "TRENDING_DESC", "EPISODES", "EPISODES_DESC",
        "DURATION", "DURATION_DESC", "STATUS", "STATUS_DESC", "UPDATED_AT", "UPDATED_AT_DESC",
        "FAVOURITES", "FAVOURITES_DESC",
    ]
    return valid.includes(value as AL_MediaSort) ? value as AL_MediaSort : "SCORE_DESC"
}

function asMediaStatuses(value: unknown): AL_MediaStatus[] | undefined {
    if (!Array.isArray(value)) return undefined

    const valid: AL_MediaStatus[] = ["RELEASING", "FINISHED", "NOT_YET_RELEASED", "CANCELLED", "HIATUS"]
    const statuses = value.filter((entry): entry is AL_MediaStatus => typeof entry === "string" && valid.includes(entry as AL_MediaStatus))
    return statuses.length > 0 ? statuses : undefined
}

function asMediaFormat(value: unknown): AL_MediaFormat | undefined {
    const valid: AL_MediaFormat[] = ["TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC", "MANGA", "NOVEL", "ONE_SHOT"]
    return typeof value === "string" && valid.includes(value as AL_MediaFormat)
        ? value as AL_MediaFormat
        : undefined
}

function asMediaSeason(value: unknown): AL_MediaSeason | undefined {
    const valid: AL_MediaSeason[] = ["WINTER", "SPRING", "SUMMER", "FALL"]
    return typeof value === "string" && valid.includes(value as AL_MediaSeason)
        ? value as AL_MediaSeason
        : undefined
}

/** Title count per page; fixed so home rows and their "See all" grid agree. */
export const ANIME_CAROUSEL_PAGE_SIZE = 20

/**
 * The AniList query for an `anime-carousel` home item.
 *
 * Shared by the TV home row and its full-screen "See all" grid so the two
 * always fetch the exact same page with the same query key. `page` defaults to
 * the row's first page; only the grid asks for the pages after it.
 */
export function getAnimeCarouselVariables(
    item: Models_HomeItem,
    page: number = 1,
): AnilistListAnime_Variables {
    const options = getHomeItemOptions(item)
    const year = options.year
    const genres = getHomeItemStringArrayOption(item, "genres")

    return {
        page,
        perPage: ANIME_CAROUSEL_PAGE_SIZE,
        sort: [asMediaSort(options.sorting)],
        status: asMediaStatuses(options.status) ?? ["RELEASING", "FINISHED"],
        format: asMediaFormat(options.format),
        genres: genres.length > 0 ? genres : undefined,
        season: asMediaSeason(options.season),
        seasonYear: typeof year === "number" && Number.isFinite(year) ? year : undefined,
        countryOfOrigin: getHomeItemStringOption(item, "countryOfOrigin"),
    }
}
