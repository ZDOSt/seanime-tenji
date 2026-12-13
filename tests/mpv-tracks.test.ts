import assert from "node:assert/strict"
import { test } from "node:test"
import { mpvTrackPropertyValue, parseMpvTrackList, trackLabel } from "../src/lib/player/mpv-tracks.ts"

test("parses audio and subtitle tracks and ignores video", () => {
    const tracks = parseMpvTrackList([
        { id: 1, type: "video", codec: "hevc", selected: true },
        { id: 2, type: "audio", lang: "jpn", title: "Japanese", selected: true, codec: "aac" },
        { id: 3, type: "sub", lang: "eng", title: "English", codec: "ass" },
    ])
    assert.equal(tracks.length, 2)
    assert.deepEqual(tracks.map(track => track.id), [2, 3])
    assert.equal(tracks[0].kind, "audio")
    assert.equal(tracks[1].label, "English")
    assert.equal(tracks[1].selected, false)
})

test("labels prefer the title, then the language, then the id", () => {
    assert.equal(trackLabel({ id: 5, title: "Signs & Songs", lang: "eng" }), "Signs & Songs")
    assert.equal(trackLabel({ id: 5, lang: "jpn" }), "JPN")
    assert.equal(trackLabel({ id: 7 }), "Track 7")
    assert.equal(trackLabel({ id: 8, external: true, externalFilename: "/tmp/subtitle.ass" }), "External · subtitle.ass")
})

test("malformed input yields an empty list instead of throwing", () => {
    assert.deepEqual(parseMpvTrackList(null), [])
    assert.deepEqual(parseMpvTrackList({}), [])
    assert.deepEqual(parseMpvTrackList([{ type: "audio" }, { id: "x", type: "audio" }, 42]), [])
})

test("track property values match what mpv expects", () => {
    assert.equal(mpvTrackPropertyValue(3), 3)
    assert.equal(mpvTrackPropertyValue(null), "no")
})
