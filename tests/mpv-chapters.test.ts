import assert from "node:assert/strict"
import { test } from "node:test"
import { chapterMarkers, parseMpvChapters } from "../src/lib/player/mpv-chapters.ts"

test("parses chapter-list in order and keeps titles", () => {
    const chapters = parseMpvChapters([
        { title: "Chapter 2", time: 130 },
        { title: "Opening", time: 0 },
        { time: 310 },
    ])
    assert.deepEqual(chapters.map(chapter => chapter.start), [0, 130, 310])
    assert.equal(chapters[0].title, "Opening")
    assert.equal(chapters[2].title, null)
})

test("drops malformed chapters instead of throwing", () => {
    assert.deepEqual(parseMpvChapters(null), [])
    assert.deepEqual(parseMpvChapters([42, { title: "x" }, { time: -5 }, "nope"]), [])
})

test("markers ignore the first and last edges", () => {
    const chapters = parseMpvChapters([{ time: 0 }, { time: 90 }, { time: 1440 }])
    assert.deepEqual(chapterMarkers(chapters, 1440), [90 / 1440])
})

test("markers are empty without a duration", () => {
    const chapters = parseMpvChapters([{ time: 90 }])
    assert.deepEqual(chapterMarkers(chapters, 0), [])
    assert.deepEqual(chapterMarkers(chapters, Number.NaN), [])
})
