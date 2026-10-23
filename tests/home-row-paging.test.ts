import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { AL_BaseAnime } from "../src/api/generated/types.ts"
import {
    canLoadHomeRowNextPage,
    getNextHomeRowPageParam,
    isHomeRowPageExhausted,
    isHomeRowPageable,
    mergeHomeRowPages,
} from "../src/lib/home/home-row-paging.ts"

const anime = (id: number): AL_BaseAnime => ({ id })

const page = {
    itemCount: 20,
    requestedPageSize: 20,
    hasNextPage: true,
    isFetching: false,
}

describe("Home row paging: which rows page", () => {
    it("only pages the AniList-backed rows", () => {
        // Home rows plus every Discover row that is a plain AniList list.
        for (const kind of [
            "anime-carousel",
            "recently-aired",
            "discover-trending",
            "discover-current-season",
            "discover-past-season",
            "discover-upcoming",
            "discover-movies",
        ]) {
            assert.equal(isHomeRowPageable(kind), true, `${kind} should page`)
        }

        assert.equal(isHomeRowPageable("library"), false)
        assert.equal(isHomeRowPageable("my-list"), false)
        assert.equal(isHomeRowPageable("local"), false)
        assert.equal(isHomeRowPageable("missed-sequels"), false)
        assert.equal(isHomeRowPageable(undefined), false)
        assert.equal(isHomeRowPageable("mystery"), false)
    })

    it("never loads for a finite row even with a full-looking page", () => {
        assert.equal(canLoadHomeRowNextPage({ ...page, kind: "library" }), false)
        assert.equal(canLoadHomeRowNextPage({ ...page, kind: "my-list" }), false)
        assert.equal(canLoadHomeRowNextPage({ ...page, kind: "local" }), false)
        assert.equal(canLoadHomeRowNextPage({ ...page, kind: undefined }), false)
    })
})

describe("Home row paging: when to load", () => {
    it("loads after a full page when the API has more", () => {
        assert.equal(canLoadHomeRowNextPage({ ...page, kind: "anime-carousel" }), true)
        assert.equal(canLoadHomeRowNextPage({ ...page, kind: "recently-aired" }), true)
    })

    it("loads after a full page when the API exposes no pageInfo", () => {
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "anime-carousel",
            hasNextPage: undefined,
        }), true)
    })

    it("waits while a page is in flight", () => {
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "anime-carousel",
            isFetching: true,
        }), false)
    })

    it("waits until the first page has loaded", () => {
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "anime-carousel",
            itemCount: null,
        }), false)
    })
})

describe("Home row paging: when to stop", () => {
    it("stops when a page comes back short", () => {
        assert.equal(isHomeRowPageExhausted({
            itemCount: 19,
            requestedPageSize: 20,
            hasNextPage: true,
        }), true)
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "anime-carousel",
            itemCount: 19,
        }), false)
    })

    it("stops when the API says there is no next page", () => {
        assert.equal(isHomeRowPageExhausted({
            itemCount: 20,
            requestedPageSize: 20,
            hasNextPage: false,
        }), true)
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "recently-aired",
            hasNextPage: false,
        }), false)
    })

    it("keeps the short-page rule for the raw count, not the filtered media", () => {
        // recently-aired requests 50 schedules but renders fewer after filtering;
        // the rule must look at what the API returned (50), not the visible list.
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "recently-aired",
            itemCount: 50,
            requestedPageSize: 50,
        }), true)
        assert.equal(isHomeRowPageExhausted({
            itemCount: 42,
            requestedPageSize: 50,
            hasNextPage: true,
        }), true)
    })

    it("treats an unknown page size as exhausted instead of looping", () => {
        assert.equal(isHomeRowPageExhausted({
            itemCount: 20,
            requestedPageSize: 0,
            hasNextPage: undefined,
        }), true)
    })
})

describe("Home row paging: next page param", () => {
    it("follows the API's current page", () => {
        assert.equal(getNextHomeRowPageParam(
            { itemCount: 20, pageInfo: { currentPage: 2, hasNextPage: true } },
            2,
            20,
        ), 3)
    })

    it("falls back to the requested page when pageInfo is missing", () => {
        assert.equal(getNextHomeRowPageParam({ itemCount: 20 }, 2, 20), 3)
    })

    it("never steps backwards when the API reports an older page", () => {
        assert.equal(getNextHomeRowPageParam(
            { itemCount: 20, pageInfo: { currentPage: 1, hasNextPage: true } },
            4,
            20,
        ), 5)
    })

    it("returns undefined on the last page", () => {
        assert.equal(getNextHomeRowPageParam(
            { itemCount: 12, pageInfo: { currentPage: 2, hasNextPage: true } },
            2,
            20,
        ), undefined)
        assert.equal(getNextHomeRowPageParam(
            { itemCount: 20, pageInfo: { currentPage: 2, hasNextPage: false } },
            2,
            20,
        ), undefined)
    })
})

describe("Home row paging: Discover rows", () => {
    it("appends after a full Discover page", () => {
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "discover-trending",
            itemCount: 20,
            requestedPageSize: 20,
        }), true)
        assert.equal(getNextHomeRowPageParam(
            { itemCount: 20, pageInfo: { currentPage: 2, hasNextPage: true } },
            2,
            20,
        ), 3)
    })

    it("stops a Discover row on a short page", () => {
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "discover-trending",
            itemCount: 12,
        }), false)
        assert.equal(isHomeRowPageExhausted({
            itemCount: 12,
            requestedPageSize: 20,
            hasNextPage: true,
        }), true)
    })

    it("stops a Discover row when the API reports no next page", () => {
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "discover-movies",
            hasNextPage: false,
        }), false)
        assert.equal(canLoadHomeRowNextPage({
            ...page,
            kind: "discover-current-season",
            isFetching: true,
        }), false)
    })
})

describe("Home row paging: dedupe", () => {
    it("appends pages and keeps the first occurrence of each id", () => {
        const merged = mergeHomeRowPages([
            [anime(1), anime(2)],
            [anime(2), anime(3)],
            [anime(1), anime(4)],
        ])

        assert.deepEqual(merged.map(item => item.id), [1, 2, 3, 4])
    })

    it("dedupes within a single page too", () => {
        assert.deepEqual(
            mergeHomeRowPages([[anime(7), anime(7), anime(8)]]).map(item => item.id),
            [7, 8],
        )
    })

    it("skips empty pages and empty entries", () => {
        const merged = mergeHomeRowPages([
            null,
            [anime(1), null, undefined],
            undefined,
            [anime(2)],
        ])

        assert.deepEqual(merged.map(item => item.id), [1, 2])
        assert.deepEqual(mergeHomeRowPages([]), [])
    })

    it("does not mutate the pages it merges", () => {
        const first = [anime(1)]
        const second = [anime(1), anime(2)]
        mergeHomeRowPages([first, second])

        assert.deepEqual(first.map(item => item.id), [1])
        assert.deepEqual(second.map(item => item.id), [1, 2])
    })
})
