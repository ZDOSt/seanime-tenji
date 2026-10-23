import type { AnilistListAnime_Variables } from "@/api/generated/endpoint.types"
import type { AL_MediaSeason } from "@/api/generated/types"

/**
 * Query builders for the Discover rows that open a full-screen "See all" list.
 *
 * The row and the list it opens must ask AniList the exact same question for
 * page 1, otherwise opening the list would re-fetch a different row before it
 * could append page 2. Keeping the builders here (pure, no React) makes that
 * "only the page changes" contract testable.
 */

/** Titles per Discover page; fixed so a row and its "See all" list agree. */
export const DISCOVER_ANIME_PAGE_SIZE = 20

/** Returns the current AniList season and year based on the current month. */
export function getCurrentSeason(): { season: AL_MediaSeason; year: number } {
    const month = new Date().getMonth() + 1
    const year = new Date().getFullYear()
    let season: AL_MediaSeason = "WINTER"
    if (month >= 4 && month <= 6) season = "SPRING"
    else if (month >= 7 && month <= 9) season = "SUMMER"
    else if (month >= 10 && month <= 12) season = "FALL"
    return { season, year }
}

/** Returns the previous season and its corresponding year. */
export function getPreviousSeason(): { season: AL_MediaSeason; year: number } {
    const { season, year } = getCurrentSeason()
    const map: Record<AL_MediaSeason, { season: AL_MediaSeason; yearOffset: number }> = {
        WINTER: { season: "FALL", yearOffset: -1 },
        SPRING: { season: "WINTER", yearOffset: 0 },
        SUMMER: { season: "SPRING", yearOffset: 0 },
        FALL: { season: "SUMMER", yearOffset: 0 },
    }
    const prev = map[season]
    return { season: prev.season, year: year + prev.yearOffset }
}

export function getCurrentSeasonLabel(): string {
    const { season, year } = getCurrentSeason()
    return `${season.charAt(0)}${season.slice(1).toLowerCase()} ${year}`
}

export function getPreviousSeasonLabel(): string {
    const { season, year } = getPreviousSeason()
    return `${season.charAt(0)}${season.slice(1).toLowerCase()} ${year}`
}

/** AniList variables for one page of Discover's trending row. */
export function getDiscoverTrendingVariables(
    genres: readonly string[] | undefined,
    page: number = 1,
): AnilistListAnime_Variables {
    return {
        page,
        perPage: DISCOVER_ANIME_PAGE_SIZE,
        sort: ["TRENDING_DESC"],
        genres: genres && genres.length > 0 ? [...genres] : undefined,
    }
}

/** AniList variables for one page of "Top of <current season>". */
export function getDiscoverCurrentSeasonVariables(page: number = 1): AnilistListAnime_Variables {
    const { season, year } = getCurrentSeason()
    return {
        page,
        perPage: DISCOVER_ANIME_PAGE_SIZE,
        sort: ["SCORE_DESC"],
        season,
        seasonYear: year,
    }
}

/** AniList variables for one page of "Best of <previous season>". */
export function getDiscoverPastSeasonVariables(page: number = 1): AnilistListAnime_Variables {
    const { season, year } = getPreviousSeason()
    return {
        page,
        perPage: DISCOVER_ANIME_PAGE_SIZE,
        sort: ["SCORE_DESC"],
        season,
        seasonYear: year,
    }
}

/** AniList variables for one page of Discover's upcoming row. */
export function getDiscoverUpcomingVariables(page: number = 1): AnilistListAnime_Variables {
    return {
        page,
        perPage: DISCOVER_ANIME_PAGE_SIZE,
        sort: ["TRENDING_DESC"],
        status: ["NOT_YET_RELEASED"],
    }
}

/** AniList variables for one page of Discover's trending movies row. */
export function getDiscoverMoviesVariables(page: number = 1): AnilistListAnime_Variables {
    return {
        page,
        perPage: DISCOVER_ANIME_PAGE_SIZE,
        format: "MOVIE",
        sort: ["TRENDING_DESC"],
        status: ["RELEASING", "FINISHED"],
    }
}
