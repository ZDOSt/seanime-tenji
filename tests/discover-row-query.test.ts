import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { AL_MediaSeason } from "../src/api/generated/types.ts"
import {
    DISCOVER_ANIME_PAGE_SIZE,
    getCurrentSeason,
    getCurrentSeasonLabel,
    getDiscoverCurrentSeasonVariables,
    getDiscoverMoviesVariables,
    getDiscoverPastSeasonVariables,
    getDiscoverTrendingVariables,
    getDiscoverUpcomingVariables,
    getPreviousSeason,
    getPreviousSeasonLabel,
} from "../src/lib/discover/discover-row-query.ts"

/** The row and its See-all list must ask page 1 the same question. */
describe("Discover row query builders", () => {
    it("builds trending page 1 with the row's original filters", () => {
        const variables = getDiscoverTrendingVariables(undefined)

        assert.equal(variables.page, 1)
        assert.equal(variables.perPage, DISCOVER_ANIME_PAGE_SIZE)
        assert.deepEqual(variables.sort, ["TRENDING_DESC"])
        assert.equal(variables.genres, undefined)
        assert.equal(variables.status, undefined)
    })

    it("changes only the page for trending's later pages", () => {
        const first = getDiscoverTrendingVariables(undefined, 1)
        const second = getDiscoverTrendingVariables(undefined, 2)

        assert.deepEqual(second, { ...first, page: 2 })
    })

    it("keeps the chosen trending genre on every page", () => {
        const genre = ["Action"]
        const first = getDiscoverTrendingVariables(genre, 1)
        const later = getDiscoverTrendingVariables(genre, 5)

        assert.deepEqual(first.genres, ["Action"])
        assert.deepEqual(later, { ...first, page: 5 })
    })

    it("copies the trending genre list instead of aliasing it", () => {
        const genre = ["Action", "Drama"]
        const variables = getDiscoverTrendingVariables(genre)

        genre.push("Comedy")

        assert.deepEqual(variables.genres, ["Action", "Drama"])
    })

    it("changes only the page for the other Discover rows", () => {
        const builders = [
            getDiscoverCurrentSeasonVariables,
            getDiscoverPastSeasonVariables,
            getDiscoverUpcomingVariables,
            getDiscoverMoviesVariables,
        ]

        for (const build of builders) {
            const first = build(1)
            const second = build(2)

            assert.equal(first.page, 1)
            assert.equal(first.perPage, DISCOVER_ANIME_PAGE_SIZE)
            assert.deepEqual(second, { ...first, page: 2 })
        }
    })

    it("never drops a row's fixed filters", () => {
        assert.deepEqual(getDiscoverCurrentSeasonVariables().sort, ["SCORE_DESC"])
        assert.deepEqual(getDiscoverPastSeasonVariables().sort, ["SCORE_DESC"])
        assert.deepEqual(getDiscoverUpcomingVariables().status, ["NOT_YET_RELEASED"])
        assert.deepEqual(getDiscoverUpcomingVariables().sort, ["TRENDING_DESC"])
        assert.equal(getDiscoverMoviesVariables().format, "MOVIE")
        assert.deepEqual(getDiscoverMoviesVariables().status, ["RELEASING", "FINISHED"])
        assert.deepEqual(getDiscoverMoviesVariables().sort, ["TRENDING_DESC"])
    })

    it("walks the season helpers backwards one quarter", () => {
        const seasons: AL_MediaSeason[] = ["WINTER", "SPRING", "SUMMER", "FALL"]
        const current = getCurrentSeason()
        const previous = getPreviousSeason()
        const currentIndex = seasons.indexOf(current.season!)

        assert.equal(previous.season, seasons[(currentIndex + 3) % 4])
        assert.equal(
            previous.year,
            current.season === "WINTER" ? current.year - 1 : current.year,
        )
        assert.deepEqual(previous, getPreviousSeason())
    })

    it("labels the season the variables ask about", () => {
        const label = ({ season, year }: { season: AL_MediaSeason, year: number }) =>
            `${season.charAt(0)}${season.slice(1).toLowerCase()} ${year}`

        assert.equal(getCurrentSeasonLabel(), label(getCurrentSeason()))
        assert.equal(getPreviousSeasonLabel(), label(getPreviousSeason()))
        assert.equal(getDiscoverCurrentSeasonVariables().season, getCurrentSeason().season)
        assert.equal(
            getDiscoverPastSeasonVariables().seasonYear,
            getPreviousSeason().year,
        )
    })
})
