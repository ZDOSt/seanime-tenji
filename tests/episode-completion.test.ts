import { test } from "node:test"
import assert from "node:assert/strict"
import { EPISODE_COMPLETION_THRESHOLD, isEpisodeComplete } from "../src/lib/player/episode-completion.ts"

test("threshold matches the server auto-update progress option", () => {
    assert.equal(EPISODE_COMPLETION_THRESHOLD, 0.8)
})

test("completion starts at 80%", () => {
    assert.equal(isEpisodeComplete(79, 100), false)
    assert.equal(isEpisodeComplete(80, 100), true)
    assert.equal(isEpisodeComplete(95, 100), true)
})

test("eof always counts as complete", () => {
    assert.equal(isEpisodeComplete(0, 100, true), true)
    assert.equal(isEpisodeComplete(10, 100, true), true)
})

test("invalid durations never count", () => {
    assert.equal(isEpisodeComplete(50, 0), false)
    assert.equal(isEpisodeComplete(50, -1), false)
    assert.equal(isEpisodeComplete(Number.NaN, 100), false)
    assert.equal(isEpisodeComplete(50, Number.POSITIVE_INFINITY), false)
})
