import assert from "node:assert/strict"
import { test } from "node:test"
import { nextEpisodeIntent, nextEpisodeNumberAfter } from "../src/lib/player/next-episode-intent.ts"

test("maps torrent and debrid sources to auto-select intents", () => {
    assert.deepEqual(nextEpisodeIntent("torrentstream-auto-select", 10, 3), {
        kind: "torrentstream-auto-select", mediaId: 10, episodeNumber: 3, entryView: "torrentstream",
    })
    assert.deepEqual(nextEpisodeIntent("debridstream-previous-batch", 11, 4), {
        kind: "debridstream-auto-select", mediaId: 11, episodeNumber: 4, entryView: "torrentstream",
    })
    assert.deepEqual(nextEpisodeIntent("onlinestream-play", 12, 5), {
        kind: "onlinestream-play", mediaId: 12, episodeNumber: 5, entryView: "onlinestream",
    })
})

test("manual picks and unknown sources cannot auto-advance", () => {
    assert.equal(nextEpisodeIntent("torrentstream-manual", 10, 3), null)
    assert.equal(nextEpisodeIntent("debridstream-manual", 10, 3), null)
    assert.equal(nextEpisodeIntent("local-file", 10, 3), null)
    assert.equal(nextEpisodeIntent(undefined, 10, 3), null)
})

test("missing media or episode yields no intent", () => {
    assert.equal(nextEpisodeIntent("torrentstream-auto-select", 0, 3), null)
    assert.equal(nextEpisodeIntent("torrentstream-auto-select", 10, null), null)
})

test("finds the next main episode and ignores specials", () => {
    const episodes = [
        { episodeNumber: 1 }, { episodeNumber: 2 }, { episodeNumber: 3 },
        { episodeNumber: 4, type: "special" }, { episodeNumber: 4.5, type: "special" },
        { episodeNumber: 5 },
    ]
    assert.equal(nextEpisodeNumberAfter(episodes, 2), 3)
    assert.equal(nextEpisodeNumberAfter(episodes, 3), 5)
    assert.equal(nextEpisodeNumberAfter(episodes, 5), null)
    assert.equal(nextEpisodeNumberAfter(undefined, 1), null)
    assert.equal(nextEpisodeNumberAfter(episodes, undefined), null)
})
