import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"
import type { AL_AnimeCollection, AL_BaseAnime } from "../src/api/generated/types.ts"
import {
    HOME_ROW_LIMIT,
    parseHomeRowSource,
    toHomeRowRouteParams,
} from "../src/lib/home/home-row-source.ts"
import { selectMyListMedia } from "../src/lib/tv/tv-home-row-media.ts"
import {
    TV_HOME_FOCUS_TTL_MS,
    __resetTVHomeFocus,
    consumeTVHomeRowFocus,
    rememberTVHomeRowFocus,
} from "../src/lib/tv/tv-home-focus.ts"

describe("Home row source", () => {
    it("round-trips every supported row through route params", () => {
        const sources = [
            { kind: "library" as const, title: "Currently watching", status: "CURRENT" },
            { kind: "my-list" as const, title: "Watching", status: "CURRENT" },
            { kind: "my-list" as const, title: "Favourites", customListName: "Favourites" },
            { kind: "local" as const, title: "On Seanime Server" },
            { kind: "recently-aired" as const, title: "Aired recently" },
            { kind: "missed-sequels" as const, title: "You might have missed" },
            { kind: "anime-carousel" as const, title: "Anime", homeItemId: "item-1" },
            { kind: "discover-trending" as const, title: "Trending Right Now" },
            { kind: "discover-trending" as const, title: "Trending Right Now", genre: "Action" },
            { kind: "discover-current-season" as const, title: "Top of Fall 2026" },
            { kind: "discover-past-season" as const, title: "Best of Summer 2026" },
            { kind: "discover-upcoming" as const, title: "Coming Soon" },
            { kind: "discover-movies" as const, title: "Trending Movies" },
        ]

        for (const source of sources) {
            assert.deepEqual(parseHomeRowSource(toHomeRowRouteParams(source)), source)
        }
    })

    it("round-trips the Discover trending genre and drops a blank one", () => {
        assert.deepEqual(
            parseHomeRowSource({ kind: "discover-trending", title: "Trending", genre: "  Action " }),
            { kind: "discover-trending", title: "Trending", genre: "Action" },
        )
        assert.deepEqual(
            parseHomeRowSource({ kind: "discover-trending", title: "Trending", genre: "   " }),
            { kind: "discover-trending", title: "Trending" },
        )
        assert.deepEqual(
            parseHomeRowSource({ kind: "discover-trending" }),
            { kind: "discover-trending", title: "Trending Right Now" },
        )
    })

    it("round-trips the phone's recently-aired window so page 1 is reused", () => {
        const source = {
            kind: "recently-aired" as const,
            title: "Aired Recently",
            now: 1_729_000_000,
        }

        assert.deepEqual(parseHomeRowSource(toHomeRowRouteParams(source)), source)
    })

    it("drops a malformed window instead of asking for the wrong one", () => {
        assert.deepEqual(
            parseHomeRowSource({ kind: "recently-aired", title: "Aired Recently", now: "not-a-number" }),
            { kind: "recently-aired", title: "Aired Recently" },
        )
        assert.deepEqual(
            parseHomeRowSource({ kind: "recently-aired", title: "Aired Recently", now: "-1" }),
            { kind: "recently-aired", title: "Aired Recently" },
        )
    })

    it("rejects a row without the selector its fetch needs", () => {
        assert.equal(parseHomeRowSource({ kind: "library", title: "List" }), null)
        assert.equal(parseHomeRowSource({ kind: "my-list", title: "List" }), null)
        assert.equal(parseHomeRowSource({ kind: "anime-carousel", title: "Anime" }), null)
        assert.equal(parseHomeRowSource({ kind: "mystery", title: "Nope" }), null)
        assert.equal(parseHomeRowSource(null), null)
    })

    it("accepts repeated params and falls back to the selector as a title", () => {
        assert.deepEqual(
            parseHomeRowSource({ kind: ["library", "ignored"], title: ["", "x"], status: "CURRENT" }),
            { kind: "library", title: "CURRENT", status: "CURRENT" },
        )
    })

    it("keeps the shared row cap at 12", () => {
        assert.equal(HOME_ROW_LIMIT, 12)
    })
})

describe("my-lists row selection", () => {
    const media = (id: number): AL_BaseAnime => ({ id })

    const collection = {
        MediaListCollection: {
            lists: [
                {
                    status: "CURRENT",
                    entries: [
                        { id: 1, media: media(1) },
                        { id: 2, media: undefined },
                        { id: 3, media: media(3) },
                    ],
                },
                {
                    status: "COMPLETED",
                    entries: [{ id: 4, media: media(4) }],
                },
                {
                    isCustomList: true,
                    name: "Favourites",
                    entries: [{ id: 5, media: media(5) }],
                },
            ],
        },
    } as AL_AnimeCollection

    it("selects a status list and drops entries without media", () => {
        assert.deepEqual(
            selectMyListMedia(collection, { status: "CURRENT" }).map(item => item.id),
            [1, 3],
        )
    })

    it("selects a custom list by its trimmed name", () => {
        assert.deepEqual(
            selectMyListMedia(collection, { customListName: "Favourites" }).map(item => item.id),
            [5],
        )
    })

    it("returns nothing for an unknown list instead of the whole collection", () => {
        assert.deepEqual(selectMyListMedia(collection, { status: "DROPPED" }), [])
        assert.deepEqual(selectMyListMedia(undefined, { status: "CURRENT" }), [])
    })
})

describe("TV home focus return", () => {
    beforeEach(() => __resetTVHomeFocus())

    it("returns the row once and then forgets it", () => {
        rememberTVHomeRowFocus("item-1-CURRENT")
        assert.equal(consumeTVHomeRowFocus(), "item-1-CURRENT")
        assert.equal(consumeTVHomeRowFocus(), null, "a second focus event must not steal focus")
    })

    it("replaces a pending row when See all is pressed again", () => {
        rememberTVHomeRowFocus("first")
        rememberTVHomeRowFocus("second")
        assert.equal(consumeTVHomeRowFocus(), "second")
    })

    it("expires a stale row so a later resume does not jump", () => {
        rememberTVHomeRowFocus("item-1", 1_000)
        assert.equal(consumeTVHomeRowFocus(1_000 + TV_HOME_FOCUS_TTL_MS + 1), null)
    })
})
